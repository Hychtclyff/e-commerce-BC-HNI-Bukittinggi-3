import crypto from 'crypto';
import { pool } from '@/prisma/db';
import { AppError } from '@/utils/AppError';
import { logStoreActivity } from '@/utils/auditLog';

export type StockMovementType =
  | 'PERSONAL_USE'
  | 'UNPOSTED_DEBT'
  | 'NON_AGENT_SALE'
  | 'FRACTION_BREAKDOWN';

const VALID_MOVEMENT_TYPES = new Set<StockMovementType>([
  'PERSONAL_USE',
  'UNPOSTED_DEBT',
  'NON_AGENT_SALE',
  'FRACTION_BREAKDOWN',
]);

export interface RecordStockMovementInput {
  productId: string;
  movementType: StockMovementType;
  qty: number;
  targetProductId?: string;
  breakdownQty?: number;
  recipientOrDebtorName?: string;
  notes?: string;
}

export const stockMovementService = {
  async recordMovement(
    actor: { id: string; email?: string; staffRole?: string | null },
    input: RecordStockMovementInput
  ) {
    const qty = Math.floor(Number(input.qty || 0));
    if (!input.productId || qty <= 0) {
      throw new AppError('productId dan qty (> 0) wajib diisi.', 400);
    }
    if (!VALID_MOVEMENT_TYPES.has(input.movementType)) {
      throw new AppError('Tipe mutasi stok tidak valid.', 400);
    }

    const hsisSyncStatus =
      input.movementType === 'UNPOSTED_DEBT' || input.movementType === 'NON_AGENT_SALE'
        ? 'PENDING_HSIS'
        : 'NOT_APPLICABLE';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Kurangi stok fisik induk secara atomik (HNI terlebih dahulu, lalu Non-HNI)
      let productName = '';
      let defaultBreakdownQty = 0;

      const hniRes = await client.query(
        `UPDATE products.products
         SET stock = stock - $1,
             physical_stock = GREATEST(0, COALESCE(physical_stock, stock) - $1),
             "updatedAt" = NOW()
         WHERE id = $2 AND stock >= $1
         RETURNING id, name, default_breakdown_qty AS "defaultBreakdownQty"`,
        [qty, input.productId]
      );

      if ((hniRes.rowCount ?? 0) > 0) {
        productName = hniRes.rows[0].name;
        defaultBreakdownQty = Number(hniRes.rows[0].defaultBreakdownQty || 0);
      } else {
        if (input.movementType === 'FRACTION_BREAKDOWN') {
          throw new AppError('Stok produk induk tidak mencukupi atau produk bukan HNI.', 400);
        }
        const nonHniRes = await client.query(
          `UPDATE store.non_hni_products
           SET stock = stock - $1, updated_at = NOW()
           WHERE id = $2 AND stock >= $1
           RETURNING id, name`,
          [qty, input.productId]
        );
        if ((nonHniRes.rowCount ?? 0) === 0) {
          throw new AppError('Stok fisik produk tidak mencukupi atau produk tidak ditemukan.', 400);
        }
        productName = nonHniRes.rows[0].name;
      }

      // 2. Jika pecah kemasan (FRACTION_BREAKDOWN), tambah stok produk pecahan
      let resolvedTargetId: string | null = input.targetProductId || null;
      let addedChildQty = 0;
      if (input.movementType === 'FRACTION_BREAKDOWN') {
        const multiplier = Math.floor(Number(input.breakdownQty || defaultBreakdownQty || 0));
        if (multiplier <= 0) {
          throw new AppError('Jumlah pecahan per kemasan (breakdownQty) wajib lebih dari 0.', 400);
        }
        if (!resolvedTargetId) {
          const childLookup = await client.query(
            `SELECT id FROM products.products WHERE parent_product_id = $1 LIMIT 1`,
            [input.productId]
          );
          resolvedTargetId = childLookup.rows[0]?.id || null;
        }
        if (!resolvedTargetId) {
          throw new AppError('Produk pecahan (child fraction) belum ditautkan pada produk induk.', 400);
        }
        addedChildQty = qty * multiplier;
        const childUpdate = await client.query(
          `UPDATE products.products
           SET stock = stock + $1,
               physical_stock = COALESCE(physical_stock, stock) + $1,
               "updatedAt" = NOW()
           WHERE id = $2
           RETURNING id`,
          [addedChildQty, resolvedTargetId]
        );
        if ((childUpdate.rowCount ?? 0) === 0) {
          throw new AppError('Produk pecahan tujuan tidak ditemukan.', 404);
        }
      }

      // 3. Catat ke ledger store.stock_movements
      const movementId = `MOV-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
      const insertRes = await client.query(
        `INSERT INTO store.stock_movements
           (id, product_id, product_name, movement_type, qty, target_product_id, added_child_qty,
            recipient_or_debtor, notes, hsis_sync_status, actor_id, actor_email, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
         RETURNING id, product_id AS "productId", product_name AS "productName",
                   movement_type AS "movementType", qty, target_product_id AS "targetProductId",
                   added_child_qty AS "addedChildQty", recipient_or_debtor AS "recipientOrDebtor",
                   notes, hsis_sync_status AS "hsisSyncStatus", created_at AS "createdAt"`,
        [
          movementId,
          input.productId,
          productName,
          input.movementType,
          qty,
          resolvedTargetId,
          addedChildQty,
          input.recipientOrDebtorName?.trim() || null,
          input.notes?.trim() || null,
          hsisSyncStatus,
          actor.id,
          actor.email || null,
        ]
      );

      await client.query('COMMIT');

      await logStoreActivity({
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.staffRole,
        action: `STOCK_${input.movementType}`,
        module: 'INVENTORY',
        entityId: movementId,
        summary: `Catat mutasi stok fisik ${input.movementType}: ${productName} (-${qty}${addedChildQty > 0 ? `, pecahan +${addedChildQty}` : ''})`,
        metadata: { productId: input.productId, qty, movementType: input.movementType, hsisSyncStatus },
      }).catch(() => {});

      return insertRes.rows[0];
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },

  async listMovements(options?: {
    page?: number;
    limit?: number;
    movementType?: string;
    hsisSyncStatus?: string;
  }) {
    const page = Math.max(1, Number(options?.page || 1));
    const limit = Math.min(100, Math.max(1, Number(options?.limit || 30)));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: any[] = [];

    if (options?.movementType && options.movementType !== 'ALL') {
      params.push(options.movementType);
      conditions.push(`movement_type = $${params.length}`);
    }
    if (options?.hsisSyncStatus && options.hsisSyncStatus !== 'ALL') {
      params.push(options.hsisSyncStatus);
      conditions.push(`hsis_sync_status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const res = await pool.query(
      `SELECT id, product_id AS "productId", product_name AS "productName",
              movement_type AS "movementType", qty, target_product_id AS "targetProductId",
              added_child_qty AS "addedChildQty", recipient_or_debtor AS "recipientOrDebtor",
              notes, hsis_sync_status AS "hsisSyncStatus", hsis_invoice_id AS "hsisInvoiceId",
              actor_email AS "actorEmail", created_at AS "createdAt",
              COUNT(*) OVER()::int AS _total_count
       FROM store.stock_movements
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, limit, offset]
    );

    const rows = res.rows || [];
    const totalItems = rows.length > 0 ? Number(rows[0]._total_count) || 0 : 0;
    return {
      data: rows.map(({ _total_count, ...rest }) => rest),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.ceil(totalItems / limit) || 1,
      },
    };
  },

  async markHsisPosted(movementId: string, hsisInvoiceId?: string) {
    const res = await pool.query(
      `UPDATE store.stock_movements
       SET hsis_sync_status = 'POSTED',
           hsis_invoice_id = COALESCE($2, hsis_invoice_id)
       WHERE id = $1
       RETURNING id, hsis_sync_status AS "hsisSyncStatus", hsis_invoice_id AS "hsisInvoiceId"`,
      [movementId, hsisInvoiceId?.trim() || null]
    );
    if ((res.rowCount ?? 0) === 0) {
      throw new AppError('Catatan mutasi stok tidak ditemukan.', 404);
    }
    return res.rows[0];
  },
};
