import crypto from 'crypto';
import { all, and, or } from '@prisma/orm-postgres/orm-client';
import { db, pool } from '@/prisma/db';
import { AppError } from '@/utils/AppError';
import { logStoreActivity } from '@/utils/auditLog';
import { restoreOrderItemsStock } from '@/utils/stockSync';

export const erpExtensionsService = {
  // Cashier shift management
  async getCurrentShift(cashierId?: string) {
    return db.orm.store.CashierShift
      .where((s) => (cashierId ? and(s.status.eq('OPEN'), s.cashierId.eq(cashierId)) : s.status.eq('OPEN')))
      .select(
        'id',
        'cashierId',
        'cashierName',
        'deviceId',
        'openingCash',
        'closingCash',
        'expectedCash',
        'cashDifference',
        'totalCashSales',
        'totalNonCashSales',
        'totalTransactions',
        'status',
        'notes',
        'openedAt',
        'closedAt'
      )
      .orderBy((s) => s.openedAt.desc())
      .first();
  },

  async getShifts(limit = 30) {
    return db.orm.store.CashierShift
      .select(
        'id',
        'cashierId',
        'cashierName',
        'deviceId',
        'openingCash',
        'closingCash',
        'expectedCash',
        'cashDifference',
        'totalCashSales',
        'totalNonCashSales',
        'totalTransactions',
        'status',
        'notes',
        'openedAt',
        'closedAt'
      )
      .orderBy((s) => s.openedAt.desc())
      .limit(limit)
      .all();
  },

  async openShift(
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: { openingCash: number; deviceId?: string; cashierName?: string; notes?: string }
  ) {
    const existing = await this.getCurrentShift(actor.id);
    if (existing) {
      throw new AppError('Shift kasir Anda masih terbuka. Tutup shift sebelumnya terlebih dahulu.', 400);
    }

    const user = await db.orm.core_auth.User
      .where({ id: actor.id })
      .select('fullName', 'email')
      .first();

    const cashierName =
      payload.cashierName?.trim() ||
      user?.fullName ||
      actor.email ||
      'Kasir Toko';

    const openingCash = Math.max(0, Number(payload.openingCash || 0));
    const id = `SHF-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;

    const created = await db.orm.store.CashierShift
      .select(
        'id',
        'cashierId',
        'cashierName',
        'deviceId',
        'openingCash',
        'expectedCash',
        'status',
        'notes',
        'openedAt'
      )
      .create({
        id,
        cashierId: actor.id,
        cashierName,
        deviceId: payload.deviceId || null,
        openingCash,
        expectedCash: openingCash,
        status: 'OPEN',
        notes: payload.notes || null,
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'OPEN_SHIFT',
      module: 'CASHIER',
      entityId: id,
      summary: `Membuka shift kasir ${cashierName} dengan modal awal Rp ${openingCash.toLocaleString('id-ID')}`,
      metadata: { openingCash, deviceId: payload.deviceId || null },
    });

    return created;
  },

  async closeShift(
    shiftId: string,
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: { closingCash: number; notes?: string }
  ) {
    const shift = await db.orm.store.CashierShift
      .where({ id: shiftId })
      .first();

    if (!shift) {
      throw new AppError('Shift kasir tidak ditemukan.', 404);
    }
    if (shift.status === 'CLOSED') {
      throw new AppError('Shift kasir ini sudah ditutup.', 400);
    }

    // Aggregate POS sales created during this shift window
    const salesRes = await pool.query(
      `SELECT
         COUNT(*)::int AS total_tx,
         COALESCE(SUM(CASE WHEN "paymentMethod" IN ('CASH_STORE', 'CASH', 'COD') THEN "totalAmount" ELSE 0 END), 0) AS cash_sales,
         COALESCE(SUM(CASE WHEN "paymentMethod" NOT IN ('CASH_STORE', 'CASH', 'COD') THEN "totalAmount" ELSE 0 END), 0) AS non_cash_sales
       FROM orders.orders
       WHERE "createdAt" >= $1
         AND "paymentStatus" = 'PAID'
         AND COALESCE(source_channel, 'ONLINE') IN ('POS', 'OFFLINE', 'KASIR')`,
      [shift.openedAt]
    );

    const totalCashSales = Number(salesRes.rows[0]?.cash_sales || 0);
    const totalNonCashSales = Number(salesRes.rows[0]?.non_cash_sales || 0);
    const totalTransactions = Number(salesRes.rows[0]?.total_tx || 0);
    const expectedCash = Number(shift.openingCash || 0) + totalCashSales;
    const closingCash = Math.max(0, Number(payload.closingCash || 0));
    const cashDifference = closingCash - expectedCash;

    const updated = await db.orm.store.CashierShift
      .where({ id: shiftId })
      .select(
        'id',
        'cashierId',
        'cashierName',
        'openingCash',
        'closingCash',
        'expectedCash',
        'cashDifference',
        'totalCashSales',
        'totalNonCashSales',
        'totalTransactions',
        'status',
        'notes',
        'openedAt',
        'closedAt'
      )
      .update({
        closingCash,
        expectedCash,
        cashDifference,
        totalCashSales,
        totalNonCashSales,
        totalTransactions,
        status: 'CLOSED',
        notes: payload.notes || shift.notes || null,
        closedAt: new Date().toISOString(),
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'CLOSE_SHIFT',
      module: 'CASHIER',
      entityId: shiftId,
      summary: `Menutup shift kasir ${shift.cashierName} (Selisih kas: Rp ${cashDifference.toLocaleString('id-ID')})`,
      metadata: { expectedCash, closingCash, cashDifference, totalTransactions },
    });

    return updated;
  },

  // Suppliers and purchasing (accounts payable)
  async getSuppliers() {
    return db.orm.store.Supplier
      .select(
        'id',
        'code',
        'name',
        'contactPerson',
        'phone',
        'email',
        'address',
        'notes',
        'isActive',
        'createdAt'
      )
      .orderBy((s) => s.createdAt.desc())
      .all();
  },

  async createSupplier(
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: {
      code?: string;
      name: string;
      contactPerson?: string;
      phone?: string;
      email?: string;
      address?: string;
      notes?: string;
    }
  ) {
    if (!payload.name?.trim()) {
      throw new AppError('Nama supplier wajib diisi.', 400);
    }
    const id = `SUP-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const code = payload.code?.trim() || `SUP-${Date.now().toString().slice(-4)}`;

    const created = await db.orm.store.Supplier
      .select(
        'id',
        'code',
        'name',
        'contactPerson',
        'phone',
        'email',
        'address',
        'notes',
        'isActive',
        'createdAt'
      )
      .create({
        id,
        code,
        name: payload.name.trim(),
        contactPerson: payload.contactPerson?.trim() || null,
        phone: payload.phone?.trim() || null,
        email: payload.email?.trim() || null,
        address: payload.address?.trim() || null,
        notes: payload.notes?.trim() || null,
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'CREATE_SUPPLIER',
      module: 'PURCHASING',
      entityId: id,
      summary: `Menambahkan supplier baru: ${payload.name.trim()}`,
    });

    return created;
  },

  async deleteSupplier(
    supplierId: string,
    actor: { id: string; email?: string; staffRole?: string | null }
  ) {
    await db.orm.store.Supplier.where({ id: supplierId }).delete();
    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'DELETE_SUPPLIER',
      module: 'PURCHASING',
      entityId: supplierId,
      summary: `Menghapus supplier ${supplierId}`,
    });
    return { id: supplierId, deleted: true };
  },

  async getPurchaseOrders() {
    const rows = await db.orm.store.PurchaseOrder
      .select(
        'id',
        'poNumber',
        'supplierId',
        'supplierName',
        'status',
        'paymentStatus',
        'subtotal',
        'taxAmount',
        'totalAmount',
        'paidAmount',
        'dueDate',
        'itemsJson',
        'items',
        'notes',
        'createdBy',
        'receivedAt',
        'createdAt'
      )
      .orderBy((po) => po.createdAt.desc())
      .all();

    return rows.map((r) => ({
      id: r.id,
      poNumber: r.poNumber,
      supplierId: r.supplierId,
      supplierName: r.supplierName,
      status: r.status,
      paymentStatus: r.paymentStatus,
      subtotal: r.subtotal,
      taxAmount: r.taxAmount,
      totalAmount: r.totalAmount,
      paidAmount: r.paidAmount,
      dueDate: r.dueDate,
      items: Array.isArray(r.itemsJson) && r.itemsJson.length > 0 ? r.itemsJson : r.items,
      notes: r.notes,
      createdBy: r.createdBy,
      receivedAt: r.receivedAt,
      createdAt: r.createdAt,
    }));
  },

  async createPurchaseOrder(
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: {
      supplierId: string;
      dueDate?: string;
      notes?: string;
      taxAmount?: number;
      items: Array<{ productId?: string; sku?: string; name: string; qty: number; unitCost: number }>;
    }
  ) {
    if (!payload.items || payload.items.length === 0) {
      throw new AppError('Daftar barang Purchase Order tidak boleh kosong.', 400);
    }

    const sup = await db.orm.store.Supplier
      .where({ id: payload.supplierId })
      .select('id', 'name')
      .first();
    if (!sup) {
      throw new AppError('Supplier tidak ditemukan.', 404);
    }

    const subtotal = payload.items.reduce(
      (sum, item) => sum + Number(item.qty || 0) * Number(item.unitCost || 0),
      0
    );
    const taxAmount = Math.max(0, Number(payload.taxAmount || 0));
    const totalAmount = subtotal + taxAmount;
    const id = `PO-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const poNumber = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const created = await db.orm.store.PurchaseOrder.create({
      id,
      poNumber,
      supplierId: sup.id,
      supplierName: sup.name,
      status: 'ORDERED',
      paymentStatus: 'UNPAID',
      subtotal,
      taxAmount,
      totalAmount,
      paidAmount: 0,
      dueDate: payload.dueDate ? new Date(payload.dueDate).toISOString() : null,
      itemsJson: payload.items,
      notes: payload.notes || null,
      createdBy: actor.email || actor.id,
    });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'CREATE_PO',
      module: 'PURCHASING',
      entityId: id,
      summary: `Membuat Purchase Order ${poNumber} ke ${sup.name} (Rp ${totalAmount.toLocaleString('id-ID')})`,
    });

    return {
      id: created.id,
      poNumber: created.poNumber,
      supplierId: created.supplierId,
      supplierName: created.supplierName,
      status: created.status,
      paymentStatus: created.paymentStatus,
      subtotal: created.subtotal,
      taxAmount: created.taxAmount,
      totalAmount: created.totalAmount,
      paidAmount: created.paidAmount,
      dueDate: created.dueDate,
      items: created.itemsJson,
      notes: created.notes,
      createdAt: created.createdAt,
    };
  },

  async receivePurchaseOrder(
    poId: string,
    actor: { id: string; email?: string; staffRole?: string | null }
  ) {
    const client = await pool.connect();
    let poNumber = '';
    let updatedRow: any;

    try {
      await client.query('BEGIN');

      const poRes = await client.query(
        `SELECT id, po_number, status, items_json FROM store.purchase_orders WHERE id = $1 FOR UPDATE`,
        [poId]
      );
      if (poRes.rows.length === 0) {
        throw new AppError('Purchase Order tidak ditemukan.', 404);
      }
      const po = poRes.rows[0];
      if (po.status === 'RECEIVED') {
        throw new AppError('Purchase Order ini sudah diterima sebelumnya.', 400);
      }
      poNumber = po.po_number;

      const items: Array<{ productId?: string; sku?: string; qty: number }> = Array.isArray(po.items_json)
        ? po.items_json
        : [];

      for (const item of items) {
        const qty = Number(item.qty || 0);
        if (qty <= 0) continue;
        if (item.productId) {
          await client.query(
            `UPDATE products.products
             SET stock = stock + $1,
                 physical_stock = COALESCE(physical_stock, stock, 0) + $1,
                 "updatedAt" = NOW()
             WHERE id = $2`,
            [qty, item.productId]
          );
        } else if (item.sku) {
          await client.query(
            `UPDATE products.products
             SET stock = stock + $1,
                 physical_stock = COALESCE(physical_stock, stock, 0) + $1,
                 "updatedAt" = NOW()
             WHERE sku = $2`,
            [qty, item.sku]
          );
        }
      }

      const updated = await client.query(
        `UPDATE store.purchase_orders
         SET status = 'RECEIVED', received_at = NOW(), updated_at = NOW()
         WHERE id = $1
         RETURNING id, po_number AS "poNumber", status, payment_status AS "paymentStatus", received_at AS "receivedAt"`,
        [poId]
      );
      updatedRow = updated.rows[0];

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'RECEIVE_PO',
      module: 'PURCHASING',
      entityId: poId,
      summary: `Menerima barang PO ${poNumber} dan menambahkan stok ke inventori`,
    });

    return updatedRow;
  },

  async payPurchaseOrder(
    poId: string,
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: { amount: number }
  ) {
    const po = await db.orm.store.PurchaseOrder
      .where({ id: poId })
      .first();
    if (!po) {
      throw new AppError('Purchase Order tidak ditemukan.', 404);
    }

    const payAmount = Math.max(0, Number(payload.amount || 0));
    const newPaid = Math.min(Number(po.totalAmount), Number(po.paidAmount || 0) + payAmount);
    const paymentStatus = newPaid >= Number(po.totalAmount) ? 'PAID' : newPaid > 0 ? 'PARTIAL' : 'UNPAID';

    const updated = await db.orm.store.PurchaseOrder
      .where({ id: poId })
      .select('id', 'poNumber', 'totalAmount', 'paidAmount', 'paymentStatus')
      .update({
        paidAmount: newPaid,
        paymentStatus,
        updatedAt: new Date().toISOString(),
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'PAY_PO',
      module: 'PURCHASING',
      entityId: poId,
      summary: `Membayar hutang PO ${po.poNumber} sebesar Rp ${payAmount.toLocaleString('id-ID')} (${paymentStatus})`,
    });

    return updated;
  },

  // Order returns and refunds (admin)
  async getOrderReturns() {
    const returns = await db.orm.orders.OrderReturn
      .select(
        'id',
        'orderId',
        'orderNumber',
        'userId',
        'reason',
        'description',
        'evidenceUrl',
        'status',
        'adminNotes',
        'refundAmount',
        'processedBy',
        'createdAt'
      )
      .orderBy((r) => r.createdAt.desc())
      .all();

    const userIds = Array.from(new Set(returns.map((r) => r.userId).filter(Boolean)));
    const users = userIds.length > 0
      ? await db.orm.core_auth.User
          .where((u) => u.id.in(userIds))
          .select('id', 'fullName', 'email')
          .all()
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));

    return returns.map((r) => {
      const u = userById.get(r.userId);
      return {
        ...r,
        customerName: u?.fullName ?? null,
        customerEmail: u?.email ?? null,
      };
    });
  },

  async processOrderReturn(
    returnId: string,
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: { status: 'APPROVED' | 'REJECTED' | 'REFUNDED'; adminNotes?: string; refundAmount?: number }
  ) {
    const ret = await db.orm.orders.OrderReturn
      .where({ id: returnId })
      .first();
    if (!ret) {
      throw new AppError('Pengajuan retur tidak ditemukan.', 404);
    }

    const now = new Date().toISOString();
    const updated = await db.orm.orders.OrderReturn
      .where({ id: returnId })
      .select('id', 'orderId', 'orderNumber', 'status', 'adminNotes', 'refundAmount')
      .update({
        status: payload.status,
        adminNotes: payload.adminNotes || null,
        refundAmount: payload.refundAmount ?? ret.refundAmount,
        processedBy: actor.email || actor.id,
        updatedAt: now,
      });

    if (payload.status === 'APPROVED') {
      await db.orm.orders.Order
        .where({ id: ret.orderId })
        .update({ orderStatus: 'RETURN_APPROVED', updatedAt: now });
      if (ret.status !== 'APPROVED' && ret.status !== 'REFUNDED') {
        await restoreOrderItemsStock(ret.orderId);
      }
    } else if (payload.status === 'REJECTED') {
      await db.orm.orders.Order
        .where((o) => and(o.id.eq(ret.orderId), o.orderStatus.eq('RETURN_REQUESTED')))
        .update({ orderStatus: 'COMPLETED', updatedAt: now });
    } else if (payload.status === 'REFUNDED') {
      await db.orm.orders.Order
        .where({ id: ret.orderId })
        .update({ paymentStatus: 'REFUNDED', orderStatus: 'REFUNDED', updatedAt: now });
      if (ret.status !== 'APPROVED' && ret.status !== 'REFUNDED') {
        await restoreOrderItemsStock(ret.orderId);
      }
    }

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: `RETURN_${payload.status}`,
      module: 'RETURNS',
      entityId: returnId,
      summary: `Memproses retur pesanan ${ret.orderNumber} menjadi ${payload.status}`,
    });

    return updated;
  },

  // Audit logs
  async getAuditLogs(filters?: { module?: string; action?: string; search?: string; limit?: number }) {
    const limit = Math.min(Math.max(Number(filters?.limit || 150), 1), 500);

    return db.orm.store.AuditLog
      .where((m) => {
        const conditions: ReturnType<typeof m.module.eq>[] = [];

        if (filters?.module && filters.module !== 'ALL') {
          conditions.push(m.module.ilike(filters.module));
        }
        if (filters?.action && filters.action !== 'ALL') {
          conditions.push(m.action.ilike(`%${filters.action}%`));
        }
        if (filters?.search?.trim()) {
          const pattern = `%${filters.search.trim()}%`;
          conditions.push(
            or(m.summary.ilike(pattern), m.actorEmail.ilike(pattern), m.entityId.ilike(pattern))
          );
        }

        return conditions.length > 0 ? and(...conditions) : all();
      })
      .select(
        'id',
        'actorId',
        'actorEmail',
        'actorRole',
        'action',
        'module',
        'entityId',
        'summary',
        'metadata',
        'createdAt'
      )
      .orderBy((m) => m.createdAt.desc())
      .limit(limit)
      .all();
  },

  // Product categories and units
  async getProductCategories() {
    return db.orm.products.Category
      .where({ isActive: true })
      .select('id', 'name', 'slug', 'description', 'isActive')
      .orderBy((c) => c.name.asc())
      .all();
  },

  async createProductCategory(
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: { name: string; description?: string }
  ) {
    if (!payload.name?.trim()) throw new AppError('Nama kategori wajib diisi.', 400);
    const name = payload.name.trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    const id = `CAT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const created = await db.orm.products.Category
      .select('id', 'name', 'slug', 'description', 'isActive')
      .upsert({
        conflictOn: { name },
        create: {
          id,
          name,
          slug,
          description: payload.description || null,
        },
        update: {
          isActive: true,
        },
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'CREATE_CATEGORY',
      module: 'INVENTORY',
      entityId: created?.id || id,
      summary: `Menambahkan kategori produk: ${name}`,
    });

    return created;
  },

  async getProductUnits() {
    return db.orm.products.Unit
      .where({ isActive: true })
      .select('id', 'code', 'name', 'isActive')
      .orderBy((u) => u.code.asc())
      .all();
  },

  async createProductUnit(
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: { code: string; name?: string }
  ) {
    if (!payload.code?.trim()) throw new AppError('Kode satuan barang wajib diisi.', 400);
    const code = payload.code.trim();
    const name = payload.name?.trim() || code;
    const id = `UNT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const created = await db.orm.products.Unit
      .select('id', 'code', 'name', 'isActive')
      .upsert({
        conflictOn: { code },
        create: { id, code, name },
        update: { isActive: true },
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'CREATE_UNIT',
      module: 'INVENTORY',
      entityId: created?.id || id,
      summary: `Menambahkan satuan produk: ${code}`,
    });

    return created;
  },

  // Store settings
  async getStoreSettings() {
    const row = await db.orm.store.StoreSettings
      .where({ id: 'default' })
      .select(
        'id',
        'storeName',
        'storeTagline',
        'isOpen',
        'taxRatePercent',
        'serviceFee',
        'minOrderAmount',
        'autoCancelMinutes',
        'manualBankAccounts',
        'updatedBy',
        'updatedAt'
      )
      .first();

    return row || {
      id: 'default',
      storeName: 'BC HNI Bukittinggi 3',
      storeTagline: 'Pusat Produk Halal & Herbal Terpercaya',
      isOpen: true,
      taxRatePercent: 0,
      serviceFee: 0,
      minOrderAmount: 0,
      autoCancelMinutes: 1440,
      manualBankAccounts: [],
    };
  },

  async updateStoreSettings(
    actor: { id: string; email?: string; staffRole?: string | null },
    payload: {
      storeName?: string;
      storeTagline?: string;
      isOpen?: boolean;
      taxRatePercent?: number;
      serviceFee?: number;
      minOrderAmount?: number;
      autoCancelMinutes?: number;
      manualBankAccounts?: any[];
    }
  ) {
    const current = await this.getStoreSettings();
    const storeName = payload.storeName ?? current.storeName;
    const storeTagline = payload.storeTagline ?? current.storeTagline;
    const isOpen = payload.isOpen ?? current.isOpen;
    const taxRatePercent = Number(payload.taxRatePercent ?? current.taxRatePercent ?? 0);
    const serviceFee = Number(payload.serviceFee ?? current.serviceFee ?? 0);
    const minOrderAmount = Number(payload.minOrderAmount ?? current.minOrderAmount ?? 0);
    const autoCancelMinutes = Number(payload.autoCancelMinutes ?? current.autoCancelMinutes ?? 1440);
    const manualBankAccounts = payload.manualBankAccounts ?? current.manualBankAccounts ?? [];
    const updatedBy = actor.email || actor.id;
    const now = new Date().toISOString();

    const updated = await db.orm.store.StoreSettings
      .select(
        'id',
        'storeName',
        'storeTagline',
        'isOpen',
        'taxRatePercent',
        'serviceFee',
        'minOrderAmount',
        'autoCancelMinutes',
        'manualBankAccounts',
        'updatedBy',
        'updatedAt'
      )
      .upsert({
        conflictOn: { id: 'default' },
        create: {
          id: 'default',
          storeName,
          storeTagline,
          isOpen,
          taxRatePercent,
          serviceFee,
          minOrderAmount,
          autoCancelMinutes,
          manualBankAccounts,
          updatedBy,
          updatedAt: now,
        },
        update: {
          storeName,
          storeTagline,
          isOpen,
          taxRatePercent,
          serviceFee,
          minOrderAmount,
          autoCancelMinutes,
          manualBankAccounts,
          updatedBy,
          updatedAt: now,
        },
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'UPDATE_STORE_SETTINGS',
      module: 'SETTINGS',
      entityId: 'default',
      summary: 'Memperbarui konfigurasi pengaturan toko terpusat',
    });

    return updated;
  },

  // RBAC roles and permissions
  async getRbacRoles() {
    const [roles, allPerms] = await Promise.all([
      db.orm.core_auth.Role
        .include('permissions')
        .include('users', (u) => u.count())
        .orderBy((r) => r.name.asc())
        .all(),
      db.orm.core_auth.Permission
        .select('id', 'code')
        .all(),
    ]);

    const permCodeById = new Map(allPerms.map((p) => [p.id, p.code]));

    return roles
      .sort((a, b) => (b.isSystem ? 1 : 0) - (a.isSystem ? 1 : 0) || a.name.localeCompare(b.name))
      .map((r) => ({
        id: r.id,
        name: r.name,
        displayName: r.displayName,
        description: r.description,
        isSystem: r.isSystem,
        permissions: r.permissions
          .map((rp) => permCodeById.get(rp.permissionId))
          .filter((code): code is string => Boolean(code))
          .sort((a, b) => a.localeCompare(b)),
        userCount: Number(r.users ?? 0),
      }));
  },

  async getRbacPermissions() {
    return db.orm.core_auth.Permission
      .select('id', 'code', 'group', 'description')
      .orderBy([(p) => p.group.asc(), (p) => p.code.asc()])
      .all();
  },

  async updateRolePermissions(
    roleId: string,
    actor: { id: string; email?: string; staffRole?: string | null },
    permissionCodes: string[]
  ) {
    const role = await db.orm.core_auth.Role
      .where({ id: roleId })
      .select('id', 'name')
      .first();
    if (!role) {
      throw new AppError('Role tidak ditemukan.', 404);
    }

    await db.orm.core_auth.RolePermission.where({ roleId }).deleteAll();

    if (Array.isArray(permissionCodes) && permissionCodes.length > 0) {
      const perms = await db.orm.core_auth.Permission
        .where((p) => p.code.in(permissionCodes))
        .select('id')
        .all();
      const uniquePermIds = Array.from(new Set(perms.map((p) => p.id)));
      if (uniquePermIds.length > 0) {
        await db.orm.core_auth.RolePermission.createAll(
          uniquePermIds.map((permissionId) => ({ roleId, permissionId }))
        );
      }
    }

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'UPDATE_ROLE_PERMISSIONS',
      module: 'RBAC',
      entityId: roleId,
      summary: `Memperbarui ${permissionCodes.length} permission untuk role ${role.name}`,
    });

    return { roleId, permissions: permissionCodes };
  },

  async assignUserRole(
    userId: string,
    actor: { id: string; email?: string; staffRole?: string | null },
    roleName: string
  ) {
    const normalizedRoleName = String(roleName ?? '').toLowerCase();
    const candidates = normalizedRoleName
      ? await db.orm.core_auth.Role
          .where((r) => r.name.ilike(normalizedRoleName))
          .select('id', 'name')
          .all()
      : [];
    const role = candidates.find((r) => r.name.toLowerCase() === normalizedRoleName) || null;
    if (!role) {
      throw new AppError('Role tidak ditemukan.', 404);
    }

    await db.orm.core_auth.UserRole.where({ userId }).deleteAll();
    await db.orm.core_auth.UserRole.create({ userId, roleId: role.id });
    await db.orm.core_auth.User
      .where({ id: userId })
      .update({
        userType: role.name.toUpperCase(),
        updatedAt: new Date().toISOString(),
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'ASSIGN_USER_ROLE',
      module: 'RBAC',
      entityId: userId,
      summary: `Menetapkan role ${role.name} untuk user ${userId}`,
    });

    return { userId, role: role.name };
  },

  // Landing page assets (hero and banner)
  async getPublicLandingAssets(pageKey?: string) {
    const trimmedKey = pageKey ? String(pageKey).trim() : '';
    return db.orm.store.LandingAsset
      .where((a) => (trimmedKey ? and(a.isActive.eq(true), a.pageKey.eq(trimmedKey)) : a.isActive.eq(true)))
      .select(
        'id',
        'pageKey',
        'title',
        'subtitle',
        'ctaLabel',
        'ctaHref',
        'desktopUrl',
        'mobileUrl',
        'desktopWidth',
        'desktopHeight',
        'mobileWidth',
        'mobileHeight',
        'altText',
        'sortOrder',
        'isActive',
        'createdAt',
        'updatedAt'
      )
      .orderBy([(a) => a.sortOrder.asc(), (a) => a.createdAt.desc()])
      .all();
  },

  async getLandingAssets(pageKey?: string) {
    const trimmedKey = pageKey ? String(pageKey).trim() : '';
    const base = trimmedKey
      ? db.orm.store.LandingAsset.where({ pageKey: trimmedKey })
      : db.orm.store.LandingAsset;

    return base
      .select(
        'id',
        'pageKey',
        'title',
        'subtitle',
        'ctaLabel',
        'ctaHref',
        'desktopUrl',
        'mobileUrl',
        'desktopWidth',
        'desktopHeight',
        'mobileWidth',
        'mobileHeight',
        'altText',
        'sortOrder',
        'isActive',
        'createdAt',
        'updatedAt'
      )
      .orderBy([(a) => a.pageKey.asc(), (a) => a.sortOrder.asc(), (a) => a.createdAt.desc()])
      .all();
  },

  async saveLandingAsset(
    payload: any,
    actor: { id: string; email?: string; staffRole?: string | null }
  ) {
    const pageKey = String(payload?.pageKey || 'home_hero').trim();
    const title = String(payload?.title || '').trim();
    const desktopUrl = String(payload?.desktopUrl || '').trim();
    const mobileUrl = payload?.mobileUrl ? String(payload.mobileUrl).trim() : null;

    if (!title || !desktopUrl) {
      throw new AppError('Judul dan URL gambar desktop wajib diisi.', 400);
    }

    const desktopWidth = payload?.desktopWidth ? Number(payload.desktopWidth) : null;
    const desktopHeight = payload?.desktopHeight ? Number(payload.desktopHeight) : null;
    const mobileWidth = payload?.mobileWidth ? Number(payload.mobileWidth) : null;
    const mobileHeight = payload?.mobileHeight ? Number(payload.mobileHeight) : null;

    // Enforce landscape desktop and portrait mobile aspect/resolution constraints
    if (desktopWidth && desktopHeight) {
      if (desktopWidth <= desktopHeight) {
        throw new AppError(
          `Gambar Desktop Hero wajib berorientasi Landscape (lebar > tinggi). Ukuran terdeteksi: ${desktopWidth}x${desktopHeight}px.`,
          400
        );
      }
      if (desktopWidth < 1200 || desktopHeight < 500) {
        throw new AppError(
          `Resolusi minimum Gambar Desktop Hero adalah 1200x500px agar tidak pecah. Ukuran terdeteksi: ${desktopWidth}x${desktopHeight}px.`,
          400
        );
      }
    }

    if (mobileUrl && mobileWidth && mobileHeight) {
      if (mobileHeight < mobileWidth) {
        throw new AppError(
          `Gambar Mobile Hero wajib berorientasi Portrait/Vertikal (tinggi >= lebar). Ukuran terdeteksi: ${mobileWidth}x${mobileHeight}px.`,
          400
        );
      }
      if (mobileWidth < 600 || mobileHeight < 700) {
        throw new AppError(
          `Resolusi minimum Gambar Mobile Portrait adalah 600x700px. Ukuran terdeteksi: ${mobileWidth}x${mobileHeight}px.`,
          400
        );
      }
    }

    const id = payload?.id ? String(payload.id).trim() : `LND-${Date.now().toString(36).toUpperCase()}`;
    const subtitle = payload?.subtitle ? String(payload.subtitle) : null;
    const ctaLabel = payload?.ctaLabel ? String(payload.ctaLabel) : null;
    const ctaHref = payload?.ctaHref ? String(payload.ctaHref) : null;
    const altText = payload?.altText ? String(payload.altText) : title;
    const sortOrder = Number(payload?.sortOrder || 0);
    const isActive = payload?.isActive !== false;
    const now = new Date().toISOString();

    const saved = await db.orm.store.LandingAsset
      .select(
        'id',
        'pageKey',
        'title',
        'subtitle',
        'ctaLabel',
        'ctaHref',
        'desktopUrl',
        'mobileUrl',
        'desktopWidth',
        'desktopHeight',
        'mobileWidth',
        'mobileHeight',
        'altText',
        'sortOrder',
        'isActive',
        'createdAt',
        'updatedAt'
      )
      .upsert({
        conflictOn: { id },
        create: {
          id,
          pageKey,
          title,
          subtitle,
          ctaLabel,
          ctaHref,
          desktopUrl,
          mobileUrl,
          desktopWidth,
          desktopHeight,
          mobileWidth,
          mobileHeight,
          altText,
          sortOrder,
          isActive,
          updatedAt: now,
        },
        update: {
          pageKey,
          title,
          subtitle,
          ctaLabel,
          ctaHref,
          desktopUrl,
          mobileUrl,
          desktopWidth,
          desktopHeight,
          mobileWidth,
          mobileHeight,
          altText,
          sortOrder,
          isActive,
          updatedAt: now,
        },
      });

    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'SAVE_LANDING_ASSET',
      module: 'LANDING_ASSETS',
      entityId: id,
      summary: `Menyimpan asset landing page (${pageKey}): ${title}`,
    });

    return saved;
  },

  async deleteLandingAsset(
    id: string,
    actor: { id: string; email?: string; staffRole?: string | null }
  ) {
    const deleted = await db.orm.store.LandingAsset
      .where({ id })
      .select('id')
      .delete();
    if (!deleted) {
      throw new AppError('Asset landing page tidak ditemukan.', 404);
    }
    await logStoreActivity({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.staffRole,
      action: 'DELETE_LANDING_ASSET',
      module: 'LANDING_ASSETS',
      entityId: id,
      summary: `Menghapus asset landing page ${id}`,
    });
    return { deleted: true, id };
  },
};
