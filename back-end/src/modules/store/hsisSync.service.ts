import { db, pool } from "@/prisma/db";
import { axiosClient } from "@/config/axios";
import { AppError } from "@/utils/AppError";
import { productsService } from "../products/products.service";
import { generateOrderSlug } from "../checkout/checkout.service";

const ACTIVE_PENDING_STATUSES = new Set([
  "PENDING_PAYMENT",
  "WAITING_APPROVAL",
  "PAID",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "READY_FOR_PICKUP",
  "COMPLETED",
]);

const HSIS_SYNC_ADVISORY_LOCK_ID = 88442211;
export async function withHsisSyncLock<T>(fn: () => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let acquired = false;
  try {
    const lockRes = await client.query(
      `SELECT pg_try_advisory_lock($1) AS acquired`,
      [HSIS_SYNC_ADVISORY_LOCK_ID]
    );
    acquired = Boolean(lockRes.rows[0]?.acquired);
    if (!acquired) {
      throw new AppError(
        "Proses sinkronisasi HSIS sedang berjalan di worker lain. Tunggu beberapa saat hingga selesai.",
        409
      );
    }
    return await fn();
  } finally {
    if (acquired) {
      await client
        .query(`SELECT pg_advisory_unlock($1)`, [HSIS_SYNC_ADVISORY_LOCK_ID])
        .catch(() => {});
    }
    client.release();
  }
}

export function getDefaultMonthRange(refDate = new Date()): { hari1: string; hari2: string } {
  const year = refDate.getFullYear();
  const monthIdx = refDate.getMonth(); // 0-based
  const mm = String(monthIdx + 1).padStart(2, "0");
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  return {
    hari1: `${year}-${mm}-01`,
    hari2: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function validateSingleMonthPeriod(hari1: string, hari2: string): { hari1: string; hari2: string } {
  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  const h1 = String(hari1 || "").trim();
  const h2 = String(hari2 || "").trim();
  if (!isoRegex.test(h1) || !isoRegex.test(h2)) {
    throw new AppError("Format tanggal hari1 dan hari2 wajib YYYY-MM-DD.", 400);
  }
  const d1 = new Date(`${h1}T00:00:00Z`);
  const d2 = new Date(`${h2}T00:00:00Z`);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) {
    throw new AppError("Tanggal periode tidak valid.", 400);
  }
  if (d1.getTime() > d2.getTime()) {
    throw new AppError("Tanggal mulai (hari1) tidak boleh lebih besar dari tanggal akhir (hari2).", 400);
  }
  if (h1.slice(0, 7) !== h2.slice(0, 7)) {
    throw new AppError(
      "Rentang tanggal sync penjualan HSIS wajib berada dalam 1 periode / satu bulan yang sama.",
      400
    );
  }
  return { hari1: h1, hari2: h2 };
}

export function parseHsisDate(sd?: string): string {
  if (!sd) return new Date().toISOString();
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(sd.trim());
  if (match) {
    const [, dd, mm, yyyy] = match;
    return new Date(`${yyyy}-${mm}-${dd}T00:00:00.000Z`).toISOString();
  }
  const parsed = new Date(sd);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export interface HsisJualanRow {
  nd: string;
  sc: string;
  sd: string;
  tvp: string | number;
  tvs: string | number;
  qty: string | number | null;
  is_leaf: string | boolean;
  cn: string;
  jb?: string;
  potongan?: string | number;
  sebelum_potongan?: string | number;
}

export interface HsisJualanLine {
  id: number | string;
  pc: string;
  pn: string;
  tt: string | number;
  vp: string | number;
  qty: number;
  up: string | number;
}

export interface SuggestedMatch {
  hsisInvoiceId: string;
  hsisMemberId: string;
  hsisCustomerName: string;
  hsisDate: string;
  hsisAmount: number;
  orderId: string;
  orderNumber: string;
  orderAmount: number;
}

export const hsisSyncService = {
  async getPendingHsisOrders(limit = 200) {
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
    const statuses = Array.from(ACTIVE_PENDING_STATUSES);

    const ordersRes = await pool.query(
      `SELECT
         o.id, o."orderNumber", o.slug, o."createdAt", o."orderStatus",
         o."paymentStatus", o."totalAmount", o."totalTpPoints",
         o."recipientName", o.hsis_member_id,
         u."fullName" AS "userFullName",
         hp."hniMemberId" AS "profileHniMemberId"
       FROM orders.orders o
       LEFT JOIN core_auth.users u ON u.id = o."userId"
       LEFT JOIN core_auth.hni_profiles hp ON hp."userId" = u.id
       WHERE o.invoice_id IS NULL
         AND COALESCE(o.source_channel, 'ONLINE') <> 'OFFLINE_HSIS'
         AND o."orderStatus" = ANY($1::text[])
       ORDER BY o."createdAt" DESC
       LIMIT $2`,
      [statuses, safeLimit]
    );

    const pending = ordersRes.rows || [];
    const orderIds = pending.map((o: any) => o.id);
    const itemsMap = new Map<string, any[]>();

    if (orderIds.length > 0) {
      const itemsRes = await pool.query(
        `SELECT "orderId", "productId", sku, "productName", qty, "unitPrice", "totalPrice"
         FROM orders.order_items
         WHERE "orderId" = ANY($1::text[])`,
        [orderIds]
      );
      for (const it of itemsRes.rows || []) {
        const list = itemsMap.get(it.orderId) || [];
        list.push({
          productId: it.productId,
          sku: it.sku || null,
          productName: it.productName,
          qty: Number(it.qty) || 0,
          unitPrice: Number(it.unitPrice) || 0,
          totalPrice: Number(it.totalPrice) || 0,
        });
        itemsMap.set(it.orderId, list);
      }
    }

    return pending.map((order: any) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      slug: order.slug || generateOrderSlug(order.orderNumber),
      createdAt: order.createdAt,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      totalAmount: Number(order.totalAmount) || 0,
      totalTpPoints: Number(order.totalTpPoints) || 0,
      customerName: order.recipientName || order.userFullName || "Pelanggan",
      hniMemberId: order.profileHniMemberId || order.hsis_member_id || null,
      integrationStatus: "BELUM_INTEGRASI_HSIS",
      items: itemsMap.get(order.id) || [],
    }));
  },

  async getOfflineHsisOrders(limit = 200) {
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
    const ordersRes = await pool.query(
      `SELECT
         id, "orderNumber", invoice_id, source_channel,
         hsis_member_id, hsis_customer_name, "recipientName",
         hsis_sale_type, "totalAmount", "totalTpPoints", "createdAt"
       FROM orders.orders
       WHERE invoice_id IS NOT NULL OR source_channel = 'OFFLINE_HSIS'
       ORDER BY "createdAt" DESC
       LIMIT $1`,
      [safeLimit]
    );

    const synced = ordersRes.rows || [];
    const orderIds = synced.map((o: any) => o.id);
    const itemsMap = new Map<string, any[]>();

    if (orderIds.length > 0) {
      const itemsRes = await pool.query(
        `SELECT "orderId", sku, "productName", qty, "unitPrice", "totalPrice"
         FROM orders.order_items
         WHERE "orderId" = ANY($1::text[])`,
        [orderIds]
      );
      for (const it of itemsRes.rows || []) {
        const list = itemsMap.get(it.orderId) || [];
        list.push({
          sku: it.sku || null,
          productName: it.productName,
          qty: Number(it.qty) || 0,
          unitPrice: Number(it.unitPrice) || 0,
          totalPrice: Number(it.totalPrice) || 0,
        });
        itemsMap.set(it.orderId, list);
      }
    }

    return synced.map((order: any) => {
      const items = itemsMap.get(order.id) || [];
      return {
        id: order.id,
        orderNumber: order.orderNumber,
        invoiceId: order.invoice_id || null,
        sourceChannel: order.source_channel || "ONLINE",
        hsisMemberId: order.hsis_member_id || null,
        hsisCustomerName: order.hsis_customer_name || order.recipientName || "-",
        hsisSaleType: order.hsis_sale_type || "MLM",
        totalAmount: Number(order.totalAmount) || 0,
        totalTpPoints: Number(order.totalTpPoints) || 0,
        createdAt: order.createdAt,
        itemsCount: items.length,
        items,
      };
    });
  },

  async syncHsisSales(options?: {
    custId?: string;
    hari1?: string;
    hari2?: string;
    maxDetailFetch?: number;
    includeLines?: boolean;
    deductLocalStock?: boolean;
  }) {
    const defaults = getDefaultMonthRange();
    const { hari1, hari2 } = validateSingleMonthPeriod(
      options?.hari1 || defaults.hari1,
      options?.hari2 || defaults.hari2
    );
    const custId = String(options?.custId || "").trim();
    const includeLines = options?.includeLines === true;
    const batchLimit = includeLines
      ? Math.min(Math.max(Number(options?.maxDetailFetch ?? 25) || 25, 1), 50)
      : 500;

    return withHsisSyncLock(async () => {
    let saldoSynced = false;
    let saldoError: string | null = null;
    try {
      await productsService.syncHsisProduct();
      saldoSynced = true;
    } catch (err: any) {
      saldoError = err?.message || "Failed to sync HSIS saldo";
    }

    let rawRows: HsisJualanRow[] = [];
    try {
      const res = await axiosClient.get("/jualan", {
        params: {
          custId,
          hari1,
          hari2,
          _dc: Date.now(),
        },
      });
      rawRows = res.data?.data?.rows ?? res.data?.rows ?? (Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      throw new AppError(
        `Gagal mengambil data penjualan HSIS (/jualan): ${err?.message || "Connection error"}`,
        502
      );
    }

    // Filter baris valid: abaikan summary ("Total", is_leaf: false) dan non-produk ("TESTIMONY")
    const validRows = rawRows.filter((r) => {
      const isLeaf = r.is_leaf === true || r.is_leaf === "true";
      const isSummary = !r.nd || r.nd.trim().toLowerCase() === "total";
      const saleType = String(r.jb || "").trim().toUpperCase();
      return isLeaf && !isSummary && saleType === "MLM";
    });

    const pendingOrders = await this.getPendingHsisOrders();
    const imported: string[] = [];
    const skippedExisting: string[] = [];
    const suggestedMatches: SuggestedMatch[] = [];
    const lineErrors: Array<{ invoiceId: string; error: string }> = [];

    // 1. Batch-cek invoice_id yang sudah ada agar tidak menembak DB/HSIS berulang kali
    const allInvoiceIds = validRows.map((r) => String(r.nd).trim());
    const existingInvoiceSet = new Set<string>();
    if (allInvoiceIds.length > 0) {
      try {
        const existRes = await pool.query(
          `SELECT invoice_id FROM orders.orders WHERE invoice_id = ANY($1::text[])`,
          [allInvoiceIds]
        );
        for (const r of existRes.rows || []) {
          if (r.invoice_id) existingInvoiceSet.add(String(r.invoice_id).trim());
        }
      } catch {
        // Fallback ke ORM jika pool belum aktif (misal saat unit test mock)
        for (const invId of allInvoiceIds) {
          const ex = await db.orm.orders.Order.where({ invoiceId: invId }).first();
          if (ex) existingInvoiceSet.add(invId);
        }
      }
    }

    // 2. Pisahkan baris existing, smart match, dan baris baru yang butuh fetch /lines
    const pendingDetailRows: HsisJualanRow[] = [];
    for (const row of validRows) {
      const invoiceId = String(row.nd).trim();
      if (existingInvoiceSet.has(invoiceId)) {
        skippedExisting.push(invoiceId);
        continue;
      }

      const hsisAmount = Number(row.tvs ?? 0);
      const hsisMemberId = String(row.sc || "").trim();

      // Smart Match terhadap order online Tijarah yang belum memiliki invoice_id
      const candidate = pendingOrders.find(
        (po) =>
          po.hniMemberId &&
          po.hniMemberId === hsisMemberId &&
          Math.abs(po.totalAmount - hsisAmount) < 1
      );
      if (candidate) {
        suggestedMatches.push({
          hsisInvoiceId: invoiceId,
          hsisMemberId,
          hsisCustomerName: row.cn || "",
          hsisDate: row.sd || "",
          hsisAmount,
          orderId: candidate.id,
          orderNumber: candidate.orderNumber,
          orderAmount: candidate.totalAmount,
        });
        continue;
      }

      pendingDetailRows.push(row);
    }

    // 3. Batasi jumlah fetch /lines per eksekusi (maks batchLimit) + jeda sopan agar aman dari rate-limit HSIS
    const batchRows = pendingDetailRows.slice(0, batchLimit);
    let remainingToSyncCount = Math.max(0, pendingDetailRows.length - batchRows.length);
    let rateLimitedStop = false;

    for (let idx = 0; idx < batchRows.length; idx++) {
      const row = batchRows[idx];
      const invoiceId = String(row.nd).trim();
      const hsisAmount = Number(row.tvs ?? 0);
      const hsisMemberId = String(row.sc || "").trim();

      if (includeLines && idx > 0 && process.env.NODE_ENV !== "test") {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }

      // Mode lazy (default): hanya simpan header dari /jualan; /lines baru di-hit saat detail dibuka.
      let lines: HsisJualanLine[] = [];
      if (includeLines) {
        try {
          const lineRes = await axiosClient.get(`/jualan/${encodeURIComponent(invoiceId)}/lines`, {
            params: { _dc: Date.now() },
          });
          lines = Array.isArray(lineRes.data?.data)
            ? lineRes.data.data
            : Array.isArray(lineRes.data)
              ? lineRes.data
              : [];
        } catch (err: any) {
          const status = err?.response?.status;
          lineErrors.push({
            invoiceId,
            error: err?.message || "Failed to fetch /lines",
          });
          if (status === 429 || status === 401 || status === 403) {
            rateLimitedStop = true;
            remainingToSyncCount += batchRows.length - idx;
            break;
          }
          continue;
        }
      }

      // Resolusi userId dari hni_profiles berdasarkan sc, fallback ke WALKIN_HSIS
      const hniProfile = hsisMemberId
        ? await db.orm.core_auth.HNIProfile.where({ hniMemberId: hsisMemberId }).first()
        : null;
      const resolvedUserId = hniProfile?.userId || "WALKIN_HSIS";

      const subtotal = Number(row.sebelum_potongan ?? hsisAmount);
      const discountAmount = Math.max(0, subtotal - hsisAmount);
      const totalTpPoints = Math.round(Number(row.tvp ?? 0));
      const orderNumber = `HSIS-${invoiceId}`;
      const slug = generateOrderSlug(orderNumber);

      const txClient = await pool.connect();
      let createdOrderId = "";
      try {
        await txClient.query("BEGIN");
        const newOrderId = crypto.randomUUID();
        createdOrderId = newOrderId;
        const nowIso = new Date().toISOString();
        await txClient.query(
          `INSERT INTO orders.orders (
            id, "orderNumber", slug, "userId", "isAgentPriceApplied",
            "shippingType", "recipientName", "shippingAddressText", "shippingCourier",
            subtotal, "shippingCost", "discountAmount", "totalAmount", "totalTpPoints",
            "paymentMethod", "paymentStatus", "orderStatus",
            hsis_posting_status, hsis_receipt_no, hsis_posted_at,
            invoice_id, source_channel, hsis_member_id, hsis_customer_name, hsis_sale_type,
            "createdAt", "updatedAt"
          ) VALUES (
            $1, $2, $3, $4, true,
            'PICKUP', $5, 'Transaksi Offline Gerai (Sinkronisasi HSIS)', 'OFFLINE_STORE',
            $6, 0, $7, $8, $9,
            'CASH_STORE', 'PAID', 'COMPLETED',
            'POSTED', $10, $11,
            $10, 'OFFLINE_HSIS', $12, $13, 'MLM',
            $14, $14
          )`,
          [
            newOrderId,
            orderNumber,
            slug,
            resolvedUserId,
            row.cn || hniProfile?.hniMemberName || "Pelanggan Walk-In HSIS",
            subtotal,
            discountAmount,
            hsisAmount,
            totalTpPoints,
            invoiceId,
            parseHsisDate(row.sd),
            hsisMemberId || null,
            row.cn || null,
            nowIso,
          ]
        );

        for (const line of lines) {
          const sku = String(line.pc || "").trim();
          const itemQty = Number(line.qty) || 1;
          const prodRes = sku
            ? await txClient.query(
                `SELECT id, stock, COALESCE(physical_stock, stock, 0) AS physical_stock
                 FROM products.products WHERE sku = $1 LIMIT 1`,
                [sku]
              )
            : { rows: [] as any[] };
          const product = prodRes.rows[0] || null;
          await txClient.query(
            `INSERT INTO orders.order_items (
              id, "orderId", "productId", sku, "productName", qty, "unitPrice", "tpPoints", "totalPrice"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              crypto.randomUUID(),
              createdOrderId,
              product?.id || sku || "HSIS_ITEM",
              sku || null,
              String(line.pn || sku || "Produk HSIS"),
              itemQty,
              Number(line.up) || 0,
              Math.round(Number(line.vp) || 0),
              Number(line.tt) || 0,
            ]
          );

          if (options?.deductLocalStock === true && product) {
            await txClient.query(
              `UPDATE products.products
               SET stock = GREATEST(0, COALESCE(stock, 0) - $1),
                   physical_stock = GREATEST(0, COALESCE(physical_stock, stock, 0) - $1),
                   "updatedAt" = NOW()
               WHERE id = $2`,
              [itemQty, product.id]
            );
          }
        }
        await txClient.query("COMMIT");
      } catch (txErr) {
        await txClient.query("ROLLBACK");
        throw txErr;
      } finally {
        txClient.release();
      }

      // Auto-upsert pembeli HSIS ke Agent Network (termasuk yang belum registrasi akun Tijarah)
      if (hsisMemberId) {
        await this.upsertAgentNetworkFromHsis({
          hniId: hsisMemberId,
          name: String(row.cn || hniProfile?.hniMemberName || `Mitra ${hsisMemberId}`).trim(),
          amount: hsisAmount,
          tpPoints: totalTpPoints,
          transactionDate: parseHsisDate(row.sd),
          linkedUserId: hniProfile?.userId || null,
        });
      }

      imported.push(invoiceId);
    }

    console.log(
      `[hsisSyncSales] fetched=${rawRows.length}, valid=${validRows.length}, imported=${imported.length}, skipped=${skippedExisting.length}, suggested=${suggestedMatches.length}, lineErrors=${lineErrors.length}`
    );

    const report = await this.runStockSaldoReconciliation(suggestedMatches);

    return {
      saldoSynced,
      saldoStale: !saldoSynced,
      saldoError,
      totalRowsFetched: rawRows.length,
      validMlmRows: validRows.length,
      importedCount: imported.length,
      importedInvoices: imported,
      skippedExistingCount: skippedExisting.length,
      remainingToSyncCount,
      hasMoreToSync: remainingToSyncCount > 0,
      includeLines,
      batchLimit,
      rateLimitedStop,
      suggestedMatches,
      lineErrors,
      report,
    };
    });
  },

  /**
   * Lazy / On-Demand Sync: mengambil detail item (/jualan/:nd/lines) hanya
   * ketika admin membuka detail order HSIS tertentu yang belum memiliki order_items.
   */
  async syncOrderLines(orderIdOrInvoiceId: string, options?: { deductLocalStock?: boolean }) {
    const key = String(orderIdOrInvoiceId || "").trim();
    if (!key) throw new AppError("Order ID atau Invoice ID HSIS wajib diisi.", 400);

    const order =
      (await db.orm.orders.Order.where({ id: key }).first()) ||
      (await db.orm.orders.Order.where({ invoiceId: key }).first());

    if (!order) {
      throw new AppError("Order tidak ditemukan.", 404);
    }

    const existingItems = await db.orm.orders.OrderItem.where({ orderId: order.id }).all();
    if (existingItems.length > 0) {
      return {
        orderId: order.id,
        invoiceId: order.invoiceId || null,
        alreadySynced: true,
        items: existingItems,
      };
    }

    const invoiceId = String(order.invoiceId || order.hsisReceiptNo || "").trim();
    if (!invoiceId) {
      throw new AppError("Order ini belum memiliki Invoice ID HSIS.", 400);
    }

    let lines: HsisJualanLine[] = [];
    try {
      const lineRes = await axiosClient.get(`/jualan/${encodeURIComponent(invoiceId)}/lines`, {
        params: { _dc: Date.now() },
      });
      lines = Array.isArray(lineRes.data?.data)
        ? lineRes.data.data
        : Array.isArray(lineRes.data)
          ? lineRes.data
          : [];
    } catch (err: any) {
      throw new AppError(
        `Gagal mengambil detail item HSIS (/jualan/${invoiceId}/lines): ${err?.message || "Connection error"}`,
        502
      );
    }

    const createdItems: any[] = [];
    for (const line of lines) {
      const sku = String(line.pc || "").trim();
      const itemQty = Number(line.qty) || 1;
      const product = sku
        ? await db.orm.products.Product.where({ sku }).first()
        : null;
      const created = await db.orm.orders.OrderItem.create({
        orderId: order.id,
        productId: product?.id || sku || "HSIS_ITEM",
        sku: sku || undefined,
        productName: String(line.pn || sku || "Produk HSIS"),
        qty: itemQty,
        unitPrice: Number(line.up) || 0,
        tpPoints: Math.round(Number(line.vp) || 0),
        totalPrice: Number(line.tt) || 0,
      });
      createdItems.push(created);

      if (options?.deductLocalStock === true && product) {
        const nextStock = Math.max(0, Number(product.stock ?? 0) - itemQty);
        const nextPhysical = Math.max(0, Number((product as any).physicalStock ?? product.stock ?? 0) - itemQty);
        await db.orm.products.Product.where({ id: product.id }).update({
          stock: nextStock,
          physicalStock: nextPhysical,
        });
      }
    }

    return {
      orderId: order.id,
      invoiceId,
      alreadySynced: false,
      items: createdItems,
    };
  },

  async upsertAgentNetworkFromHsis(input: {
    hniId: string;
    name: string;
    amount: number;
    tpPoints: number;
    transactionDate: string;
    linkedUserId: string | null;
  }) {
    const hniId = String(input.hniId || "").trim();
    if (!hniId) return;
    try {
      const existing = await pool.query(
        `SELECT id, total_orders, total_spent, total_tp_points FROM store.agents WHERE hni_id = $1 LIMIT 1`,
        [hniId]
      );
      if (existing.rows.length > 0) {
        const row = existing.rows[0];
        await pool.query(
          `UPDATE store.agents
           SET name = COALESCE(NULLIF($1, ''), name),
               is_registered_user = ($2 OR is_registered_user),
               linked_user_id = COALESCE($3, linked_user_id),
               total_orders = COALESCE(total_orders, 0) + 1,
               total_spent = COALESCE(total_spent, 0) + $4,
               total_tp_points = COALESCE(total_tp_points, 0) + $5,
               last_transaction_at = GREATEST(COALESCE(last_transaction_at, $6::timestamptz), $6::timestamptz),
               updated_at = NOW()
           WHERE id = $7`,
          [
            input.name,
            Boolean(input.linkedUserId),
            input.linkedUserId,
            Number(input.amount) || 0,
            Number(input.tpPoints) || 0,
            input.transactionDate,
            row.id,
          ]
        );
      } else {
        const agtId = `HSIS-AGT-${hniId.replace(/[^a-zA-Z0-9]/g, "")}`;
        await pool.query(
          `INSERT INTO store.agents
             (id, name, hni_id, phone, rank, tier, status, role, source_channel, is_registered_user, linked_user_id, total_orders, total_spent, total_tp_points, last_transaction_at)
           VALUES
             ($1, $2, $3, '-', 'AB', 'AGEN_BIAYA', 'ACTIVE', 'AGEN_HNI', 'HSIS_SYNC', $4, $5, 1, $6, $7, $8::timestamptz)
           ON CONFLICT (id) DO UPDATE SET
             total_orders = store.agents.total_orders + 1,
             total_spent = store.agents.total_spent + EXCLUDED.total_spent,
             total_tp_points = store.agents.total_tp_points + EXCLUDED.total_tp_points,
             last_transaction_at = GREATEST(store.agents.last_transaction_at, EXCLUDED.last_transaction_at),
             updated_at = NOW()`,
          [
            agtId,
            input.name,
            hniId,
            Boolean(input.linkedUserId),
            input.linkedUserId,
            Number(input.amount) || 0,
            Number(input.tpPoints) || 0,
            input.transactionDate,
          ]
        );
      }
    } catch (err: any) {
      // Jangan gagalkan sync penjualan jika DB pool tidak aktif (misal saat unit test mock)
      console.warn("[hsisSync] Skipped agent network upsert:", err?.message);
    }
  },

  async syncHsisSaldoOnly() {
    return withHsisSyncLock(async () => {
      const saldoResult = await productsService.syncHsisProduct();
      const report = await this.runStockSaldoReconciliation();
      return {
        ...saldoResult,
        report,
      };
    });
  },

  async linkOrderToHsisInvoice(orderId: string, invoiceId: string) {
    const cleanInvoiceId = String(invoiceId || "").trim();
    if (!cleanInvoiceId) {
      throw new AppError("Invoice ID HSIS wajib diisi", 400);
    }

    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) {
      throw new AppError("Order Tijarah tidak ditemukan", 404);
    }

    const duplicate = await db.orm.orders.Order.where({
      invoiceId: cleanInvoiceId,
    }).first();
    if (duplicate && duplicate.id !== order.id) {
      throw new AppError(
        `Invoice ID ${cleanInvoiceId} sudah tertaut dengan order ${duplicate.orderNumber}`,
        409
      );
    }

    const now = new Date().toISOString();
    await db.orm.orders.Order.where({ id: order.id }).update({
      invoiceId: cleanInvoiceId,
      hsisPostingStatus: "POSTED",
      hsisReceiptNo: cleanInvoiceId,
      hsisPostedAt: now,
    });

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      invoiceId: cleanInvoiceId,
      hsisPostingStatus: "POSTED",
      linkedAt: now,
    };
  },

  async runStockSaldoReconciliation(suggestedMatches: SuggestedMatch[] = []) {
    const allProducts = await db.orm.products.Product.all();
    // Hanya rekonsiliasi produk HNI induk (produk pecahan/eceran & non-HNI tidak punya saldo 1:1 di HSIS)
    const activeProducts = allProducts.filter((p: any) => {
      if (p.isActive === false) return false;
      if (p.isFraction === true || p.is_fraction === true) return false;
      const isNonHni = (p.allowAgentPrice === false || p.allow_agent_price === false) && Number(p.tpPoints ?? 0) === 0;
      return !isNonHni;
    });
    const pendingOrders = await this.getPendingHsisOrders();
    const offlineOrders = await this.getOfflineHsisOrders();

    // Hitung kuantitas per SKU/ProductId pada order yang belum terintegrasi HSIS
    const pendingQtyByProductId = new Map<string, number>();
    const pendingQtyBySku = new Map<string, number>();
    for (const po of pendingOrders) {
      for (const item of po.items) {
        if (item.productId) {
          pendingQtyByProductId.set(
            item.productId,
            (pendingQtyByProductId.get(item.productId) || 0) + item.qty
          );
        }
        if (item.sku) {
          pendingQtyBySku.set(
            item.sku,
            (pendingQtyBySku.get(item.sku) || 0) + item.qty
          );
        }
      }
    }

    const items = activeProducts.map((p) => {
      const tijarahStock = Number(p.stock ?? 0);
      const hsisSaldo = Number(p.pointStock ?? p.stock ?? 0);
      // Selisih mentah positif = HSIS saldo masih lebih banyak daripada stok fisik Tijarah
      const rawDiff = hsisSaldo - tijarahStock;
      const pendingQty =
        (p.sku ? pendingQtyBySku.get(p.sku) : undefined) ??
        pendingQtyByProductId.get(p.id) ??
        0;
      const unexplainedDiff = rawDiff - pendingQty;
      const unitAgentPrice = Number(p.agentPrice ?? 0);

      let status: "SYNCED" | "EXPLAINED_BY_PENDING" | "ANOMALY" = "SYNCED";
      if (unexplainedDiff !== 0) {
        status = "ANOMALY";
      } else if (rawDiff !== 0 || pendingQty !== 0) {
        status = "EXPLAINED_BY_PENDING";
      }

      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        tijarahStock,
        hsisSaldo,
        rawDiff,
        pendingIntegrationQty: pendingQty,
        unexplainedDiff,
        unitAgentPrice,
        tijarahStockValue: tijarahStock * unitAgentPrice,
        hsisSaldoValue: hsisSaldo * unitAgentPrice,
        unexplainedValue: unexplainedDiff * unitAgentPrice,
        status,
      };
    });

    const anomalies = items.filter((i) => i.status === "ANOMALY");
    const explainedByPending = items.filter(
      (i) => i.status === "EXPLAINED_BY_PENDING"
    );

    const totalTijarahStock = items.reduce((s, i) => s + i.tijarahStock, 0);
    const totalHsisSaldo = items.reduce((s, i) => s + i.hsisSaldo, 0);
    const totalPendingAmount = pendingOrders.reduce((s, o) => s + o.totalAmount, 0);
    const totalUnexplainedValue = anomalies.reduce(
      (s, i) => s + i.unexplainedValue,
      0
    );

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        totalProducts: items.length,
        totalTijarahStock,
        totalHsisSaldo,
        rawStockDiff: totalHsisSaldo - totalTijarahStock,
        pendingHsisOrdersCount: pendingOrders.length,
        pendingHsisOrdersAmount: totalPendingAmount,
        explainedItemsCount: explainedByPending.length,
        anomalyItemsCount: anomalies.length,
        totalUnexplainedValue,
        offlineHsisOrdersCount: offlineOrders.length,
      },
      items,
      anomalies,
      pendingOrders,
      offlineOrders,
      suggestedMatches,
    };
  },
};
