import { db, pool } from '@/prisma/db';
import { all, and, or } from '@prisma/orm-postgres/orm-client';
import { signEsignVerifyToken } from '@/utils/esignToken';
import { AppError } from '../../utils/AppError';
import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import net from 'net';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { notificationsService } from '../notifications/notifications.service';
import { cancelExpiredOrders } from '../orders/expireOrders';
import { paymentEvents } from '../payments/paymentEvents';
import { logStoreActivity } from '@/utils/auditLog';
import { restoreOrderItemsStock, restoreVoucherQuotaByCode } from '@/utils/stockSync';
import { voucherService } from '../vouchers/voucher.service';
import { xenditService } from '../../config/xendit';
import { SupportedLanguage, t } from '@/i18n';
import { axiosClient, setRuntimeHsisAuth, getRuntimeHsisAuth } from '@/config/axios';
import {
  captureHsisTokenInteractive,
  startHsisHeadlessLoginSession,
  submitHsisHeadlessLoginSession,
} from './hsis/hsisBrowserAuth';
import { storeMetricsService } from './domains/storeMetrics.service';
import { stockMovementService } from './stockMovement.service';

const execAsync = promisify(exec);

const DEFAULT_DELIVERY_METHODS = [
  {
    id: 'DM-PICKUP',
    name: 'Ambil di Toko (Pickup)',
    code: 'STORE_PICKUP',
    type: 'STORE_PICKUP',
    verificationFlow: 'CASHIER_HANDOVER',
    description: 'Pesanan diambil langsung di outlet toko dan diverifikasi oleh kasir.',
    isActive: true,
    estimatedTime: 'Instan',
    baseCost: 0,
    destinationArea: 'Outlet Toko',
    deliveryCategory: 'STORE_PICKUP',
    originPoolName: null,
    originPoolAddress: null,
    poolStops: [] as string[],
    travelFeeMode: 'PREPAID',
  },
  {
    id: 'DM-PASAMAN',
    name: 'Travel Bintang Terang / Binter (Pasaman)',
    code: 'TRV_PASAMAN',
    type: 'TRAVEL_EXPEDITION',
    verificationFlow: 'USER_VERIFY_DIRECT',
    description: 'Tim BC mengantarkan paket ke Pool Binter Bukittinggi untuk diteruskan ke Pasaman.',
    isActive: true,
    estimatedTime: 'Hari Ini / Besok',
    baseCost: 30000,
    destinationArea: 'Pasaman',
    deliveryCategory: 'TRAVEL_POOL_DROPOFF',
    originPoolName: 'Pool Travel Binter (Bintang Terang) Bukittinggi',
    originPoolAddress: 'Jl. Raya Aur Kuning / Terminal Aur Kuning, Bukittinggi',
    poolStops: [
      'Pool Simpang Empat Pasaman Barat',
      'Pool Lubuk Sikaping Pasaman',
      'Pool Kinali / Titik Perhentian Rute',
    ],
    travelFeeMode: 'PREPAID',
  },
  {
    id: 'DM-LUBUKBASUNG',
    name: 'Travel BSW (Lubuk Basung)',
    code: 'TRV_LUBUK_BASUNG',
    type: 'TRAVEL_EXPEDITION',
    verificationFlow: 'USER_VERIFY_DIRECT',
    description: 'Tim BC mengantarkan paket ke Pool BSW Bukittinggi untuk rute Lubuk Basung.',
    isActive: true,
    estimatedTime: 'Hari Ini / Besok',
    baseCost: 30000,
    destinationArea: 'Lubuk Basung',
    deliveryCategory: 'TRAVEL_POOL_DROPOFF',
    originPoolName: 'Pool Travel BSW Bukittinggi',
    originPoolAddress: 'Terminal Aur Kuning / Loket BSW, Bukittinggi',
    poolStops: [
      'Pool BSW Pasar Lubuk Basung',
      'Pool Simpang Gudang',
      'Titik Perhentian Rute Maninjau - Lubuk Basung',
    ],
    travelFeeMode: 'PREPAID',
  },
  {
    id: 'DM-PAYAKUMBUH',
    name: 'Minibus Sinarmas (Payakumbuh)',
    code: 'TRV_SINARMAS_PYK',
    type: 'TRAVEL_EXPEDITION',
    verificationFlow: 'USER_VERIFY_DIRECT',
    description: 'Tim BC mengantarkan paket ke Pool/Loket Minibus Sinarmas untuk rute Payakumbuh.',
    isActive: true,
    estimatedTime: 'Hari Ini (2-4 Jam)',
    baseCost: 20000,
    destinationArea: 'Payakumbuh',
    deliveryCategory: 'TRAVEL_POOL_DROPOFF',
    originPoolName: 'Pool Minibus Sinarmas Bukittinggi',
    originPoolAddress: 'Terminal Aur Kuning / Loket Sinarmas Bukittinggi',
    poolStops: [
      'Pool Minibus Sinarmas Payakumbuh',
      'Pasar Ibuh Payakumbuh',
      'Titik Perhentian Baso - Tanjung Pati',
    ],
    travelFeeMode: 'PREPAID',
  },
  {
    id: 'DM-GENERAL',
    name: 'Ekspedisi Reguler (Shipping Aggregator)',
    code: 'EXP_GENERAL',
    type: 'TRAVEL_EXPEDITION',
    verificationFlow: 'USER_VERIFY_DIRECT',
    description: 'Pengiriman langsung ke alamat tujuan via Shipping Aggregator (JNE, J&T, SiCepat, POS).',
    isActive: true,
    estimatedTime: '2-4 Hari',
    baseCost: 20000,
    destinationArea: 'General',
    deliveryCategory: 'SHIPPING_AGGREGATOR',
    originPoolName: null,
    originPoolAddress: null,
    poolStops: [] as string[],
    travelFeeMode: 'PREPAID',
  },
];

function mapDeliveryMethodRow(r: any) {
  const deliveryCategory =
    r.deliveryCategory ||
    (r.type === 'STORE_PICKUP'
      ? 'STORE_PICKUP'
      : String(r.code || '').startsWith('TRV_')
        ? 'TRAVEL_POOL_DROPOFF'
        : 'SHIPPING_AGGREGATOR');
  return {
    id: r.id,
    name: r.name,
    code: r.code,
    type: r.type,
    verificationFlow: r.verificationFlow,
    description: r.description,
    isActive: r.isActive,
    estimatedTime: r.estimatedTime,
    baseCost: Number(r.baseCost) || 0,
    destinationArea: r.destinationArea || '',
    pricingMode: r.pricingMode || 'FLAT',
    zoneRates: Array.isArray(r.zoneRates) ? r.zoneRates : [],
    providerCode: r.providerCode || '',
    deliveryCategory,
    originPoolName: r.originPoolName || '',
    originPoolAddress: r.originPoolAddress || '',
    poolStops: Array.isArray(r.poolStops) ? r.poolStops : [],
    travelFeeMode: r.travelFeeMode || 'PREPAID',
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export const storeService = {
  // ==========================================
  // 1. METRICS & RINGKASAN ERP (Extracted Domain)
  // ==========================================
  ...storeMetricsService,
  stockMovement: stockMovementService,

  // ==========================================
  // 2. PESANAN (ORDERS & STORE APPROVAL)
  // ==========================================
  async getOrders(options?: { page?: number; limit?: number; status?: string; search?: string }) {
    const page = Math.max(1, Number(options?.page || 1));
    const limit = Math.min(200, Math.max(1, Number(options?.limit || 100)));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: any[] = [];

    if (options?.status && options.status !== 'ALL') {
      params.push(options.status);
      conditions.push(`o."orderStatus" = $${params.length}`);
    }

    if (options?.search && options.search.trim()) {
      params.push(`%${options.search.trim()}%`);
      const idx = params.length;
      conditions.push(`(o."orderNumber" ILIKE $${idx} OR COALESCE(o."recipientName", u."fullName", '') ILIKE $${idx})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const res = await pool.query(`
      SELECT 
        o.id,
        o."orderNumber",
        o."userId",
        COALESCE(o."recipientName", u."fullName", 'Pelanggan HNI') as "recipientName",
        COALESCE(o."recipientPhone", u."phoneNumber", '08123456789') as "recipientPhone",
        u."userType" as "userType",
        o."orderStatus",
        o."paymentStatus",
        o."paymentMethod",
        o."totalAmount",
        o.subtotal,
        o."shippingCost",
        o."discountAmount",
        o."totalTpPoints",
        o."shippingAddressText",
        o."shippingCourier",
        o."trackingNumber",
        o.biteship_order_id AS "biteshipOrderId",
        o.biteship_status AS "biteshipStatus",
        o.biteship_tracking_url AS "biteshipTrackingUrl",
        o.biteship_price AS "biteshipPrice",
        o.biteship_history AS "biteshipHistory",
        o.notes,
        o."rejectionReason",
        o."cancellationReason",
        o.refund_bank_name AS "refundBankName",
        o.refund_account_number AS "refundAccountNumber",
        o.refund_account_name AS "refundAccountName",
        o.refund_proof_url AS "refundProofUrl",
        o.cash_received AS "cashReceived",
        COALESCE(o.print_status, 'NOT_PRINTED') AS "printStatus",
        o.printed_at AS "printedAt",
        COALESCE(o.refund_confirmed_by_user, FALSE) AS "refundConfirmedByUser",
        o.refund_confirmed_at AS "refundConfirmedAt",
        o."createdAt",
        o."updatedAt",
        o."shippingType",
        o.acted_by_user_id,
        o.acted_by_name,
        o.acted_by_signature_code,
        COALESCE(
          json_agg(
            json_build_object(
              'id', oi.id,
              'productId', oi."productId",
              'productName', oi."productName",
              'sku', oi.sku,
              'quantity', oi.qty,
              'unitPrice', oi."unitPrice",
              'subtotal', oi."totalPrice",
              'points', oi."tpPoints"
            )
          ) FILTER (WHERE oi.id IS NOT NULL), '[]'
        ) as items
      FROM orders.orders o
      LEFT JOIN core_auth.users u ON u.id = o."userId"
      LEFT JOIN orders.order_items oi ON oi."orderId" = o.id
      ${whereClause}
      GROUP BY o.id, u."fullName", u."phoneNumber", u."userType"
      ORDER BY o."createdAt" DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `, [...params, limit, offset]);

    return res.rows.map((row) => {
      let cleanNotes: string | null = row.notes || null;
      if (cleanNotes && cleanNotes.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(cleanNotes);
          cleanNotes = typeof parsed?.userNotes === 'string' && parsed.userNotes.trim()
            ? parsed.userNotes.trim()
            : null;
        } catch {
          // keep original if not valid JSON
        }
      }

      return {
        id: row.id,
        slug: row.slug || String(row.orderNumber || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
        orderNumber: row.orderNumber,
        userId: row.userId,
        customerName: row.recipientName,
        customerPhone: row.recipientPhone,
        customerType: String(row.userType || 'KONSUMEN').toUpperCase(),
        shippingAddress: row.shippingAddressText || (row.shippingType === 'PICKUP' ? 'Pickup di Outlet BC HNI 3 Bukittinggi' : ''),
        fulfillmentType: (row.shippingType === 'PICKUP' ? 'PICKUP' : 'DELIVERY') as 'PICKUP' | 'DELIVERY',
        status: row.orderStatus,
        paymentStatus: row.paymentStatus,
        paymentMethod: row.paymentMethod,
        totalAmount: Number(row.totalAmount || 0),
        subtotal: Number(row.subtotal || 0),
        shippingFee: Number(row.shippingCost || 0),
        discount: Number(row.discountAmount || 0),
        totalPoints: Number(row.totalTpPoints || 0),
        courier: row.shippingCourier,
        trackingNumber: row.trackingNumber,
        biteshipOrderId: row.biteshipOrderId || null,
        biteshipStatus: row.biteshipStatus || null,
        biteshipTrackingUrl: row.biteshipTrackingUrl || null,
        biteshipPrice: row.biteshipPrice != null ? Number(row.biteshipPrice) : null,
        biteshipHistory: Array.isArray(row.biteshipHistory) ? row.biteshipHistory : [],
        notes: cleanNotes,
        rejectionReason: row.rejectionReason,
        cancellationReason: row.cancellationReason || null,
        refundBankName: row.refundBankName || null,
        refundAccountNumber: row.refundAccountNumber || null,
        refundAccountName: row.refundAccountName || null,
        refundProofUrl: row.refundProofUrl || null,
        refundConfirmedByUser: Boolean(row.refundConfirmedByUser),
        refundConfirmedAt: row.refundConfirmedAt || null,
        cashReceived: row.cashReceived != null ? Number(row.cashReceived) : null,
        printStatus: row.printStatus || 'NOT_PRINTED',
        printedAt: row.printedAt || null,
        actedByUserId: row.acted_by_user_id || null,
        actedByName: row.acted_by_name || null,
        actedBySignatureCode: row.acted_by_signature_code || null,
        esignVerifyToken: row.acted_by_signature_code
          ? signEsignVerifyToken({
              orderId: row.id,
              orderNumber: row.orderNumber,
              sigCode: row.acted_by_signature_code,
              signerName: row.acted_by_name || undefined,
            })
          : null,
        createdAt: row.createdAt,
        items: row.items,
      };
    });
  },

  async requireEmployeeSignature(actor?: { userId?: string; fullName?: string }, lang: SupportedLanguage = 'id') {
    const userId = actor?.userId ? String(actor.userId).trim() : null;
    let fullName = actor?.fullName ? String(actor.fullName).trim() : null;

    if (userId && !fullName) {
      const userRow = await db.orm.core_auth.User
        .where({ id: userId })
        .select('fullName')
        .first();
      if (userRow?.fullName) {
        fullName = String(userRow.fullName).trim();
      }
    }

    const activeSigs = await db.orm.store.Esignature
      .where({ status: 'ACTIVE' })
      .select('id', 'userId', 'staffId', 'signerName', 'signerRole', 'verificationCode', 'createdAt')
      .orderBy((s) => s.createdAt.desc())
      .all();

    const sig = activeSigs.find(
      (s) =>
        (userId && (s.userId === userId || s.staffId === userId)) ||
        (fullName && s.signerName.toLowerCase() === fullName.toLowerCase())
    );

    if (!sig) {
      throw new AppError(t('store.signature_required', {}, lang), 400);
    }

    return {
      userId: sig.userId || userId,
      signerName: sig.signerName,
      verificationCode: sig.verificationCode,
    };
  },

  async approveOrder(orderId: string, notes?: string, actor?: { userId?: string; fullName?: string }, lang: SupportedLanguage = 'id') {
    const sig = await this.requireEmployeeSignature(actor, lang);
    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);
    const userId = order.userId;
    const orderNumber = order.orderNumber;

    const nextPaymentStatus = order.paymentStatus || 'PAID';

    // Update status menjadi PROCESSING (Sedang Dikemas)
    await db.orm.orders.Order.where({ id: orderId }).update({
      orderStatus: 'PROCESSING',
      paymentStatus: nextPaymentStatus,
      notes: notes || order.notes || 'Disetujui oleh Toko BC HNI Bukittinggi',
      actedByUserId: sig.userId,
      actedByName: sig.signerName,
      actedBySignatureCode: sig.verificationCode,
    });

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber,
      paymentStatus: nextPaymentStatus,
      orderStatus: 'PROCESSING',
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: sig.userId,
      actorEmail: sig.signerName,
      actorRole: 'STAFF',
      action: 'APPROVE_ORDER',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Menyetujui pesanan ${orderNumber} menjadi PROCESSING`,
    });

    if (userId) {
      await notificationsService.createNotification({
        userId,
        title: 'Pesanan Sedang Dikemas',
        message: `Pesanan #${orderNumber} telah disetujui toko dan saat ini sedang dikemas di gudang BC 3 Bukittinggi.`,
        category: 'ORDER_STATUS',
        referenceId: orderId,
      });
    }

    return { success: true, message: 'Pesanan disetujui dan dialihkan ke status Sedang Dikemas' };
  },

  async shipOrder(orderId: string, payload: { courierName: string; trackingNumber: string; notes?: string }, actor?: { userId?: string; fullName?: string }, lang: SupportedLanguage = 'id') {
    const sig = await this.requireEmployeeSignature(actor, lang);
    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);
    const userId = order.userId;
    const orderNumber = order.orderNumber;
    const courier = payload.courierName || order.shippingCourier || 'Kurir Toko';
    const resiInfo = payload.trackingNumber ? ` Nomor Resi: ${payload.trackingNumber}.` : '';

    await db.orm.orders.Order.where({ id: orderId }).update({
      orderStatus: 'SHIPPED',
      shippingCourier: payload.courierName,
      trackingNumber: payload.trackingNumber,
      notes: payload.notes ?? order.notes ?? undefined,
      actedByUserId: sig.userId,
      actedByName: sig.signerName,
      actedBySignatureCode: sig.verificationCode,
    });

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber,
      paymentStatus: order.paymentStatus,
      orderStatus: 'SHIPPED',
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: sig.userId,
      actorEmail: sig.signerName,
      actorRole: 'STAFF',
      action: 'SHIP_ORDER',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Mengirim pesanan ${orderNumber} via ${courier} (Resi: ${payload.trackingNumber || '-'})`,
    });

    if (userId) {
      await notificationsService.createNotification({
        userId,
        title: 'Pesanan Dalam Pengiriman',
        message: `Pesanan #${orderNumber} sedang dalam perjalanan via ${courier}.${resiInfo} Paket sedang menuju ke alamat tujuan Anda.`,
        category: 'ORDER_STATUS',
        referenceId: orderId,
      });
    }

    return { success: true, message: 'Pesanan dikirimkan dengan resi ' + payload.trackingNumber };
  },

  async confirmDelivered(orderId: string) {
    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);
    const userId = order.userId;
    const orderNumber = order.orderNumber;

    await db.orm.orders.Order.where({ id: orderId }).update({
      orderStatus: 'DELIVERED',
    });

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber,
      paymentStatus: order.paymentStatus,
      orderStatus: 'DELIVERED',
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: userId || undefined,
      actorRole: 'STAFF',
      action: 'CONFIRM_DELIVERED',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Mengonfirmasi pesanan ${orderNumber} telah tiba/diterima pembeli`,
    });

    if (userId) {
      await notificationsService.createNotification({
        userId,
        title: 'Pesanan Telah Tiba / Diterima',
        message: `Pesanan #${orderNumber} telah terkonfirmasi diterima oleh penerima. Harap periksa barang Anda dan pastikan kemasan dalam kondisi baik.`,
        category: 'ORDER_STATUS',
        referenceId: orderId,
      });
    }

    return { success: true, message: 'Konfirmasi barang telah diterima oleh pembeli' };
  },

  async completeOrder(
    orderId: string,
    actor?: { userId?: string; fullName?: string },
    lang: SupportedLanguage = 'id',
    cashReceived?: number
  ) {
    const sig = await this.requireEmployeeSignature(actor, lang);
    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);
    const userId = order.userId;
    const orderNumber = order.orderNumber;

    const resolvedCash =
      cashReceived !== undefined && Number.isFinite(Number(cashReceived))
        ? Number(cashReceived)
        : undefined;

    await db.orm.orders.Order.where({ id: orderId }).update({
      orderStatus: 'COMPLETED',
      paymentStatus: order.paymentStatus === 'UNPAID' ? 'PAID' : order.paymentStatus,
      ...(resolvedCash !== undefined ? { cashReceived: resolvedCash } : {}),
      actedByUserId: sig.userId,
      actedByName: sig.signerName,
      actedBySignatureCode: sig.verificationCode,
    });

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber,
      paymentStatus: order.paymentStatus === 'UNPAID' ? 'PAID' : order.paymentStatus,
      orderStatus: 'COMPLETED',
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: sig.userId,
      actorEmail: sig.signerName,
      actorRole: 'STAFF',
      action: 'COMPLETE_ORDER',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Menyelesaikan pesanan ${orderNumber}${resolvedCash != null ? ` (Uang tunai diterima: Rp ${resolvedCash.toLocaleString('id-ID')})` : ''}`,
      metadata: resolvedCash != null ? { cashReceived: resolvedCash } : null,
    });

    if (userId) {
      await notificationsService.createNotification({
        userId,
        title: 'Pesanan Selesai',
        message: `Pesanan #${orderNumber} telah selesai. Poin TP dan riwayat transaksi Anda telah diperbarui. Terima kasih telah berbelanja di BC HNI 3 Bukittinggi!`,
        category: 'ORDER_STATUS',
        referenceId: orderId,
      });
    }

    return { success: true, message: 'Pesanan diselesaikan' };
  },

  async createPosOrder(
    payload: {
      customerId?: string;
      customerName: string;
      customerPhone?: string;
      customerType?: 'KONSUMEN' | 'AGEN' | 'STOCKIST';
      hniMemberId?: string;
      paymentMethod: string;
      cashReceived?: number;
      changeAmount?: number;
      discountAmount?: number;
      voucherCode?: string;
      notes?: string;
      items: Array<{
        productId: string;
        sku?: string;
        productName: string;
        quantity: number;
        price: number;
        points?: number;
      }>;
    },
    actor?: { userId?: string; fullName?: string }
  ) {
    if (!payload.items || payload.items.length === 0) {
      throw new AppError('Keranjang kasir tidak boleh kosong', 400);
    }

    const orderId = `ord_pos_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `POS-${datePart}-${randSuffix}`;

    // Resolusi aktor kasir/staf agar tidak jatuh ke nama customer di struk
    let actorSig: { userId: string | null; signerName: string | null; verificationCode: string | null } = {
      userId: actor?.userId ? String(actor.userId).trim() : null,
      signerName: actor?.fullName ? String(actor.fullName).trim() : null,
      verificationCode: null,
    };
    if (actor?.userId || actor?.fullName) {
      try {
        const sig = await this.requireEmployeeSignature(actor);
        actorSig = {
          userId: sig.userId || actorSig.userId,
          signerName: sig.signerName || actorSig.signerName,
          verificationCode: sig.verificationCode || null,
        };
      } catch {
        if (actorSig.userId && !actorSig.signerName) {
          const uRow = await db.orm.core_auth.User.where({ id: actorSig.userId }).select('fullName').first();
          if (uRow?.fullName) actorSig.signerName = String(uRow.fullName).trim();
        }
      }
    }

    // Resolusi poin TP & harga produk secara deterministik dari DB (tanpa percaya mentah payload klien)
    const productIds = Array.from(new Set(payload.items.map((it) => it.productId).filter(Boolean)));
    const dbProductMap = new Map<
      string,
      { tpPoints: number; allowAgentPrice: boolean; normalPrice: number; agentPrice: number; sku?: string; category?: string }
    >();
    if (productIds.length > 0) {
      const prodRes = await pool.query(
        `SELECT id, sku, category, "tpPoints", allow_agent_price, "normalPrice", "agentPrice"
         FROM products.products WHERE id = ANY($1::text[])`,
        [productIds]
      );
      for (const r of prodRes.rows || []) {
        const normalPrice = Number(r.normalPrice ?? 0);
        const agentPrice = Number(r.agentPrice ?? normalPrice);
        dbProductMap.set(String(r.id), {
          tpPoints: Number(r.tpPoints ?? 0),
          allowAgentPrice: r.allow_agent_price !== false,
          normalPrice,
          agentPrice,
          sku: r.sku ? String(r.sku) : undefined,
          category: r.category ? String(r.category) : undefined,
        });
      }
      const missingIds = productIds.filter((id) => !dbProductMap.has(String(id)));
      if (missingIds.length > 0) {
        const nonHniRes = await pool.query(
          `SELECT id, sku, category, price FROM store.non_hni_products WHERE id = ANY($1::text[])`,
          [missingIds]
        );
        for (const r of nonHniRes.rows || []) {
          const p = Number(r.price ?? 0);
          dbProductMap.set(String(r.id), {
            tpPoints: 0,
            allowAgentPrice: false,
            normalPrice: p,
            agentPrice: p,
            sku: r.sku ? String(r.sku) : undefined,
            category: r.category ? String(r.category) : undefined,
          });
        }
      }
    }

    const isEligibleForTp = payload.customerType !== 'KONSUMEN';
    const resolvedItems = payload.items.map((item) => {
      const qty = Math.max(1, Number(item.quantity || 1));
      const dbProd = item.productId ? dbProductMap.get(String(item.productId)) : undefined;
      const unitPrice = dbProd
        ? (isEligibleForTp && dbProd.allowAgentPrice ? dbProd.agentPrice : dbProd.normalPrice)
        : Number(item.price || 0);
      const unitTpPoints = dbProd
        ? isEligibleForTp && dbProd.allowAgentPrice
          ? dbProd.tpPoints
          : 0
        : isEligibleForTp
          ? Math.max(0, Number(item.points ?? 0))
          : 0;
      return {
        ...item,
        qty,
        unitPrice,
        unitTpPoints,
      };
    });

    const subtotal = resolvedItems.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
    let discountAmount = Math.max(0, Number(payload.discountAmount || 0));
    let appliedVoucherId: string | undefined;
    if (payload.voucherCode) {
      const voucherItems = resolvedItems.map((it) => {
        const dbProd = it.productId ? dbProductMap.get(String(it.productId)) : undefined;
        return {
          productId: it.productId,
          sku: dbProd?.sku,
          category: dbProd?.category,
          qty: it.qty,
          tpPoints: it.unitTpPoints,
        };
      });
      const vRes = await voucherService.validateVoucher(
        payload.voucherCode,
        subtotal,
        0,
        'id',
        payload.customerId,
        {
          paymentMethod: payload.paymentMethod,
          shippingType: 'PICKUP',
          channel: 'POS_CASHIER',
          items: voucherItems,
        }
      );
      discountAmount = vRes.discountAmount;
      appliedVoucherId = vRes.voucher?.id;
    }
    const totalAmount = Math.max(0, subtotal - discountAmount);
    const totalPoints = resolvedItems.reduce((sum, item) => sum + item.unitTpPoints * item.qty, 0);
    const isXenditChannel =
      payload.paymentMethod === 'QRIS' ||
      payload.paymentMethod.startsWith('VA_') ||
      payload.paymentMethod.startsWith('EWALLET_');
    const isKasbon =
      payload.paymentMethod === 'KASBON' || payload.paymentMethod === 'B2B_CREDIT';

    const paymentStatus = isKasbon
      ? 'TEMPO_ACTIVE'
      : isXenditChannel
        ? 'UNPAID'
        : 'PAID';
    const initialOrderStatus = isXenditChannel ? 'PROCESSING' : 'COMPLETED';

    let qrString: string | undefined;
    let vaNumber: string | undefined;
    let bankCode: string | undefined = payload.paymentMethod.startsWith('VA_')
      ? payload.paymentMethod.replace('VA_', '')
      : undefined;
    let invoiceUrl: string | undefined;
    let invoiceId: string | undefined;

    if (isXenditChannel) {
      if (payload.paymentMethod === 'QRIS') {
        try {
          const qrRes = await xenditService.createQRIS({
            externalId: `qr-${orderNumber}`,
            amount: totalAmount,
          });
          qrString = qrRes.qrString;
        } catch {
          // Fallback deterministic QRIS string
        }
        if (!qrString) {
          qrString = `00020101021226600016ID.CO.TIJARAH.WWW01189360000201112233440215${orderNumber}520454995303360540${totalAmount}5802ID5919BC HNI BUKITTINGGI6011BUKITTINGGI61052611162230119${orderNumber}6304ABCD`;
        }
      } else if (payload.paymentMethod.startsWith('VA_') && bankCode) {
        try {
          const vaRes = await xenditService.createFixedVA({
            externalId: `va-${orderNumber}`,
            bankCode,
            name: payload.customerName || 'Pelanggan Tijarah',
            amount: totalAmount,
          });
          vaNumber = vaRes.accountNumber;
        } catch {
          // Fallback deterministic VA number
        }
        if (!vaNumber) {
          const bankPrefixes: Record<string, string> = {
            BCA: '38165',
            BRI: '88812',
            MANDIRI: '89022',
            BNI: '98814',
            BSI: '70014',
            PERMATA: '85281',
            CIMB: '59190',
            MUAMALAT: '84001',
          };
          const prefix = bankPrefixes[bankCode] || '88800';
          const numPart = (orderNumber.replace(/\D/g, '') + Date.now().toString()).slice(-10);
          vaNumber = `${prefix}${numPart}`;
        }
      }

      try {
        const specificMethods =
          payload.paymentMethod === 'QRIS'
            ? ['QRIS']
            : payload.paymentMethod.startsWith('VA_')
              ? [payload.paymentMethod.replace('VA_', '')]
              : payload.paymentMethod.startsWith('EWALLET_')
                ? [payload.paymentMethod.replace('EWALLET_', '')]
                : undefined;

        const inv = await xenditService.createInvoice({
          externalId: orderNumber,
          amount: totalAmount,
          description: `Kasir POS Tijarah #${orderNumber}`,
          customerEmail: (payload as any).customerEmail || 'kasir@tijarah.co',
          customerName: payload.customerName || 'Pelanggan Toko',
          customerPhone: payload.customerPhone || undefined,
          items: payload.items.map((it) => ({
            name: it.productName,
            price: it.price,
            quantity: it.quantity,
          })),
          paymentMethods: specificMethods,
        });
        invoiceId = inv.invoiceId;
        invoiceUrl = inv.invoiceUrl;
      } catch {
        // Ignore invoice fallback error
      }
    }

    const noteParts = [
      'Transaksi Kasir Walk-In (POS)',
      payload.customerType ? `Tipe: ${payload.customerType}` : null,
      payload.hniMemberId ? `ID HNI: ${payload.hniMemberId}` : null,
      payload.voucherCode ? `Voucher: ${payload.voucherCode}` : null,
      vaNumber ? `VA ${bankCode}: ${vaNumber}` : null,
      payload.notes || null,
    ].filter(Boolean);
    const combinedNotes = noteParts.join(' | ');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      if (isKasbon) {
        if (!payload.customerId) {
          throw new AppError('Pelanggan wajib dipilih untuk transaksi Kasbon B2B.', 400);
        }
        const cpRes = await client.query(
          `SELECT id, status, "isLocked", COALESCE("currentBalance", 0) AS "currentBalance", COALESCE("usedBalance", 0) AS "usedBalance"
           FROM b2b_credit.b2b_credit_profiles
           WHERE "userId" = $1
           FOR UPDATE`,
          [payload.customerId]
        );
        const cp = cpRes.rows[0];
        if (!cp || (cp.status !== 'ACTIVE' && cp.status !== 'APPROVED') || cp.isLocked) {
          throw new AppError('Akun Kasbon B2B pelanggan belum disetujui atau sedang terkunci.', 400);
        }
        if (Number(cp.currentBalance) < totalAmount) {
          throw new AppError('Saldo plafon Kasbon B2B pelanggan tidak mencukupi.', 400);
        }
        const newCurrentBalance = Number(cp.currentBalance) - totalAmount;
        const newUsedBalance = Number(cp.usedBalance) + totalAmount;
        await client.query(
          `UPDATE b2b_credit.b2b_credit_profiles
           SET "currentBalance" = $1, "usedBalance" = $2, "updatedAt" = NOW()
           WHERE id = $3`,
          [newCurrentBalance, newUsedBalance, cp.id]
        );
        await client.query(
          `INSERT INTO b2b_credit.b2b_credit_ledger (
             id, "creditProfileId", type, amount, "runningBalance", "referenceNo", description, "createdAt"
           ) VALUES ($1, $2, 'DISBURSEMENT', $3, $4, $5, $6, NOW())`,
          [
            crypto.randomUUID(),
            cp.id,
            totalAmount,
            newUsedBalance,
            orderNumber,
            `Transaksi POS Kasbon (${orderNumber})`,
          ]
        );
      }

      await client.query(
        `INSERT INTO orders.orders (
          id, "orderNumber", "recipientName", "recipientPhone",
          "orderStatus", "paymentStatus", "paymentMethod",
          subtotal, "shippingCost", "discountAmount", "totalAmount", "totalTpPoints",
          "shippingAddressText", "shippingCourier", "shippingType", notes,
          acted_by_user_id, acted_by_name, acted_by_signature_code,
          "createdAt", "updatedAt"
        ) VALUES (
          $1, $2, $3, $4,
          $12, $5, $6,
          $7, 0, $8, $9, $10,
          'Transaksi Langsung di Meja Kasir BC 3', 'Walk-In Kasir POS', 'PICKUP', $11,
          $13, $14, $15,
          NOW(), NOW()
        )`,
        [
          orderId,
          orderNumber,
          payload.customerName || 'Pelanggan Toko',
          payload.customerPhone || '-',
          paymentStatus,
          payload.paymentMethod || 'CASH',
          subtotal,
          discountAmount,
          totalAmount,
          totalPoints,
          combinedNotes,
          initialOrderStatus,
          actorSig.userId,
          actorSig.signerName,
          actorSig.verificationCode,
        ]
      );

      for (const item of resolvedItems) {
        const itemId = `oit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        await client.query(
          `INSERT INTO orders.order_items (
            id, "orderId", "productId", "productName", sku, qty, "unitPrice", "totalPrice", "tpPoints"
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            itemId,
            orderId,
            item.productId || null,
            item.productName,
            item.sku || '',
            item.qty,
            item.unitPrice,
            item.qty * item.unitPrice,
            item.unitTpPoints,
          ]
        );

        if (item.productId) {
          const hniDeduct = await client.query(
            `UPDATE products.products
             SET stock = COALESCE(stock, 0) - $1,
                 physical_stock = GREATEST(0, COALESCE(physical_stock, stock, 0) - $1),
                 "updatedAt" = NOW()
             WHERE id = $2 AND COALESCE(stock, 0) >= $1
             RETURNING id`,
            [item.qty, item.productId]
          );
          if ((hniDeduct.rowCount ?? 0) === 0) {
            const nonHniDeduct = await client.query(
              `UPDATE store.non_hni_products
               SET stock = COALESCE(stock, 0) - $1,
                   updated_at = NOW()
               WHERE id = $2 AND COALESCE(stock, 0) >= $1
               RETURNING id`,
              [item.qty, item.productId]
            );
            if ((nonHniDeduct.rowCount ?? 0) === 0) {
              throw new AppError(`Stok produk "${item.productName || item.productId}" tidak mencukupi.`, 400);
            }
          }
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    if (appliedVoucherId) {
      await voucherService.markVoucherUsed(payload.customerId || 'GUEST_USER', appliedVoucherId).catch((e) => {
        console.error('[POS] Gagal update kuota voucher:', e);
      });
    }

    await logStoreActivity({
      actorId: actorSig.userId || undefined,
      actorEmail: actorSig.signerName || undefined,
      actorRole: 'KASIR',
      action: 'POS_CREATE_ORDER',
      module: 'POS',
      entityId: orderId,
      summary: `Transaksi POS Kasir ${orderNumber} (${payload.paymentMethod || 'CASH'}) total Rp ${totalAmount.toLocaleString('id-ID')}`,
      metadata: { orderNumber, totalAmount, paymentMethod: payload.paymentMethod },
    });

    return {
      id: orderId,
      orderNumber,
      customerName: payload.customerName || 'Pelanggan Toko',
      customerPhone: payload.customerPhone || '-',
      customerType: payload.customerType || 'KONSUMEN',
      totalAmount,
      totalPoints,
      status: initialOrderStatus,
      paymentMethod: payload.paymentMethod || 'CASH',
      paymentStatus,
      shippingMethod: 'Walk-In Kasir POS',
      fulfillmentType: 'PICKUP',
      notes: combinedNotes,
      qrString,
      vaNumber,
      bankCode,
      invoiceUrl,
      invoiceId,
      createdAt: new Date().toISOString(),
      actedByUserId: actorSig.userId,
      actedByName: actorSig.signerName,
      actedBySignatureCode: actorSig.verificationCode,
      items: resolvedItems.map((it, idx) => ({
        id: `oit_${idx}_${Date.now()}`,
        productId: it.productId,
        productName: it.productName,
        quantity: it.qty,
        price: it.unitPrice,
        points: it.unitTpPoints,
      })),
    };
  },

  async setReadyForPickup(orderId: string, actor?: { userId?: string; fullName?: string }, lang: SupportedLanguage = 'id') {
    const sig = await this.requireEmployeeSignature(actor, lang);
    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);
    const userId = order.userId;
    const orderNumber = order.orderNumber;

    await db.orm.orders.Order.where({ id: orderId }).update({
      orderStatus: 'READY_FOR_PICKUP',
      actedByUserId: sig.userId,
      actedByName: sig.signerName,
      actedBySignatureCode: sig.verificationCode,
    });

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber,
      paymentStatus: order.paymentStatus,
      orderStatus: 'READY_FOR_PICKUP',
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: sig.userId,
      actorEmail: sig.signerName,
      actorRole: 'STAFF',
      action: 'READY_FOR_PICKUP',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Menandai pesanan ${orderNumber} siap diambil di outlet`,
    });

    if (userId) {
      await notificationsService.createNotification({
        userId,
        title: 'Pesanan Siap Diambil di Outlet',
        message: `Pesanan #${orderNumber} telah selesai dikemas dan siap diambil di gerai BC HNI 3 Bukittinggi (Jl. Sudirman No. 45). Silakan tunjukkan nomor pesanan kepada petugas kasir.`,
        category: 'ORDER_STATUS',
        referenceId: orderId,
      });
    }

    return { success: true, message: 'Pesanan siap diambil oleh pembeli' };
  },

  async rejectOrder(orderId: string, reason: string, actor?: { userId?: string; fullName?: string }, lang: SupportedLanguage = 'id') {
    const sig = await this.requireEmployeeSignature(actor, lang);
    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);
    const userId = order.userId;
    const orderNumber = order.orderNumber;
    const payStatUpper = String(order.paymentStatus || '').toUpperCase();
    const wasPaid = payStatUpper === 'PAID' || payStatUpper === 'TEMPO_ACTIVE' || payStatUpper === 'ON_CREDIT';
    const pmUpper = String(order.paymentMethod || '').toUpperCase();
    const isCreditLimit = pmUpper === 'CREDIT_LIMIT' || pmUpper === 'KASBON' || pmUpper === 'B2B_CREDIT';
    const nextPaymentStatus = wasPaid ? (isCreditLimit ? 'REFUNDED' : 'REFUND_PENDING') : order.paymentStatus;

    await db.orm.orders.Order.where({ id: orderId }).update({
      orderStatus: 'REJECTED',
      rejectionReason: reason,
      paymentStatus: nextPaymentStatus,
      actedByUserId: sig.userId,
      actedByName: sig.signerName,
      actedBySignatureCode: sig.verificationCode,
    });

    // Pulihkan stok produk (HNI & Non-HNI + physical_stock) dan kuota voucher untuk pesanan yang ditolak
    await restoreOrderItemsStock(orderId);
    await restoreVoucherQuotaByCode((order as any).voucherCode);

    // Jika pembayaran pakai plafon kasbon, pulihkan saldo kasbon di b2b_credit_profiles
    if (isCreditLimit && userId && Number(order.totalAmount || 0) > 0) {
      const creditProfile = await db.orm.b2b_credit.CreditProfile.where({ userId }).first();
      if (creditProfile) {
        const amt = Number(order.totalAmount || 0);
        const newCurrentBalance = Number(creditProfile.currentBalance || 0) + amt;
        const newUsedBalance = Math.max(0, Number(creditProfile.usedBalance || 0) - amt);
        await db.orm.b2b_credit.CreditProfile.where({ id: creditProfile.id }).update({
          currentBalance: newCurrentBalance,
          usedBalance: newUsedBalance,
        });
        await db.orm.b2b_credit.CreditLedgerEntry.create({
          creditProfileId: creditProfile.id,
          type: 'ADJUSTMENT',
          amount: amt,
          runningBalance: newUsedBalance,
          referenceNo: orderNumber,
          description: `Penolakan Pesanan Toko (${orderNumber}): ${reason}`,
        });
      }
    }

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber,
      paymentStatus: nextPaymentStatus,
      orderStatus: 'REJECTED',
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: sig.userId,
      actorEmail: sig.signerName,
      actorRole: 'STAFF',
      action: 'REJECT_ORDER',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Menolak pesanan ${orderNumber}${wasPaid ? ' (Dana masuk antrean refund)' : ''}: ${reason || '-'}`,
    });

    if (userId) {
      await notificationsService.createNotification({
        userId,
        title: 'Pesanan Ditolak Toko',
        message: wasPaid && !isCreditLimit
          ? `Mohon maaf, pesanan #${orderNumber} ditolak: ${reason || 'Kendala stok/operasional'}. Pesanan sudah dibayar akan diproses pengembalian dananya (REFUND_PENDING).`
          : `Mohon maaf, pesanan #${orderNumber} tidak dapat diproses: ${reason || 'Kendala ketersediaan stok produk atau operasional toko'}. Saldo plafon kasbon (jika ada) telah dipulihkan.`,
        category: 'ORDER_STATUS',
        referenceId: orderId,
      });
    }

    return { success: true, message: wasPaid && !isCreditLimit ? 'Pesanan ditolak & masuk antrean refund dana' : 'Pesanan ditolak' };
  },

  async confirmOrderRefund(
    orderId: string,
    payload: { refundProofUrl?: string; adminNotes?: string },
    actor?: { userId?: string; fullName?: string },
    lang: SupportedLanguage = 'id'
  ) {
    const sig = await this.requireEmployeeSignature(actor, lang);
    const order = await db.orm.orders.Order.where({ id: orderId }).first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);
    const userId = order.userId;
    const orderNumber = order.orderNumber;
    const nextRefundProofUrl = payload.refundProofUrl?.trim() || order.refundProofUrl;

    await db.orm.orders.Order.where({ id: orderId }).update({
      paymentStatus: 'REFUNDED',
      ...(nextRefundProofUrl !== undefined ? { refundProofUrl: nextRefundProofUrl } : {}),
      actedByUserId: sig.userId,
      actedByName: sig.signerName,
      actedBySignatureCode: sig.verificationCode,
    });

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber,
      paymentStatus: 'REFUNDED',
      orderStatus: order.orderStatus,
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: sig.userId,
      actorEmail: sig.signerName,
      actorRole: 'STAFF',
      action: 'CONFIRM_REFUND',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Mengonfirmasi pengembalian dana pesanan ${orderNumber}${payload.adminNotes ? `: ${payload.adminNotes}` : ''}`,
    });

    if (userId) {
      await notificationsService.createNotification({
        userId,
        title: 'Pengembalian Dana Selesai',
        message: `Dana untuk pesanan #${orderNumber} telah dikembalikan oleh toko.${payload.adminNotes ? ` Catatan: ${payload.adminNotes}` : ''}`,
        category: 'ORDER_STATUS',
        referenceId: orderId,
      });
    }

    return { success: true, message: 'Pengembalian dana berhasil dikonfirmasi (REFUNDED).' };
  },

  async triggerPrintOrder(
    orderId: string,
    actor?: { userId?: string; fullName?: string }
  ) {
    const order = await db.orm.orders.Order
      .where({ id: orderId })
      .select('id', 'orderNumber')
      .first();
    if (!order) throw new AppError('Pesanan tidak ditemukan', 404);

    await db.orm.orders.Order.where({ id: orderId }).update({
      printStatus: 'PRINTED' as any,
      printedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: actor?.userId || null,
      actorEmail: actor?.fullName || 'STAFF',
      actorRole: 'STAFF',
      action: 'PRINT_ORDER',
      module: 'ORDERS',
      entityId: orderId,
      summary: `Mencetak resi pesanan ${order.orderNumber}`,
    });

    return { success: true, message: `Resi pesanan ${order.orderNumber} ditandai sudah diprint.`, printStatus: 'PRINTED' };
  },

  // ==========================================
  // 3. INVENTORI & STOK
  // ==========================================
  async getInventory() {

    const res = await pool.query(`
      SELECT 
        id,
        sku,
        name,
        category,
        unit,
        "normalPrice" as price,
        "agentPrice",
        stock,
        "tpPoints" as points,
        description,
        "imageUrl",
        "isActive",
        is_separable,
        default_breakdown_qty,
        is_fraction,
        parent_product_id,
        allow_agent_price,
        reward_points,
        COALESCE(physical_stock, stock, 0) as physical_stock,
        COALESCE(point_stock, stock, 0) as point_stock,
        "createdAt",
        "updatedAt"
      FROM products.products
      WHERE COALESCE("isActive", true) = true
      ORDER BY "createdAt" DESC
    `);

    return res.rows.map((row) => {
      const currentStock = Number(row.stock) || 0;
      const ptStock = row.point_stock !== null && row.point_stock !== undefined ? Number(row.point_stock) : currentStock;
      return {
        id: row.id,
        sku: row.sku || `SKU-${row.id.slice(0, 6)}`,
        name: row.name,
        category: row.category || 'Herbal',
        unit: row.unit || (row.is_fraction ? 'Sachet' : 'Botol'),
        stock: Number(row.stock) || 0,
        safetyStock: 10,
        allocatedStock: 2,
        price: Number(row.price),
        agentPrice: Number(row.agentPrice) || Number(row.price) * 0.85,
        points: Number(row.points ?? 0),
        status: Number(row.stock) <= 0 ? 'OUT_OF_STOCK' : Number(row.stock) <= 10 ? 'LOW_STOCK' : 'AVAILABLE',
        description: row.description,
        imageUrl: row.imageUrl || null,
        isPublished: row.isActive,
        isSeparable: Boolean(row.is_separable),
        defaultBreakdownQty: row.default_breakdown_qty ? Number(row.default_breakdown_qty) : null,
        isFraction: Boolean(row.is_fraction),
        parentProductId: row.parent_product_id || null,
        allowAgentPrice: row.allow_agent_price !== false,
        rewardPoints: Number(row.reward_points) || 0,
        physicalStock: Number(row.physical_stock ?? currentStock),
        pointStock: ptStock,
        mismatchDiff: ptStock - currentStock,
        hasMismatch: ptStock !== currentStock,
      };
    });
  },

  async createInventory(payload: any) {
    const id = `PRD-${Date.now().toString().slice(-6)}`;
    const isSeparable = Boolean(payload.isSeparable);
    const defaultBreakdownQty = payload.defaultBreakdownQty ? Number(payload.defaultBreakdownQty) : 20;
    const autoBreakdownOneStock = Boolean(payload.autoBreakdownOneStock);
    const rawStock = Number(payload.stock || 0);
    if (rawStock < 0 || Number(payload.price || 0) < 0 || Number(payload.agentPrice || 0) < 0) {
      throw new AppError('Stok dan harga produk tidak boleh bernilai negatif (minus).', 400);
    }

    // Validasi pencegahan stok induk minus jika trigger ecerkan 1 stok aktif
    if (isSeparable && autoBreakdownOneStock && rawStock < 1) {
      throw new AppError('Stok produk induk minimal 1 kemasan agar dapat langsung diecerkan (tidak boleh 0 atau minus).', 400);
    }

    const initialStock = isSeparable && autoBreakdownOneStock ? Math.max(0, rawStock - 1) : rawStock;
    const physicalStock = payload.physicalStock !== undefined
      ? (isSeparable && autoBreakdownOneStock ? Math.max(0, Number(payload.physicalStock) - 1) : Number(payload.physicalStock))
      : initialStock;
    const pointStock = payload.pointStock !== undefined ? Number(payload.pointStock) : rawStock;

    const res = await pool.query(
      `INSERT INTO products.products 
       (id, sku, name, category, unit, "normalPrice", "agentPrice", stock, "tpPoints", description, "imageUrl", "isActive",
        is_separable, default_breakdown_qty, is_fraction, parent_product_id, allow_agent_price, reward_points, physical_stock, point_stock,
        "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, $12, $13, $14, $15, $16, $17, $18, $19, NOW(), NOW())
       RETURNING *`,
      [
        id,
        payload.sku,
        payload.name,
        payload.category || 'Perawatan & Herba',
        payload.unit || 'Pcs',
        payload.price,
        payload.allowAgentPrice === false ? payload.price : (payload.agentPrice || payload.price * 0.85),
        initialStock,
        Number(payload.points ?? 0),
        payload.description || '',
        payload.imageUrl || null,
        isSeparable,
        isSeparable ? defaultBreakdownQty : null,
        Boolean(payload.isFraction),
        payload.parentProductId || null,
        payload.allowAgentPrice !== false,
        Number(payload.rewardPoints || 0),
        physicalStock,
        pointStock,
      ]
    );

    await logStoreActivity({
      action: 'CREATE_INVENTORY',
      module: 'INVENTORY',
      entityId: id,
      summary: `Menambahkan produk baru: ${payload.name} (${payload.sku})`,
    });

    const parentProduct = res.rows[0];

    // Jika trigger auto breakdown aktif, langsung buat produk pecahan
    if (isSeparable && autoBreakdownOneStock) {
      const fractionId = `PRD-F-${Date.now().toString().slice(-6)}`;
      const fractionSku = `${parentProduct.sku || 'SKU'}-ECH-${Math.floor(Math.random() * 899 + 100)}`;
      const sachetPrice = Math.round(Number(payload.price || 0) / defaultBreakdownQty);
      const fractionName = `${parentProduct.name} - Eceran/Sachet`;

      await pool.query(
        `INSERT INTO products.products 
         (id, sku, name, category, "normalPrice", "agentPrice", stock, "tpPoints", description, "isActive",
          is_separable, default_breakdown_qty, is_fraction, parent_product_id, allow_agent_price, reward_points, physical_stock, point_stock,
          "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $5, $6, 0, $7, true, false, NULL, true, $8, false, 0, $6, 0, NOW(), NOW())`,
        [
          fractionId,
          fractionSku,
          fractionName,
          parentProduct.category || 'Herbal',
          sachetPrice,
          defaultBreakdownQty,
          `Pecahan eceran resmi dari ${parentProduct.name}. Dijual per sachet tanpa poin agen.`,
          parentProduct.id,
        ]
      );
    }

    return parentProduct;
  },

  async updateInventory(id: string, payload: any) {
    if (
      (payload.stock !== undefined && Number(payload.stock) < 0) ||
      (payload.price !== undefined && Number(payload.price) < 0) ||
      (payload.agentPrice !== undefined && Number(payload.agentPrice) < 0)
    ) {
      throw new AppError('Stok dan harga produk tidak boleh bernilai negatif (minus).', 400);
    }
    const isSeparable = payload.isSeparable !== undefined ? Boolean(payload.isSeparable) : null;
    const defaultBreakdownQty = payload.defaultBreakdownQty !== undefined ? (payload.defaultBreakdownQty ? Number(payload.defaultBreakdownQty) : null) : null;

    const res = await pool.query(
      `UPDATE products.products
       SET name = COALESCE($1, name),
           sku = COALESCE($2, sku),
           category = COALESCE($3, category),
           unit = COALESCE($17, unit),
           "normalPrice" = COALESCE($4, "normalPrice"),
           "agentPrice" = COALESCE($5, "agentPrice"),
           stock = COALESCE($6, stock),
           "tpPoints" = COALESCE($7, "tpPoints"),
           description = COALESCE($8, description),
           is_separable = CASE WHEN $9::boolean IS NOT NULL THEN $9::boolean ELSE is_separable END,
           default_breakdown_qty = CASE WHEN $10::integer IS NOT NULL THEN $10::integer ELSE default_breakdown_qty END,
           allow_agent_price = CASE WHEN $11::boolean IS NOT NULL THEN $11::boolean ELSE allow_agent_price END,
           reward_points = COALESCE($12, reward_points),
           physical_stock = COALESCE($13, $6, physical_stock),
           point_stock = COALESCE($14, point_stock),
           "imageUrl" = COALESCE($15, "imageUrl"),
           "updatedAt" = NOW()
       WHERE id = $16
       RETURNING *`,
      [
        payload.name,
        payload.sku || payload.hni_code || null,
        payload.category,
        payload.price,
        payload.allowAgentPrice === false ? payload.price : payload.agentPrice,
        payload.stock,
        payload.points,
        payload.description,
        isSeparable,
        defaultBreakdownQty,
        payload.allowAgentPrice !== undefined ? Boolean(payload.allowAgentPrice) : null,
        payload.rewardPoints !== undefined ? Number(payload.rewardPoints) : null,
        payload.physicalStock !== undefined ? Number(payload.physicalStock) : null,
        payload.pointStock !== undefined ? Number(payload.pointStock) : null,
        payload.imageUrl !== undefined ? payload.imageUrl : null,
        id,
        payload.unit || null,
      ]
    );
    await logStoreActivity({
      action: 'UPDATE_INVENTORY',
      module: 'INVENTORY',
      entityId: id,
      summary: `Memperbarui data produk ${payload.name || id}`,
    });
    return res.rows[0];
  },

  /**
   * Pecah produk induk menjadi produk eceran / sachet
   */
  async breakdownProduct(payload: {
    parentProductId: string;
    pouchQtyToBreak?: number;
    breakdownType: 'SINGLE' | 'MIX';
    singleConfig?: {
      name?: string;
      sachetRatio: number;
      sachetPrice?: number;
    };
    mixItems?: Array<{
      name: string;
      qty: number;
      price: number;
    }>;
  }) {
    // 1. Ambil data produk induk
    const parentRes = await pool.query(
      `SELECT * FROM products.products WHERE id = $1`,
      [payload.parentProductId]
    );
    if (parentRes.rows.length === 0) {
      throw new AppError('Produk induk tidak ditemukan', 404);
    }
    const parent = parentRes.rows[0];
    const pouchesToBreak = Number(payload.pouchQtyToBreak || 1);

    if (Number(parent.stock) < pouchesToBreak) {
      throw new AppError(`Stok produk induk tidak mencukupi (Tersedia: ${parent.stock}, diminta pecah: ${pouchesToBreak})`, 400);
    }

    const createdItems: any[] = [];

    if (payload.breakdownType === 'SINGLE') {
      const ratio = Number(payload.singleConfig?.sachetRatio || parent.default_breakdown_qty || 20);
      if (ratio <= 1) {
        throw new AppError('Rasio sachet per pouch harus lebih besar dari 1', 400);
      }

      const defaultName = payload.singleConfig?.name || `${parent.name} - Eceran/Sachet`;
      const normalPriceParent = Number(parent.normalPrice || 0);
      const defaultSachetPrice = payload.singleConfig?.sachetPrice || Math.round(normalPriceParent / ratio);
      const sachetStockToAdd = pouchesToBreak * ratio;

      // Cek apakah produk pecahan single untuk induk ini sudah ada
      const existingFraction = await pool.query(
        `SELECT id, stock, physical_stock, point_stock FROM products.products WHERE parent_product_id = $1 AND is_fraction = true LIMIT 1`,
        [parent.id]
      );

      if (existingFraction.rows.length > 0) {
        const frac = existingFraction.rows[0];
        const updated = await pool.query(
          `UPDATE products.products 
           SET stock = stock + $1,
               physical_stock = COALESCE(physical_stock, 0) + $1,
               "normalPrice" = COALESCE($2, "normalPrice"),
               "agentPrice" = COALESCE($2, "agentPrice"),
               "updatedAt" = NOW()
           WHERE id = $3
           RETURNING *`,
          [sachetStockToAdd, defaultSachetPrice, frac.id]
        );
        createdItems.push(updated.rows[0]);
      } else {
        const fractionId = `PRD-F-${Date.now().toString().slice(-6)}`;
        const fractionSku = `${parent.sku || 'SKU'}-ECH-${Math.floor(Math.random() * 899 + 100)}`;
        const inserted = await pool.query(
          `INSERT INTO products.products 
           (id, sku, name, category, "normalPrice", "agentPrice", stock, "tpPoints", description, "isActive",
            is_separable, default_breakdown_qty, is_fraction, parent_product_id, allow_agent_price, reward_points, physical_stock, point_stock,
            "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $5, $6, 0, $7, true, false, NULL, true, $8, false, 0, $6, 0, NOW(), NOW())
           RETURNING *`,
          [
            fractionId,
            fractionSku,
            defaultName,
            parent.category || 'Herbal',
            defaultSachetPrice,
            sachetStockToAdd,
            `Pecahan eceran resmi dari ${parent.name}. Dijual per sachet tanpa poin agen.`,
            parent.id,
          ]
        );
        createdItems.push(inserted.rows[0]);
      }
    } else {
      // Kasus MULTI-ITEM MIX (Contoh: Hibis Mix)
      const mixItems = payload.mixItems || [];
      if (mixItems.length === 0) {
        throw new AppError('Daftar varian hasil pecahan mix tidak boleh kosong', 400);
      }

      const totalMixQty = mixItems.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
      const expectedCapacity = (Number(parent.default_breakdown_qty) || 20) * pouchesToBreak;

      if (totalMixQty !== expectedCapacity) {
        throw new AppError(
          `Total kuantitas eceran tidak cocok dengan kapasitas produk induk. Silakan periksa kembali rincian pecahan. (Total: ${totalMixQty}, Kapasitas Induk: ${expectedCapacity})`,
          400
        );
      }

      for (const item of mixItems) {
        const fractionId = `PRD-MIX-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 89 + 10)}`;
        const fractionSku = `${parent.sku || 'SKU'}-MIX-${Math.floor(Math.random() * 899 + 100)}`;
        const inserted = await pool.query(
          `INSERT INTO products.products 
           (id, sku, name, category, "normalPrice", "agentPrice", stock, "tpPoints", description, "isActive",
            is_separable, default_breakdown_qty, is_fraction, parent_product_id, allow_agent_price, reward_points, physical_stock, point_stock,
            "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $5, $6, 0, $7, true, false, NULL, true, $8, false, 0, $6, 0, NOW(), NOW())
           RETURNING *`,
          [
            fractionId,
            fractionSku,
            item.name,
            parent.category || 'Herbal',
            Number(item.price) || 5000,
            Number(item.qty),
            `Varian eceran hasil pecahan campur dari ${parent.name}.`,
            parent.id,
          ]
        );
        createdItems.push(inserted.rows[0]);
      }
    }

    // Kurangi stok fisik & master produk induk
    await pool.query(
      `UPDATE products.products 
       SET stock = GREATEST(0, stock - $1),
           physical_stock = GREATEST(0, COALESCE(physical_stock, stock) - $1),
           "updatedAt" = NOW()
       WHERE id = $2`,
      [pouchesToBreak, parent.id]
    );

    return {
      success: true,
      message: `Berhasil memecah ${pouchesToBreak} pouch ${parent.name} menjadi produk eceran`,
      createdItems,
    };
  },

  /**
   * Rekonsiliasi Poin vs Stok Fisik per Produk
   */
  async reconcileProductPoints(payload: {
    productId: string;
    action: 'SYNC_TO_PHYSICAL' | 'ADJUST_MANUAL';
    targetPoints?: number;
    reason?: string;
    notes?: string;
  }) {
    const pRes = await pool.query(
      `SELECT id, name, sku, stock, physical_stock, point_stock FROM products.products WHERE id = $1`,
      [payload.productId]
    );
    if (pRes.rows.length === 0) {
      throw new AppError('Produk tidak ditemukan', 404);
    }
    const product = pRes.rows[0];
    const physicalStock = Number(product.stock ?? 0);
    const pointStockBefore = Number(product.point_stock ?? product.stock ?? 0);

    const targetPoints = payload.action === 'SYNC_TO_PHYSICAL'
      ? physicalStock
      : Number(payload.targetPoints ?? physicalStock);

    // Update point_stock produk
    await pool.query(
      `UPDATE products.products 
       SET point_stock = $1,
           "updatedAt" = NOW()
       WHERE id = $2`,
      [targetPoints, product.id]
    );

    // Catat ke log rekonsiliasi
    const recId = `REC-${Date.now().toString().slice(-8)}`;
    await pool.query(
      `INSERT INTO store.stock_point_reconciliations
       (id, product_id, physical_stock_before, point_stock_before, adjusted_point, reason, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
      [
        recId,
        product.id,
        physicalStock,
        pointStockBefore,
        targetPoints,
        payload.reason || 'MANUAL_ADJUSTMENT',
        payload.notes || `Penyesuaian saldo poin dari ${pointStockBefore} menjadi ${targetPoints} (Stok fisik: ${physicalStock})`,
      ]
    );

    return {
      success: true,
      message: `Saldo poin untuk ${product.name} berhasil disesuaikan menjadi ${targetPoints} unit`,
      productId: product.id,
      physicalStock,
      pointStock: targetPoints,
    };
  },

  async deleteInventory(id: string) {
    const existing = await db.orm.products.Product.where({ id }).first();
    if (!existing) {
      return { id, deleted: true, alreadyRemoved: true };
    }
    const productName = existing.name;

    try {
      await db.orm.products.Product.where({ id }).delete();
    } catch {
      // Soft-delete if product is referenced by historical order_items
      await db.orm.products.Product.where({ id }).update({
        isActive: false,
        stock: 0,
      });
    }

    await logStoreActivity({
      action: 'DELETE_INVENTORY',
      module: 'INVENTORY',
      entityId: id,
      summary: `Menghapus produk ${productName} (${id})`,
    });
    return { id, deleted: true };
  },

  // ==========================================
  // 4. PERANGKAT POS & PRINTER
  // ==========================================
  async getDevices() {
    const rows = await db.orm.store.Device
      .orderBy((d) => d.createdAt.asc())
      .all();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      model: r.model,
      paperWidth: r.paperWidth,
      connectionType: r.connectionType,
      ipAddress: r.ipAddress,
      port: r.port,
      location: r.location || (r.isDefault ? 'Kasir Utama' : 'Meja Kasir'),
      status: r.status,
      isDefault: r.isDefault,
      lastPing: r.lastPing,
    }));
  },

  async createDevice(payload: any) {
    const id = `DEV-${Date.now().toString().slice(-4)}`;
    return db.orm.store.Device.create({
      id,
      name: payload.name,
      type: payload.type ?? null,
      model: payload.model || null,
      paperWidth: payload.paperWidth || '80mm',
      connectionType: payload.connectionType || (payload.ipAddress ? 'LAN' : 'USB'),
      ipAddress: payload.ipAddress || null,
      port: payload.port || 9100,
      location: payload.location || 'Meja Kasir',
      status: payload.status || 'OFFLINE',
      isDefault: payload.isDefault || false,
    });
  },

  async updateDevice(id: string, payload: any) {
    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (payload.name !== undefined && payload.name !== null) updateData.name = payload.name;
    if (payload.type !== undefined && payload.type !== null) updateData.type = payload.type;
    if (payload.model !== undefined && payload.model !== null) updateData.model = payload.model;
    if (payload.paperWidth !== undefined && payload.paperWidth !== null) updateData.paperWidth = payload.paperWidth;
    if (payload.connectionType !== undefined && payload.connectionType !== null) updateData.connectionType = payload.connectionType;
    if (payload.ipAddress !== undefined && payload.ipAddress !== null) updateData.ipAddress = payload.ipAddress;
    if (payload.port !== undefined && payload.port !== null) updateData.port = payload.port;
    if (payload.location !== undefined && payload.location !== null) updateData.location = payload.location;
    if (payload.status !== undefined && payload.status !== null) updateData.status = payload.status;
    if (payload.isDefault !== undefined && payload.isDefault !== null) updateData.isDefault = payload.isDefault;

    const updated = await db.orm.store.Device.where({ id }).update(updateData);
    if (!updated) throw new AppError('Perangkat tidak ditemukan', 404);
    return updated;
  },

  async deleteDevice(id: string) {
    const deletedCount = await db.orm.store.Device.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },

  // ==========================================
  // 4b. METODE PENGIRIMAN (DELIVERY METHODS)
  // ==========================================
  async getDeliveryMethods() {
    try {
      const countRes = await db.orm.store.DeliveryMethod.aggregate((a) => ({ cnt: a.count() }));
      if (Number(countRes.cnt ?? 0) === 0) {
        await db.orm.store.DeliveryMethod.createAll(DEFAULT_DELIVERY_METHODS);
      }
    } catch {
      // Ignore concurrent seed failure
    }

    const rows = await db.orm.store.DeliveryMethod
      .orderBy((m) => m.createdAt.asc())
      .all();
    return rows.map(mapDeliveryMethodRow);
  },

  async getDeliveryMethodById(id: string) {
    const r = await db.orm.store.DeliveryMethod.where({ id }).first();
    if (!r) throw new AppError('Metode pengiriman tidak ditemukan', 404);
    return mapDeliveryMethodRow(r);
  },

  async createDeliveryMethod(payload: any) {
    const id = `DM-${Date.now().toString().slice(-6)}`;
    const zoneRates = Array.isArray(payload.zoneRates) ? payload.zoneRates : [];
    const poolStops = Array.isArray(payload.poolStops) ? payload.poolStops : [];
    const deliveryCategory =
      payload.deliveryCategory ||
      (payload.type === 'STORE_PICKUP' ? 'STORE_PICKUP' : 'SHIPPING_AGGREGATOR');

    return db.orm.store.DeliveryMethod.create({
      id,
      name: payload.name,
      code: payload.code,
      type: payload.type || 'TRAVEL_EXPEDITION',
      verificationFlow: payload.verificationFlow || 'USER_VERIFY_DIRECT',
      description: payload.description || '',
      isActive: payload.isActive !== undefined ? payload.isActive : true,
      estimatedTime: payload.estimatedTime || '',
      baseCost: payload.baseCost || 0,
      destinationArea: payload.destinationArea || '',
      pricingMode: payload.pricingMode || 'FLAT',
      zoneRates,
      providerCode: payload.providerCode || null,
      deliveryCategory,
      originPoolName: payload.originPoolName || null,
      originPoolAddress: payload.originPoolAddress || null,
      poolStops,
      travelFeeMode: payload.travelFeeMode || 'PREPAID',
    });
  },

  async updateDeliveryMethod(id: string, payload: any) {
    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (payload.name !== undefined && payload.name !== null) updateData.name = payload.name;
    if (payload.code !== undefined && payload.code !== null) updateData.code = payload.code;
    if (payload.type !== undefined && payload.type !== null) updateData.type = payload.type;
    if (payload.verificationFlow !== undefined && payload.verificationFlow !== null) updateData.verificationFlow = payload.verificationFlow;
    if (payload.description !== undefined && payload.description !== null) updateData.description = payload.description;
    if (payload.isActive !== undefined && payload.isActive !== null) updateData.isActive = payload.isActive;
    if (payload.estimatedTime !== undefined && payload.estimatedTime !== null) updateData.estimatedTime = payload.estimatedTime;
    if (payload.baseCost !== undefined && payload.baseCost !== null) updateData.baseCost = payload.baseCost;
    if (payload.destinationArea !== undefined && payload.destinationArea !== null) updateData.destinationArea = payload.destinationArea;
    if (payload.pricingMode) updateData.pricingMode = payload.pricingMode;
    if (payload.zoneRates !== undefined) {
      updateData.zoneRates = Array.isArray(payload.zoneRates) ? payload.zoneRates : [];
    }
    if (payload.providerCode) updateData.providerCode = payload.providerCode;
    if (payload.deliveryCategory) updateData.deliveryCategory = payload.deliveryCategory;
    if (payload.originPoolName !== undefined && payload.originPoolName !== null) updateData.originPoolName = payload.originPoolName;
    if (payload.originPoolAddress !== undefined && payload.originPoolAddress !== null) updateData.originPoolAddress = payload.originPoolAddress;
    if (payload.poolStops !== undefined) {
      updateData.poolStops = Array.isArray(payload.poolStops) ? payload.poolStops : [];
    }
    if (payload.travelFeeMode) updateData.travelFeeMode = payload.travelFeeMode;

    const updated = await db.orm.store.DeliveryMethod.where({ id }).update(updateData);
    if (!updated) throw new AppError('Metode pengiriman tidak ditemukan', 404);
    return updated;
  },

  async deleteDeliveryMethod(id: string) {
    const deletedCount = await db.orm.store.DeliveryMethod.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },

  async resetDeliveryMethods() {
    try {
      await db.orm.store.DeliveryMethod.where(all()).deleteAll();
      await db.orm.store.DeliveryMethod.createAll(DEFAULT_DELIVERY_METHODS);
    } catch {
      // Ignore if DB unavailable in mock mode
    }

    const rows = await db.orm.store.DeliveryMethod
      .orderBy((m) => m.createdAt.asc())
      .all();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      type: r.type,
      verificationFlow: r.verificationFlow,
      description: r.description,
      isActive: r.isActive,
      estimatedTime: r.estimatedTime,
      baseCost: Number(r.baseCost) || 0,
      destinationArea: r.destinationArea,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  },

  // ==========================================
  // 5. STAF & AGEN
  // ==========================================
  async getAgents(query: {
    role?: string;
    position?: string;
    status?: string;
    search?: string;
    includePartners?: string;
  } = {}) {
    const rows = await db.orm.store.Agent
      .orderBy((a) => a.createdAt.asc())
      .all();

    const internalRoles = new Set(['OWNER', 'MANAGER', 'ADMIN', 'KASIR', 'GUDANG']);
    const searchLower = query.search?.trim().toLowerCase() || '';
    const roleFilter = query.role && query.role !== 'ALL' ? query.role.trim().toUpperCase() : '';
    const posFilter = query.position && query.position !== 'ALL' ? query.position.trim().toUpperCase() : '';
    const statusFilter = query.status && query.status !== 'ALL' ? query.status.trim().toUpperCase() : '';

    return rows
      .filter((r) => {
        const source = r.sourceChannel || 'TIJARAH';
        const role = String(r.role || '').toUpperCase();
        const rank = String(r.rank || '').toUpperCase();
        const status = String(r.status || '').toUpperCase();

        if (query.includePartners !== 'true') {
          if (source === 'HSIS_SYNC' || !internalRoles.has(role)) return false;
        }
        if (roleFilter && role !== roleFilter) return false;
        if (posFilter && rank !== posFilter) return false;
        if (statusFilter && status !== statusFilter) return false;
        if (searchLower) {
          const haystacks = [r.name, r.hniId, r.phone, r.email]
            .filter(Boolean)
            .map((v) => String(v).toLowerCase());
          if (!haystacks.some((h) => h.includes(searchLower))) return false;
        }
        return true;
      })
      .map((r) => ({
        id: r.id,
        name: r.name,
        hniId: r.hniId,
        phone: r.phone,
        email: r.email,
        rank: r.rank,
        tier: r.tier,
        status: r.status,
        role: r.role,
        lastLogin: r.lastLogin || '2026-10-27T10:00:00Z',
      }));
  },

  async createAgent(payload: any) {
    const id = `AGT-${Date.now().toString().slice(-4)}`;
    return db.orm.store.Agent.create({
      id,
      name: payload.name,
      hniId: payload.hniId ?? null,
      phone: payload.phone ?? null,
      email: payload.email || null,
      rank: payload.rank || 'AB',
      tier: payload.tier || 'BC_3',
      status: 'ACTIVE',
      role: payload.role || 'KASIR',
    });
  },

  async updateAgent(id: string, payload: any) {
    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (payload.name !== undefined && payload.name !== null) updateData.name = payload.name;
    if (payload.phone !== undefined && payload.phone !== null) updateData.phone = payload.phone;
    if (payload.email !== undefined && payload.email !== null) updateData.email = payload.email;
    if (payload.rank !== undefined && payload.rank !== null) updateData.rank = payload.rank;
    if (payload.tier !== undefined && payload.tier !== null) updateData.tier = payload.tier;
    if (payload.role !== undefined && payload.role !== null) updateData.role = payload.role;
    if (payload.status !== undefined && payload.status !== null) updateData.status = payload.status;

    return db.orm.store.Agent.where({ id }).update(updateData);
  },

  async deleteAgent(id: string) {
    const deletedCount = await db.orm.store.Agent.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },

  async setAgentPassword(id: string, newPassword: string) {
    await db.orm.store.Agent.where({ id }).update({
      passwordHash: newPassword,
      updatedAt: new Date().toISOString(),
    });
    return { success: true, message: 'Kata sandi agen berhasil diperbarui' };
  },

  /**
   * Poin 1: Sinkronisasi Identitas Diri Sendiri (Owner/Kasir) ke Jaringan Agen Toko
   */
  async syncSelfAgent(userId?: string) {
    let userRow = userId
      ? await db.orm.core_auth.User
          .where({ id: userId })
          .include('hniProfile')
          .first()
      : null;

    if (!userRow) {
      userRow = await db.orm.core_auth.User
        .include('hniProfile')
        .orderBy((u) => u.createdAt.asc())
        .first();
    }

    if (!userRow) {
      throw new AppError('Pengguna toko tidak ditemukan untuk disinkronkan', 404);
    }

    const hniId = userRow.hniProfile?.hniMemberId || '01093705';
    const name = userRow.hniProfile?.hniMemberName || userRow.fullName || 'Pengelola Gerai BC3';
    const phone = userRow.phoneNumber || '081267890001';
    const email = userRow.email || 'bc3bukittinggi@hni.id';
    const rank = userRow.hniProfile?.rank || 'ED';
    const tier = 'BC_3';
    const role = 'OWNER';

    const existingAgent = await db.orm.store.Agent
      .where((a) => or(a.hniId.eq(hniId), a.email.eq(email), a.phone.eq(phone)))
      .first();

    let resultAgent;
    if (existingAgent) {
      resultAgent = await db.orm.store.Agent.where({ id: existingAgent.id }).update({
        name,
        rank,
        role,
        status: 'ACTIVE',
        updatedAt: new Date().toISOString(),
      });
    } else {
      const agtId = `AGT-ROOT-${Date.now().toString().slice(-4)}`;
      resultAgent = await db.orm.store.Agent.create({
        id: agtId,
        name,
        hniId,
        phone,
        email,
        rank,
        tier,
        status: 'ACTIVE',
        role,
      });
    }

    return {
      success: true,
      message: 'Profil Anda berhasil disinkronkan ke dalam Jaringan Agen sebagai Root Node',
      data: {
        id: resultAgent!.id,
        name: resultAgent!.name,
        hniId: resultAgent!.hniId,
        phone: resultAgent!.phone,
        email: resultAgent!.email,
        rank: resultAgent!.rank,
        tier: resultAgent!.tier,
        role: resultAgent!.role,
        status: resultAgent!.status,
      },
    };
  },

  /**
   * Poin 1: Mengambil Struktur Pohon Jaringan Agen dengan Self-Node
   */
  async getAgentNetwork(userId?: string) {
    try {
      await this.syncSelfAgent(userId);
    } catch {
      // Fallback jika belum login / no user
    }

    const agentRows = await db.orm.store.Agent.all();
    agentRows.sort((a, b) => {
      const aTime = new Date(a.lastTransactionAt || a.createdAt).getTime();
      const bTime = new Date(b.lastTransactionAt || b.createdAt).getTime();
      return bTime - aTime;
    });

    const allAgents = agentRows.map((r) => ({
      id: r.id,
      name: r.name,
      hniId: r.hniId,
      phone: r.phone,
      email: r.email,
      rank: r.rank,
      tier: r.tier,
      status: r.status,
      role: r.role,
      sourceChannel: r.sourceChannel || 'TIJARAH',
      isRegisteredUser: Boolean(r.isRegisteredUser),
      linkedUserId: r.linkedUserId || null,
      totalOrders: Number(r.totalOrders) || 0,
      totalSpent: Number(r.totalSpent) || 0,
      totalTpPoints: Number(r.totalTpPoints) || 0,
      lastTransactionAt: r.lastTransactionAt || null,
      lastLogin: r.lastLogin || '2026-10-30T10:00:00Z',
    }));

    // Gabungkan juga pembeli yang pernah bertransaksi di Tijarah (orders.orders) jika belum tercatat di store.agents
    try {
      const orderBuyersRes = await pool.query(`
        SELECT
          o."userId" as user_id,
          MAX(COALESCE(u."fullName", o."recipientName")) as buyer_name,
          MAX(u."phoneNumber") as phone,
          MAX(u.email) as email,
          MAX(COALESCE(hp."hniMemberId", o.hsis_member_id)) as hni_id,
          MAX(hp.rank) as rank,
          COUNT(o.id)::int as order_count,
          COALESCE(SUM(o."totalAmount"), 0)::float as total_spent,
          COALESCE(SUM(o."totalTpPoints"), 0)::int as total_tp,
          MAX(o."createdAt") as last_tx
        FROM orders.orders o
        LEFT JOIN core_auth.users u ON u.id = o."userId"
        LEFT JOIN core_auth.hni_profiles hp ON hp."userId" = o."userId"
        WHERE o."orderStatus" NOT IN ('CANCELLED', 'REJECTED')
        GROUP BY o."userId"
      `);

      const knownUserIds = new Set(allAgents.map((a) => a.linkedUserId).filter(Boolean));
      const knownHniIds = new Set(allAgents.map((a) => a.hniId).filter(Boolean));

      for (const b of orderBuyersRes.rows) {
        if (b.user_id === 'WALKIN_HSIS') continue;
        if (knownUserIds.has(b.user_id) || (b.hni_id && knownHniIds.has(b.hni_id))) {
          const matched = allAgents.find((a) => a.linkedUserId === b.user_id || (b.hni_id && a.hniId === b.hni_id));
          if (matched && matched.totalOrders === 0) {
            matched.totalOrders = b.order_count;
            matched.totalSpent = b.total_spent;
            matched.totalTpPoints = b.total_tp;
            matched.lastTransactionAt = b.last_tx;
            matched.isRegisteredUser = true;
          }
          continue;
        }
        allAgents.push({
          id: `ORD-BUYER-${b.user_id}`,
          name: b.buyer_name || 'Pelanggan Tijarah',
          hniId: b.hni_id || '-',
          phone: b.phone || '-',
          email: b.email || null,
          rank: b.rank || 'CUSTOMER',
          tier: b.hni_id ? 'AGEN_BIAYA' : 'RETAIL',
          status: 'ACTIVE',
          role: b.hni_id ? 'AGEN_HNI' : 'PELANGGAN',
          sourceChannel: 'TIJARAH',
          isRegisteredUser: true,
          linkedUserId: b.user_id,
          totalOrders: b.order_count,
          totalSpent: b.total_spent,
          totalTpPoints: b.total_tp,
          lastTransactionAt: b.last_tx,
          lastLogin: b.last_tx,
        });
      }
    } catch {
      // ignore if orders table unavailable
    }

    const rootAgent = allAgents.find((a) => a.role === 'OWNER') || allAgents[0] || null;
    const downlines = allAgents.filter((a) => !rootAgent || a.id !== rootAgent.id);

    return {
      rootAgent,
      downlines,
      totalAgents: allAgents.length,
      activeAgents: allAgents.filter((a) => a.status === 'ACTIVE').length,
      hsisSyncedCount: allAgents.filter((a) => a.sourceChannel === 'HSIS_SYNC' || !a.isRegisteredUser).length,
      registeredCount: allAgents.filter((a) => a.isRegisteredUser).length,
    };
  },

  async importAgentsCsv(
    items: Array<{ hniId: string; name: string; upline?: string; niaga?: string; peringkat?: string }>
  ) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError('Daftar data CSV agen kosong', 400);
    }

    let importedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    for (const raw of items) {
      const hniId = String(raw.hniId || '').trim();
      const name = String(raw.name || '').trim();
      if (!hniId || !name) {
        skippedCount++;
        continue;
      }

      const niaga = String(raw.niaga || 'AB').trim() || 'AB';
      const peringkat = String(raw.peringkat || niaga || 'AB').trim() || 'AB';
      const status = name.toUpperCase().includes('DISABLE') ? 'INACTIVE' : 'ACTIVE';

      const hp = await db.orm.core_auth.HNIProfile
        .where({ hniMemberId: hniId })
        .select('userId')
        .first();
      const linkedUserId = hp?.userId || null;
      const isRegisteredUser = Boolean(linkedUserId);

      const existing = await db.orm.store.Agent
        .where({ hniId })
        .select('id', 'linkedUserId', 'isRegisteredUser')
        .first();

      if (existing) {
        await db.orm.store.Agent.where({ id: existing.id }).update({
          name,
          rank: peringkat,
          tier: niaga,
          status,
          linkedUserId: existing.linkedUserId ?? linkedUserId,
          isRegisteredUser: Boolean(existing.isRegisteredUser) || isRegisteredUser,
          updatedAt: new Date().toISOString(),
        });
        updatedCount++;
      } else {
        const id = `AGT-CSV-${hniId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        const phone = String((raw as any).phone || '-').trim() || '-';
        const byId = await db.orm.store.Agent.where({ id }).select('id').first();
        if (byId) {
          await db.orm.store.Agent.where({ id }).update({
            name,
            rank: peringkat,
            tier: niaga,
            status,
            updatedAt: new Date().toISOString(),
          });
        } else {
          await db.orm.store.Agent.create({
            id,
            name,
            hniId,
            phone,
            rank: peringkat,
            tier: niaga,
            status,
            role: 'AGEN_HNI',
            sourceChannel: 'CSV_IMPORT',
            isRegisteredUser,
            linkedUserId,
          });
        }
        importedCount++;
      }
    }

    return {
      importedCount,
      updatedCount,
      skippedCount,
      message: `Import CSV selesai: ${importedCount} agen baru ditambahkan, ${updatedCount} diperbarui, ${skippedCount} baris kosong/dilewati.`,
    };
  },

  // ==========================================
  // 6. MULTI-MERCHANT & NON-HNI
  // ==========================================
  async getMerchants() {
    const rows = await db.orm.store.Merchant
      .orderBy((m) => m.createdAt.asc())
      .all();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      type: r.type,
      phone: r.phone,
      address: r.address,
      picName: r.picName,
      status: r.status,
      profitShareRate: r.profitShareRate,
    }));
  },

  async createMerchant(payload: any) {
    const id = `MRC-${Date.now().toString().slice(-4)}`;
    return db.orm.store.Merchant.create({
      id,
      name: payload.name,
      code: payload.code ?? null,
      type: payload.type || 'BRANCH',
      phone: payload.phone ?? null,
      address: payload.address ?? null,
      picName: payload.picName ?? null,
      status: 'ACTIVE',
      profitShareRate: payload.profitShareRate || 10,
    });
  },

  async updateMerchant(id: string, payload: any) {
    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (payload.name !== undefined && payload.name !== null) updateData.name = payload.name;
    if (payload.phone !== undefined && payload.phone !== null) updateData.phone = payload.phone;
    if (payload.address !== undefined && payload.address !== null) updateData.address = payload.address;
    if (payload.picName !== undefined && payload.picName !== null) updateData.picName = payload.picName;
    if (payload.profitShareRate !== undefined && payload.profitShareRate !== null) updateData.profitShareRate = payload.profitShareRate;

    return db.orm.store.Merchant.where({ id }).update(updateData);
  },

  async deleteMerchant(id: string) {
    const deletedCount = await db.orm.store.Merchant.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },

  async getNonHniProducts() {
    const rows = await db.orm.store.NonHniProduct
      .orderBy((p) => p.createdAt.asc())
      .all();
    return rows.map((r) => ({
      id: r.id,
      merchantId: r.merchantId,
      name: r.name,
      sku: r.sku,
      category: r.category,
      price: r.price,
      stock: r.stock,
      unit: r.unit,
    }));
  },

  async createNonHniProduct(payload: any) {
    const id = `NH-${Date.now().toString().slice(-4)}`;
    return db.orm.store.NonHniProduct.create({
      id,
      merchantId: payload.merchantId || null,
      name: payload.name,
      sku: payload.sku || payload.hni_code || null,
      category: payload.category ?? null,
      price: Number(payload.price || 0),
      stock: Number(payload.stock || 0),
      unit: payload.unit || 'PCS',
    });
  },

  async updateNonHniProduct(id: string, payload: any) {
    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (payload.name !== undefined && payload.name !== null) updateData.name = payload.name;
    if (payload.category !== undefined && payload.category !== null) updateData.category = payload.category;
    if (payload.price !== undefined && payload.price !== null) updateData.price = Number(payload.price);
    if (payload.stock !== undefined && payload.stock !== null) updateData.stock = Number(payload.stock);
    if (payload.unit !== undefined && payload.unit !== null) updateData.unit = payload.unit;

    return db.orm.store.NonHniProduct.where({ id }).update(updateData);
  },

  async deleteNonHniProduct(id: string) {
    const deletedCount = await db.orm.store.NonHniProduct.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },

  // ==========================================
  // 7. E-SIGNATURE (BARCODE DIGITAL RESI)
  // ==========================================
  async getEsignatures() {
    const rows = await db.orm.store.Esignature
      .orderBy((e) => e.createdAt.desc())
      .all();
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId || null,
      staffId: r.staffId || null,
      title: r.title,
      signerName: r.signerName,
      signerRole: r.signerRole,
      verificationCode: r.verificationCode,
      payloadHash: r.payloadHash,
      verifyToken: signEsignVerifyToken({
        sigCode: r.verificationCode || '',
        signerName: r.signerName,
      }),
      signatureImage: r.signatureImage || null,
      status: r.status,
      createdAt: r.createdAt,
    }));
  },

  async createEsignature(payload: any) {
    const id = `SIG-${Date.now().toString().slice(-4)}`;
    const vcode = `TJR-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const hash = `0x${Math.random().toString(16).substring(2, 26)}`;

    const rawSignerName = payload.signerName || payload.signer_name || payload.authorName || '';
    const signerName = String(rawSignerName).trim() || 'Kasir Toko BC3 Bukittinggi';
    const signerRole = String(payload.signerRole || payload.signer_role || 'KASIR').trim() || 'KASIR';
    const userId = payload.userId ? String(payload.userId).trim() : null;
    const staffId = payload.staffId ? String(payload.staffId).trim() : userId;
    const signatureImage = payload.signatureImage ? String(payload.signatureImage) : null;
    const title = String(payload.title || `Tanda Tangan Digital ${signerName}`).trim();

    const r = await db.orm.store.Esignature.create({
      id,
      userId,
      staffId,
      title,
      signerName,
      signerRole,
      verificationCode: vcode,
      payloadHash: hash,
      signatureImage,
      status: 'ACTIVE',
    });
    return {
      id: r.id,
      userId: r.userId || null,
      staffId: r.staffId || null,
      title: r.title,
      signerName: r.signerName,
      signerRole: r.signerRole,
      verificationCode: r.verificationCode,
      payloadHash: r.payloadHash,
      verifyToken: signEsignVerifyToken({
        sigCode: r.verificationCode || '',
        signerName: r.signerName,
      }),
      signatureImage: r.signatureImage || null,
      status: r.status,
      createdAt: r.createdAt,
    };
  },

  async deleteEsignature(id: string) {
    const deletedCount = await db.orm.store.Esignature.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },

  // ==========================================
  // 8. KHASIAT, KOMPOSISI & TESTIMONI
  // ==========================================
  async getProductKnowledge() {
    const pkRows = await db.orm.store.ProductKnowledge
      .orderBy((pk) => pk.createdAt.asc())
      .all();

    if (pkRows.length === 0) return [];

    const pkIds = pkRows.map((pk) => pk.id);
    const productIds = Array.from(
      new Set(pkRows.map((pk) => pk.productId).filter((pid): pid is string => Boolean(pid)))
    );

    const [products, reviews] = await Promise.all([
      productIds.length > 0
        ? db.orm.products.Product
            .where((p) => p.id.in(productIds))
            .select('id', 'name', 'sku')
            .all()
        : Promise.resolve([] as Array<{ id: string; name: string; sku: string }>),
      db.orm.products.Review
        .where((r) =>
          productIds.length > 0
            ? or(r.knowledgeId.in(pkIds), r.productId.in(productIds))
            : r.knowledgeId.in(pkIds)
        )
        .orderBy((r) => r.createdAt.desc())
        .all(),
    ]);

    const productById = new Map<string, { id: string; name: string; sku: string }>(
      products.map((p) => [p.id, p])
    );
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    return pkRows.map((pk) => {
      const linked = pk.productId ? productById.get(pk.productId) : undefined;
      const seenReviewIds = new Set<string>();
      const testimonials = reviews
        .filter((pr) => {
          const matches = pr.knowledgeId === pk.id || (pk.productId && pr.productId === pk.productId);
          if (!matches || seenReviewIds.has(pr.id)) return false;
          seenReviewIds.add(pr.id);
          return true;
        })
        .map((pr) => {
          const d = new Date(pr.createdAt);
          const dateStr = Number.isNaN(d.getTime())
            ? ''
            : `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
          return {
            id: pr.id,
            customerName: pr.userName,
            customerRole: pr.authorRole || (pr.isVerifiedPurchase ? 'Pembeli Terverifikasi' : 'Pelanggan'),
            rating: pr.rating,
            content: pr.comment,
            date: dateStr,
          };
        });

      return {
        id: pk.id,
        productId: pk.productId || null,
        linkedProductName: linked?.name || null,
        linkedProductSku: linked?.sku || null,
        sku: pk.hniCode,
        name: pk.name,
        category: pk.category,
        bpomNumber: pk.bpomNumber,
        halalNumber: pk.halalStatus,
        benefits: pk.benefits || [],
        composition: pk.composition || [],
        usageRules: pk.usageGuidelines,
        imageUrl: pk.imageUrl,
        galleryUrls: pk.galleryUrls || [],
        testimonials,
      };
    });
  },

  async createProductKnowledge(payload: any) {
    const productId = payload.productId ?? payload.product_id ?? null;
    if (productId) {
      const dup = await db.orm.store.ProductKnowledge
        .where({ productId })
        .select('id', 'name')
        .first();
      if (dup) {
        throw new AppError(`Produk ini sudah memiliki relasi khasiat (${dup.name}). Relasi bersifat 1-to-1.`, 400);
      }
    }
    const id = `PK-${Date.now().toString().slice(-4)}`;
    return db.orm.store.ProductKnowledge.create({
      id,
      productId: productId || null,
      name: payload.name,
      hniCode: payload.sku || payload.hni_code || null,
      category: payload.category ?? null,
      benefits: payload.benefits || [],
      composition: payload.composition || [],
      bpomNumber: payload.bpomNumber ?? payload.bpom_number ?? null,
      halalStatus: payload.halalNumber ?? payload.halal_status ?? null,
      usageGuidelines: payload.usageRules ?? payload.usage_guidelines ?? null,
      imageUrl: payload.imageUrl ?? payload.image_url ?? null,
      galleryUrls: payload.galleryUrls ?? payload.gallery_urls ?? [],
    });
  },

  async updateProductKnowledge(id: string, payload: any) {
    const rawProductId = payload.productId !== undefined ? payload.productId : payload.product_id;
    const hasProductId = rawProductId !== undefined;
    const nextProductId = rawProductId ? String(rawProductId).trim() : null;

    if (nextProductId) {
      const dup = await db.orm.store.ProductKnowledge
        .where((pk) => and(pk.productId.eq(nextProductId), pk.id.neq(id)))
        .select('id', 'name')
        .first();
      if (dup) {
        throw new AppError(`Produk ini sudah tertaut ke khasiat lain (${dup.name}). Relasi bersifat 1-to-1.`, 400);
      }
    }

    const nextSku = payload.sku ?? payload.hni_code ?? null;
    const bpomVal = payload.bpomNumber ?? payload.bpom_number;
    const halalVal = payload.halalNumber ?? payload.halal_status;
    const usageVal = payload.usageRules ?? payload.usage_guidelines;
    const imageVal = payload.imageUrl ?? payload.image_url;
    const galleryVal = payload.galleryUrls ?? payload.gallery_urls;

    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (hasProductId) updateData.productId = nextProductId;
    if (payload.name !== undefined && payload.name !== null) updateData.name = payload.name;
    if (nextSku !== undefined && nextSku !== null) updateData.hniCode = nextSku;
    if (payload.category !== undefined && payload.category !== null) updateData.category = payload.category;
    if (payload.benefits !== undefined && payload.benefits !== null) updateData.benefits = payload.benefits;
    if (payload.composition !== undefined && payload.composition !== null) updateData.composition = payload.composition;
    if (bpomVal !== undefined && bpomVal !== null) updateData.bpomNumber = bpomVal;
    if (halalVal !== undefined && halalVal !== null) updateData.halalStatus = halalVal;
    if (usageVal !== undefined && usageVal !== null) updateData.usageGuidelines = usageVal;
    if (imageVal !== undefined && imageVal !== null) updateData.imageUrl = imageVal;
    if (galleryVal !== undefined && galleryVal !== null) updateData.galleryUrls = galleryVal;

    return db.orm.store.ProductKnowledge.where({ id }).update(updateData);
  },

  async deleteProductKnowledge(id: string) {
    const deletedCount = await db.orm.store.ProductKnowledge.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },

  /**
   * Poin 4: Batch Update Tabel Khasiat Produk In-Place (Spreadsheet Table Editor)
   */
  async batchUpdateProductKnowledge(items: any[]) {
    if (!Array.isArray(items) || items.length === 0) return [];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated: any[] = [];
      for (const item of items) {
        if (!item.id) continue;
        const benefitsArray = Array.isArray(item.benefits)
          ? item.benefits
          : typeof item.benefits === 'string'
            ? item.benefits.split(',').map((s: string) => s.trim()).filter(Boolean)
            : null;

        const compositionArray = Array.isArray(item.composition)
          ? item.composition
          : typeof item.composition === 'string'
            ? item.composition.split(',').map((s: string) => s.trim()).filter(Boolean)
            : null;

        const res = await client.query(
          `UPDATE store.product_knowledge
           SET name = COALESCE($1, name),
               category = COALESCE($2, category),
               benefits = COALESCE($3, benefits),
               composition = COALESCE($4, composition),
               usage_guidelines = COALESCE($5, usage_guidelines),
               bpom_number = COALESCE($6, bpom_number),
               halal_status = COALESCE($7, halal_status),
               updated_at = NOW()
           WHERE id = $8
           RETURNING *`,
          [
            item.name,
            item.category,
            benefitsArray,
            compositionArray,
            item.usageRules || item.usageGuidelines,
            item.bpomNumber,
            item.halalNumber || item.halalStatus,
            item.id,
          ]
        );
        if (res.rows.length > 0) updated.push(res.rows[0]);
      }
      await client.query('COMMIT');
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },

  async createTestimonial(knowledgeId: string, payload: any) {
    const id = `TST-${Date.now().toString().slice(-4)}`;
    const pk = await db.orm.store.ProductKnowledge
      .where({ id: knowledgeId })
      .select('productId')
      .first();
    const linkedProductId = pk?.productId || knowledgeId;
    return db.orm.products.Review.create({
      id,
      productId: linkedProductId,
      knowledgeId,
      userId: null,
      userName: payload.customerName,
      authorRole: payload.customerRole || 'Pelanggan HNI',
      source: 'ADMIN_CURATED',
      rating: Math.min(5, Math.max(1, Number(payload.rating || 5))),
      comment: payload.content || '',
      isVerifiedPurchase: false,
    });
  },

  async deleteTestimonial(id: string) {
    const deletedCount = await db.orm.products.Review.where({ id }).deleteAndCount();
    await db.orm.store.ProductTestimonial.where({ id }).deleteAndCount().catch(() => {});
    return deletedCount > 0;
  },

  // ==========================================
  // 9. INTERACTIVE CHROME HSIS LOGIN & TOKEN SESSION
  // ==========================================
  async saveHsisToken(
    rawToken: string,
    sourceMethod: 'INTERACTIVE_BROWSER' | 'MANUAL_TOKEN' = 'MANUAL_TOKEN',
    rawCookie?: string
  ) {
    const cleanToken = String(rawToken || '').replace(/^Bearer\s+/i, '').replace(/"/g, '').trim();
    if (!cleanToken || cleanToken.length < 10) {
      throw new AppError('Token HSIS tidak valid atau terlalu pendek.', 400);
    }
    const cleanCookie = rawCookie ? String(rawCookie).trim() : null;
    const preview =
      cleanToken.length > 20
        ? `${cleanToken.slice(0, 12)}...${cleanToken.slice(-6)}`
        : `${cleanToken.slice(0, 8)}...`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const expiresAtIso = expiresAt.toISOString();
    const nowIso = new Date().toISOString();

    await db.orm.store.HsisSession.upsert({
      create: {
        id: 'HSIS-SES-BC3',
        tokenEncrypted: cleanToken,
        cookieEncrypted: cleanCookie,
        tokenPreview: preview,
        sourceMethod,
        status: 'ACTIVE',
        expiresAt: expiresAtIso,
        lastVerifiedAt: nowIso,
        updatedAt: nowIso,
      },
      update: {
        tokenEncrypted: cleanToken,
        cookieEncrypted: cleanCookie,
        tokenPreview: preview,
        sourceMethod,
        status: 'ACTIVE',
        expiresAt: expiresAtIso,
        lastVerifiedAt: nowIso,
        updatedAt: nowIso,
      },
    });

    setRuntimeHsisAuth(cleanToken, cleanCookie);

    return {
      id: 'HSIS-SES-BC3',
      token: preview,
      sourceMethod,
      status: 'ACTIVE',
      expiresAt: expiresAtIso,
      lastVerifiedAt: nowIso,
    };
  },

  async runHsisAutoLogin(_username?: string, _password?: string) {
    const captured = await captureHsisTokenInteractive(180000);
    const session = await this.saveHsisToken(captured.token, 'INTERACTIVE_BROWSER', captured.cookie);
    return {
      success: true,
      session,
      message: 'Login HSIS via window Chrome berhasil & token aktif tersimpan ke database.',
    };
  },

  async startHsisHeadlessLogin() {
    return startHsisHeadlessLoginSession(180000);
  },

  async submitHsisHeadlessLogin(payload: {
    sessionId: string;
    username: string;
    password: string;
    captchaCode: string;
  }) {
    const captured = await submitHsisHeadlessLoginSession(payload.sessionId, {
      username: payload.username,
      password: payload.password,
      captchaCode: payload.captchaCode,
    });
    const session = await this.saveHsisToken(captured.token, 'HEADLESS_BROWSER', captured.cookie);
    return {
      success: true,
      session,
      message: 'Login HSIS via Headless VPS berhasil & token aktif tersimpan ke database.',
    };
  },

  async testHsisConnection() {
    await this.getHsisSession();
    const { token } = getRuntimeHsisAuth();
    if (!token) {
      throw new AppError('Token HSIS belum dikonfigurasi. Silakan hubungkan sesi HSIS terlebih dahulu.', 400);
    }

    try {
      const res = await axiosClient.post(
        '/saldo-cabang/saldo',
        { m: '', y: '', a: '', start: 0, limit: 1 },
        { timeout: 10000 }
      );
      console.log(res);

      const nowIso = new Date().toISOString();
      await db.orm.store.HsisSession
        .where({ id: 'HSIS-SES-BC3' })
        .update({ status: 'ACTIVE', lastVerifiedAt: nowIso, updatedAt: nowIso });

      return {
        connected: true,
        status: 'ACTIVE',
        httpStatus: res.status,
        message: 'Koneksi ke server HSIS HNI berhasil & token valid.',
      };
    } catch (err: any) {
      const httpStatus = err?.response?.status;
      if (httpStatus === 401 || httpStatus === 403) {
        await db.orm.store.HsisSession
          .where({ id: 'HSIS-SES-BC3' })
          .update({ status: 'EXPIRED', updatedAt: new Date().toISOString() });
        throw new AppError('Token HSIS sudah kedaluwarsa atau tidak sah (Upstream 401/403). Silakan login ulang HSIS.', 502);
      }
      throw new AppError(
        err?.response?.data?.message || err?.message || 'Gagal menghubungi API HSIS.',
        502
      );
    }
  },

  // ==========================================
  // 10. EKSPEDISI / PENGIRIMAN
  // ==========================================
  async getShipments() {
    const orders = await db.orm.orders.Order
      .select(
        'id',
        'orderNumber',
        'userId',
        'trackingNumber',
        'shippingCourier',
        'orderStatus',
        'recipientName',
        'shippingAddressText',
        'createdAt'
      )
      .orderBy((o) => o.createdAt.desc())
      .all();

    const userIds = Array.from(new Set(orders.map((o) => o.userId).filter(Boolean)));
    const users =
      userIds.length > 0
        ? await db.orm.core_auth.User
            .where((u) => u.id.in(userIds))
            .select('id', 'fullName')
            .all()
        : [];
    const userById = new Map(users.map((u) => [u.id, u.fullName]));

    return orders.map((o) => {
      const courier = o.shippingCourier || 'Kurir Toko BC HNI';
      const trackingNumber = o.trackingNumber || `TRK-${String(o.orderNumber || '').replace(/\//g, '-')}`;
      const status =
        o.orderStatus === 'DELIVERED'
          ? 'DELIVERED'
          : o.orderStatus === 'SHIPPED'
            ? 'IN_TRANSIT'
            : 'PICKED_UP';
      const createdTime = new Date(o.createdAt);
      const estimatedDelivery = new Date(createdTime.getTime() + 2 * 86400000).toISOString().slice(0, 10);

      return {
        id: `SHP-${o.id.slice(0, 8)}`,
        trackingNumber,
        courier,
        status,
        estimatedDelivery,
        orderId: o.id,
        recipientName: o.recipientName || userById.get(o.userId) || 'Pelanggan HNI',
        destinationAddress: o.shippingAddressText || 'Pickup Outlet BC3 Bukittinggi',
        events: [
          {
            timestamp: createdTime.toISOString().slice(0, 16).replace('T', ' '),
            location: 'BC HNI 3 Bukittinggi',
            description: `Pesanan sedang diproses logistik (${courier})`,
          },
        ],
      };
    });
  },

  // ==========================================
  // 11. CRM & PELANGGAN TOKO
  // ==========================================
  async getCustomers() {
    const res = await pool.query(`
      SELECT 
        u.id,
        u."fullName" as name,
        COALESCE(u."phoneNumber", '08123456789') as phone,
        COALESCE(hp."hniMemberId", 'HNI-' || SUBSTRING(u.id, 1, 6)) as "hniMemberId",
        COALESCE(SUM(o."totalAmount"), 0) as "totalSpent",
        CASE 
          WHEN COALESCE(SUM(o."totalAmount"), 0) >= 5000000 THEN 'PLATINUM'
          WHEN COALESCE(SUM(o."totalAmount"), 0) >= 1000000 THEN 'GOLD'
          ELSE 'SILVER'
        END as "loyaltyTier",
        COALESCE(TO_CHAR(MAX(o."createdAt"), 'YYYY-MM-DD'), TO_CHAR(u."createdAt", 'YYYY-MM-DD')) as "lastPurchase",
        COALESCE(
          json_agg(
            json_build_object(
              'id', o.id,
              'orderNumber', o."orderNumber",
              'date', TO_CHAR(o."createdAt", 'DD Mon YYYY'),
              'totalAmount', o."totalAmount",
              'points', o."totalTpPoints",
              'status', o."orderStatus",
              'itemsSummary', 'Pesanan Produk Herbal HNI'
            )
          ) FILTER (WHERE o.id IS NOT NULL), '[]'
        ) as transactions
      FROM core_auth.users u
      LEFT JOIN core_auth.hni_profiles hp ON hp."userId" = u.id
      LEFT JOIN orders.orders o ON o."userId" = u.id
      GROUP BY u.id, u."fullName", u."phoneNumber", hp."hniMemberId", u."createdAt"
    `);

    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      hniMemberId: r.hniMemberId,
      loyaltyTier: r.loyaltyTier,
      lastPurchase: r.lastPurchase,
      totalSpent: Number(r.totalSpent),
      transactions: r.transactions || [],
    }));
  },

  // ==========================================
  // 12. VELOCITY & ANALISIS PERPUTARAN STOK
  // ==========================================
  async getStockVelocity() {
    const res = await pool.query(`
      SELECT 
        p.sku,
        p.name,
        COALESCE(SUM(oi.qty) / 30.0, 0)::numeric(10,1) as "avgDailySales",
        COALESCE(EXTRACT(DAY FROM (NOW() - COALESCE(MAX(o."createdAt"), p."createdAt")))::int, 1) as "daysSinceLastSale",
        CASE 
          WHEN p.stock <= 10 THEN 'FAST_MOVING'
          WHEN p.stock <= 80 THEN 'SLOW_MOVING'
          ELSE 'SLOW_MOVING'
        END as velocity,
        CASE 
          WHEN p.stock <= 10 THEN 50
          WHEN p.stock <= 80 THEN 20
          ELSE 10
        END as "recommendedQty"
      FROM products.products p
      LEFT JOIN orders.order_items oi ON oi."productId" = p.id OR oi.sku = p.sku
      LEFT JOIN orders.orders o ON o.id = oi."orderId"
      GROUP BY p.id, p.sku, p.name, p.stock, p."createdAt"
      ORDER BY p.stock ASC
    `);

    return res.rows.map((r) => ({
      sku: r.sku,
      name: r.name,
      avgDailySales: Number(r.avgDailySales),
      daysSinceLastSale: Number(r.daysSinceLastSale),
      velocity: r.velocity,
      recommendedQty: Number(r.recommendedQty),
    }));
  },

  // ==========================================
  // 13. REKOMENDASI RESTOCK
  // ==========================================
  async getRestockRecommendations() {
    const res = await pool.query(`
      SELECT 
        p.id,
        p.sku,
        p.name,
        GREATEST(100 - p.stock, 20) as "suggestedQty",
        3 as "leadTimeDays",
        10 as "safetyStock",
        p.stock as "currentStock",
        CASE 
          WHEN p.stock <= 10 THEN 'Stok kritis di bawah batas safety stock! Segera ajukan PO ke DC/Pusat.'
          WHEN p.stock <= 80 THEN 'Stok menipis karena permintaan harian meningkat. Rekomendasi restock berkala.'
          ELSE 'Stok aman terkendali.'
        END as note
      FROM products.products p
      WHERE p.stock <= 100
      ORDER BY p.stock ASC
    `);

    return res.rows.map((r) => ({
      id: `REC-${r.id.slice(0, 8)}`,
      sku: r.sku,
      name: r.name,
      suggestedQty: Number(r.suggestedQty),
      leadTimeDays: Number(r.leadTimeDays),
      safetyStock: Number(r.safetyStock),
      currentStock: Number(r.currentStock),
      note: r.note,
    }));
  },

  // ==========================================
  // 14. REKONSILIASI GERAI
  // ==========================================
  async getReconciliation() {
    const res = await pool.query(`
      SELECT 
        'REC-' || SUBSTRING(o.id, 1, 8) as id,
        'POINT_MISMATCH' as type,
        o.id as "relatedId",
        'Pesanan ' || o."orderNumber" || ' status posting HSIS: ' || o."hsisPostingStatus" || ' (' || o."totalTpPoints" || ' TP siap sync)' as note,
        o."totalTpPoints" as "discrepancyValue",
        CASE WHEN o."hsisPostingStatus" = 'POSTED' THEN 'RESYNCED' ELSE 'OPEN' END as status,
        o."createdAt"
      FROM orders.orders o
      ORDER BY o."createdAt" DESC
    `);

    return res.rows.map((r) => ({
      id: r.id,
      type: r.type,
      relatedId: r.relatedId,
      note: r.note,
      discrepancyValue: Number(r.discrepancyValue),
      status: r.status,
      createdAt: r.createdAt,
    }));
  },

  // ==========================================
  // 15. SESI HSIS
  // ==========================================
  async getHsisSession() {
    try {
      const r = await db.orm.store.HsisSession.where({ id: 'HSIS-SES-BC3' }).first();
      if (r) {
        if (r.tokenEncrypted) {
          setRuntimeHsisAuth(r.tokenEncrypted, r.cookieEncrypted || null);
        }
        return {
          id: r.id,
          token: r.tokenPreview || 'TOKEN_TERSIMPAN',
          sourceMethod: r.sourceMethod || 'MANUAL_TOKEN',
          lastSyncAt: r.lastVerifiedAt || r.updatedAt || new Date().toISOString(),
          expiresAt: r.expiresAt || new Date(Date.now() + 86400000).toISOString(),
          status: r.status === 'EXPIRED' ? 'EXPIRED' : 'ACTIVE',
        };
      }
    } catch {
      // fallback to env if table not ready
    }

    const hasToken = !!(process.env.token_HNI && process.env.token_HNI.length > 5);
    return {
      id: 'HSIS-SES-BC3',
      token: hasToken ? `${process.env.token_HNI?.slice(0, 16)}...` : 'TOKEN_BELUM_DIKONFIGURASI',
      sourceMethod: hasToken ? 'ENV' : 'NONE',
      lastSyncAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      status: hasToken ? 'ACTIVE' : 'EXPIRED',
    };
  },

  // ==========================================
  // 16. TREN PENYAKIT & REKOMENDASI SKU NYATA
  // ==========================================
  async getDiseaseTrends() {
    return [
      {
        id: 'TRD-01',
        topic: 'Lonjakan Kasus ISPA & Batuk Pilek Musiman',
        diseaseName: 'ISPA & Radang Saluran Pernapasan',
        seasonContext: 'Pergantian musim kemarau ke hujan (Pancaroba)',
        socialMentionGrowth: 45,
        sources: ['Twitter/X Tren Kesehatan', 'Puskesmas Bukittinggi', 'Portal Berita'],
        urgency: 'HIGH',
        recommendedSkus: ['PROC-RICH-E', 'EX-FOOD', 'SPIR-60'],
        aiInsight: 'Permintaan Procumin Rich E dan Extra Food meningkat 45% seiring lonjakan flu & batuk. Disarankan memperbanyak stok etalase.',
      },
      {
        id: 'TRD-02',
        topic: 'Keluhan Asam Lambung & Nyeri Sendi',
        diseaseName: 'Dispepsia & Nyeri Otot / Sendi',
        seasonContext: 'Kondisi cuaca dingin dan aktivitas fisik tinggi',
        socialMentionGrowth: 28,
        sources: ['Komunitas Herbal HNI', 'Diskusi Konsultasi Online'],
        urgency: 'MEDIUM',
        recommendedSkus: ['MHS-100', 'COFFEE-20'],
        aiInsight: 'Minyak Herba Sinergi (MHS) menjadi produk pertolongan pertama utama untuk dibalurkan saat pegal linu dan sakit lambung.',
      },
      {
        id: 'TRD-03',
        topic: 'Perlindungan Kulit & Kebersihan Higienis',
        diseaseName: 'Gatal-Gatal & Infeksi Bakteri Kulit',
        seasonContext: 'Kelembaban udara tinggi saat musim penghujan',
        socialMentionGrowth: 32,
        sources: ['Instagram Halal Mart', 'Grup Mitra Agen HNI'],
        urgency: 'MEDIUM',
        recommendedSkus: ['SBN-PROP', 'MHS-100'],
        aiInsight: 'Sabun Propolis dan MHS terbukti efektif menjaga kebersihan dan mengatasi keluhan gatal kulit keluarga.',
      },
    ];
  },

  // ==========================================
  // 17. POS DEVICES REAL CONNECTION PING (POIN 7)
  // ==========================================
  async pingDevice(deviceId: string) {
    const dev = await db.orm.store.Device.where({ id: deviceId }).first();
    if (!dev) {
      throw new AppError('Perangkat POS tidak ditemukan', 404);
    }
    const ip = dev.ipAddress;
    const port = dev.port ? Number(dev.port) : 9100;

    let status: 'ONLINE' | 'OFFLINE' | 'TIMEOUT' = 'OFFLINE';
    let latencyMs = 0;
    const startTime = Date.now();

    if (!ip || ip.trim() === '' || ip.toLowerCase() === 'usb' || ip.toLowerCase() === 'local') {
      status = 'ONLINE';
      latencyMs = 2;
    } else {
      status = await new Promise<'ONLINE' | 'OFFLINE' | 'TIMEOUT'>((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(1200);

        socket.connect(port, ip, () => {
          latencyMs = Date.now() - startTime;
          socket.destroy();
          resolve('ONLINE');
        });

        socket.on('error', () => {
          socket.destroy();
          resolve('OFFLINE');
        });

        socket.on('timeout', () => {
          socket.destroy();
          resolve('TIMEOUT');
        });
      });
    }

    const nowIso = new Date().toISOString();
    await db.orm.store.Device.where({ id: deviceId }).update({
      status,
      lastPing: nowIso,
      updatedAt: nowIso,
    });

    return {
      id: dev.id,
      name: dev.name,
      type: dev.type,
      ipAddress: ip,
      port,
      status,
      latencyMs: status === 'ONLINE' ? latencyMs : undefined,
      lastPing: nowIso,
    };
  },

  async checkAllDevicesStatus() {
    const rows = await db.orm.store.Device
      .select('id')
      .orderBy((d) => d.name.asc())
      .all();
    const results = await Promise.all(
      rows.map((r) =>
        this.pingDevice(r.id).catch((err) => ({
          id: r.id,
          name: 'Perangkat',
          status: 'OFFLINE' as const,
          error: err.message,
        }))
      )
    );

    const onlineCount = results.filter((r) => r.status === 'ONLINE').length;
    return {
      total: results.length,
      onlineCount,
      offlineCount: results.length - onlineCount,
      devices: results,
    };
  },

  // ==========================================
  // 18. PURCHASE ORDER (PO) HSIS & CEK BARANG DATANG (POIN 6)
  // ==========================================
  async getHsisPurchaseOrders() {
    const rows = await db.orm.store.PurchaseOrder
      .orderBy((po) => po.createdAt.desc())
      .all();
    return rows.map((r) => ({
      id: r.id,
      poNumber: r.poNumber,
      supplier: r.supplier || r.supplierName || 'HSIS',
      totalItems: Number(r.totalItems) || 0,
      totalAmount: r.totalAmount,
      status: r.status,
      items: Array.isArray(r.items) ? r.items : Array.isArray(r.itemsJson) ? r.itemsJson : [],
      notes: r.notes,
      createdAt: r.createdAt,
      receivedAt: r.receivedAt,
    }));
  },

  async syncHsisPurchaseOrders() {
    await this.getHsisSession();

    let rawRows: any[] = [];
    try {
      const res = await axiosClient.get('/belian', { params: { _dc: Date.now() }, timeout: 15000 });
      rawRows = res.data?.data?.rows ?? res.data?.rows ?? (Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      throw new AppError(
        `Gagal mengambil data pembelian HSIS (/belian): ${err?.response?.data?.message || err?.message || 'Connection error'}`,
        502
      );
    }

    const validRows = rawRows.filter((r) => {
      const isLeaf = r.is_leaf === true || r.is_leaf === 'true';
      const isSummary = !r.nd || String(r.nd).trim().toLowerCase() === 'total';
      return isLeaf && !isSummary;
    });

    let syncedCount = 0;

    for (const row of validRows) {
      const nd = String(row.nd).trim();
      const id = `PO-${nd}`;

      let lines: any[] = [];
      try {
        const lineRes = await axiosClient.get(`/belian/${encodeURIComponent(nd)}/lines`, {
          params: { _dc: Date.now() },
          timeout: 15000,
        });
        lines = Array.isArray(lineRes.data?.data)
          ? lineRes.data.data
          : Array.isArray(lineRes.data)
            ? lineRes.data
            : [];
      } catch (err: any) {
        console.warn(`[syncHsisPurchaseOrders] Gagal memuat lines untuk ${nd}:`, err?.message);
      }

      const mappedItems = lines.map((line) => ({
        sku: String(line.pc || '').trim(),
        name: String(line.pn || line.pc || 'Produk HSIS').trim(),
        orderedQty: Number(line.qty) || 1,
        receivedQty: 0,
        damagedQty: 0,
        unitPrice: Number(line.up) || 0,
        barcode: String(line.pc || '').trim(),
      }));

      const supplierParts = [row.cn || 'SUB WH HSIS'];
      if (row.fw) supplierParts.push(row.fw);
      if (row.rs) supplierParts.push(`Resi: ${row.rs}`);
      const supplier = supplierParts.join(' • ');

      const totalItems =
        Number(row.qty) || mappedItems.reduce((sum, it) => sum + (it.orderedQty || 0), 0);
      const totalAmount = Number(row.tvs) || 0;
      const notes = `Tgl: ${row.sd || '-'} • Bayar: ${row.crbyr || '-'} • Koli: ${row.jp || '-'} • TP: ${Number(row.tvp || 0).toLocaleString('id-ID')}`;

      const existing = await db.orm.store.PurchaseOrder
        .where((po) => or(po.id.eq(id), po.poNumber.eq(nd)))
        .select('id', 'status')
        .first();

      if (existing) {
        if (existing.status !== 'RECONCILED' && existing.status !== 'RECEIVED') {
          await db.orm.store.PurchaseOrder.where({ id: existing.id }).update({
            supplier,
            supplierName: supplier,
            totalItems,
            totalAmount,
            ...(mappedItems.length > 0 ? { items: mappedItems, itemsJson: mappedItems } : {}),
            notes,
            updatedAt: new Date().toISOString(),
          });
        }
      } else {
        await db.orm.store.PurchaseOrder.create({
          id,
          poNumber: nd,
          supplierId: 'HSIS',
          supplierName: supplier,
          supplier,
          totalItems,
          totalAmount,
          status: 'SUBMITTED',
          items: mappedItems,
          itemsJson: mappedItems,
          notes,
        });
      }
      syncedCount++;
    }

    const currentOrders = await this.getHsisPurchaseOrders();
    return {
      success: true,
      syncedCount,
      totalFetched: validRows.length,
      message: `Sinkronisasi pembelian HSIS (/belian) selesai! ${syncedCount} PO diproses (${currentOrders.length} total PO).`,
      data: currentOrders,
    };
  },

  async createHsisPurchaseOrder(payload: {
    supplier?: string;
    notes?: string;
    items: Array<{ sku: string; name: string; orderedQty: number; unitPrice: number; barcode?: string }>;
  }) {
    if (!payload.items || payload.items.length === 0) {
      throw new AppError('Daftar item produk pesanan PO tidak boleh kosong', 400);
    }

    const countRes = await db.orm.store.PurchaseOrder.aggregate((a) => ({ cnt: a.count() }));
    const seq = String(Number(countRes.cnt ?? 0) + 1).padStart(3, '0');
    const now = new Date();
    const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const poNumber = `PO-HSIS-${ym}-${seq}`;
    const id = poNumber;

    const totalItems = payload.items.reduce((sum, it) => sum + Number(it.orderedQty || 0), 0);
    const totalAmount = payload.items.reduce(
      (sum, it) => sum + Number(it.orderedQty || 0) * Number(it.unitPrice || 0),
      0
    );

    const itemsJson = payload.items.map((it) => ({
      sku: it.sku,
      name: it.name,
      orderedQty: Number(it.orderedQty || 0),
      receivedQty: 0,
      damagedQty: 0,
      unitPrice: Number(it.unitPrice || 0),
      ...(it.barcode ? { barcode: it.barcode } : {}),
    }));

    const supplier = payload.supplier || 'HSIS PUSAT JAKARTA (Gudang Logistik Regional)';

    const created = await db.orm.store.PurchaseOrder.create({
      id,
      poNumber,
      supplierId: 'HSIS',
      supplierName: supplier,
      supplier,
      totalItems,
      totalAmount,
      status: 'SUBMITTED',
      items: itemsJson,
      itemsJson,
      notes: payload.notes || '',
    });

    return {
      success: true,
      message: `Purchase Order ${poNumber} berhasil disubmit ke HSIS Logistik.`,
      data: created,
    };
  },

  async receiveHsisOrder(
    poId: string,
    payload: {
      items: Array<{ sku: string; receivedQty: number; damagedQty?: number }>;
      notes?: string;
    }
  ) {
    const currentPo = await db.orm.store.PurchaseOrder.where({ id: poId }).first();
    if (!currentPo) {
      throw new AppError('Data Purchase Order tidak ditemukan', 404);
    }

    const rawItems = currentPo.items ?? currentPo.itemsJson;
    const currentItems: any[] = Array.isArray(rawItems) ? rawItems : [];

    const updatedItems = currentItems.map((origIt) => {
      const match = payload.items.find((pIt) => pIt.sku === origIt.sku);
      if (match) {
        return {
          ...origIt,
          receivedQty: Number(match.receivedQty || 0),
          damagedQty: Number(match.damagedQty || 0),
        };
      }
      return origIt;
    });

    // Otomatis update stok fisik ke tabel products.products
    for (const it of payload.items) {
      const validQty = Number(it.receivedQty || 0);
      if (validQty > 0) {
        await pool.query(
          `UPDATE products.products 
           SET stock = stock + $1,
               physical_stock = COALESCE(physical_stock, stock) + $1,
               "updatedAt" = NOW() 
           WHERE sku = $2 OR name ILIKE $3`,
          [validQty, it.sku, `%${it.sku}%`]
        );
      }
    }

    const updatedPo = await db.orm.store.PurchaseOrder.where({ id: poId }).update({
      status: 'RECONCILED',
      items: updatedItems as any,
      itemsJson: updatedItems as any,
      notes: payload.notes || currentPo.notes,
      receivedAt: new Date().toISOString(),
    });

    return {
      success: true,
      message: `Penerimaan barang PO ${currentPo.poNumber} berhasil diverifikasi. Stok fisik telah ditambahkan ke database toko.`,
      data: updatedPo,
    };
  },

  // ==========================================
  // 19. KUPON DINAMIS & CRUD VOUCHER (POIN 9)
  // ==========================================
  async getStoreVouchers() {
    const rows = await db.orm.promotions.Voucher
      .orderBy((v) => v.createdAt.desc())
      .all();
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      discountType: r.discountType,
      discountValue: r.discountValue,
      minPurchase: r.minPurchase,
      maxDiscount: r.maxDiscount,
      quota: r.quota ?? 100,
      usedCount: r.usedCount ?? 0,
      conditions: r.conditions,
      validUntil: r.validUntil,
      isActive: r.isActive,
      description: r.description,
      createdAt: r.createdAt,
    }));
  },

  async createStoreVoucher(payload: any, lang: SupportedLanguage = 'id') {
    const code = String(payload.code || '').trim().toUpperCase();
    if (!code) {
      throw new AppError(t('vouchers.voucher_invalid', {}, lang), 400);
    }

    const candidates = await db.orm.promotions.Voucher
      .where((v) => v.code.ilike(code))
      .select('id', 'code')
      .all();
    if (candidates.some((c) => c.code.toUpperCase() === code)) {
      throw new AppError(t('vouchers.voucher_code_duplicate', { code }, lang), 409);
    }

    const discountType =
      payload.discountType === 'PERCENT' || payload.discountType === 'PERCENTAGE'
        ? 'PERCENTAGE'
        : payload.discountType === 'SHIPPING_SUBSIDY'
          ? 'SHIPPING_SUBSIDY'
          : 'FIXED';
    const title = String(payload.title || code).trim();
    const description = String(payload.description || title).trim();
    const discountValue = Number(payload.discountValue || 0);
    const minPurchase = Number(payload.minPurchase || 0);
    const maxDiscount = payload.maxDiscount != null && Number(payload.maxDiscount) > 0 ? Number(payload.maxDiscount) : null;
    const quota = Math.max(1, Number(payload.quota || 100));
    const validUntil = new Date(
      payload.validUntil || payload.expiresAt || Date.now() + 30 * 86400000
    ).toISOString();
    const isActive = payload.isActive !== false;
    const conditions = payload.conditions ?? null;

    return db.orm.promotions.Voucher.create({
      id: crypto.randomUUID(),
      code,
      title,
      discountType,
      discountValue,
      minPurchase,
      maxDiscount,
      quota,
      usedCount: 0,
      conditions,
      validUntil,
      isActive,
      description,
    });
  },

  async updateStoreVoucher(voucherId: string, payload: any, lang: SupportedLanguage = 'id') {
    const cur = await db.orm.promotions.Voucher.where({ id: voucherId }).first();
    if (!cur) {
      throw new AppError(t('vouchers.voucher_not_found', {}, lang), 404);
    }

    const code = payload.code ? String(payload.code).trim().toUpperCase() : cur.code;
    if (code !== cur.code) {
      const candidates = await db.orm.promotions.Voucher
        .where((v) => and(v.id.neq(voucherId), v.code.ilike(code)))
        .select('id', 'code')
        .all();
      if (candidates.some((c) => c.code.toUpperCase() === code)) {
        throw new AppError(t('vouchers.voucher_code_duplicate', { code }, lang), 409);
      }
    }

    const discountType = payload.discountType
      ? payload.discountType === 'PERCENT' || payload.discountType === 'PERCENTAGE'
        ? 'PERCENTAGE'
        : payload.discountType === 'SHIPPING_SUBSIDY'
          ? 'SHIPPING_SUBSIDY'
          : 'FIXED'
      : cur.discountType;

    const title = payload.title !== undefined ? String(payload.title).trim() : cur.title;
    const description = payload.description !== undefined ? String(payload.description).trim() : cur.description;
    const discountValue = payload.discountValue !== undefined ? Number(payload.discountValue) : cur.discountValue;
    const minPurchase = payload.minPurchase !== undefined ? Number(payload.minPurchase) : cur.minPurchase;
    const maxDiscount =
      payload.maxDiscount !== undefined
        ? Number(payload.maxDiscount) > 0
          ? Number(payload.maxDiscount)
          : null
        : cur.maxDiscount;
    const quota = payload.quota !== undefined ? Math.max(1, Number(payload.quota)) : (cur.quota ?? 100);
    const validUntil = new Date(payload.validUntil || payload.expiresAt || cur.validUntil).toISOString();
    const isActive = payload.isActive !== undefined ? Boolean(payload.isActive) : cur.isActive;
    const conditions = payload.conditions !== undefined ? (payload.conditions ?? null) : cur.conditions;

    const updated = await db.orm.promotions.Voucher.where({ id: voucherId }).update({
      code,
      title,
      discountType,
      discountValue,
      minPurchase,
      maxDiscount,
      quota,
      validUntil,
      isActive,
      description,
      conditions,
    });
    if (!updated) {
      throw new AppError(t('vouchers.voucher_not_found', {}, lang), 404);
    }
    return updated;
  },

  async deleteStoreVoucher(voucherId: string, lang: SupportedLanguage = 'id') {
    const deleted = await db.orm.promotions.Voucher.where({ id: voucherId }).delete();
    if (!deleted) {
      throw new AppError(t('vouchers.voucher_not_found', {}, lang), 404);
    }
    return { id: voucherId, deleted: true };
  },

  async updateVoucherConditions(voucherId: string, conditions: any, lang: SupportedLanguage = 'id') {
    const updated = await db.orm.promotions.Voucher
      .where((v) => or(v.id.eq(voucherId), v.code.eq(voucherId)))
      .update({ conditions: conditions || {} });

    if (!updated) {
      throw new AppError(t('vouchers.voucher_not_found', {}, lang), 404);
    }

    return {
      success: true,
      message: t('vouchers.update_conditions_success', {}, lang),
      data: updated,
    };
  },

  // ==========================================
  // 20. AUTO-CANCEL ORDER KEDALUWARSA (POIN 11)
  // ==========================================
  async cancelExpiredOrdersManual() {
    const result = await cancelExpiredOrders();
    return {
      success: true,
      message: result.cancelledCount > 0
        ? `Berhasil membatalkan ${result.cancelledCount} pesanan kedaluwarsa dan mengembalikan ${result.restoredItemsCount} unit stok produk.`
        : 'Tidak ada pesanan kedaluwarsa yang memerlukan pembatalan.',
      data: result,
    };
  },

  // ==========================================
  // 21. LAPORAN KEUANGAN & AGREGASI (POIN 13)
  // ==========================================
  async getFinancialReport(query: { period?: string; dateFrom?: string; dateTo?: string }) {
    let dateFilterSql = '';
    const params: any[] = [];

    if (query.dateFrom) {
      params.push(query.dateFrom);
      dateFilterSql += ` AND "createdAt" >= $${params.length}`;
    }
    if (query.dateTo) {
      params.push(query.dateTo + ' 23:59:59');
      dateFilterSql += ` AND "createdAt" <= $${params.length}`;
    }

    if (query.period === 'today' && !query.dateFrom) {
      dateFilterSql += ` AND "createdAt" >= CURRENT_DATE`;
    } else if (query.period === 'last7days' && !query.dateFrom) {
      dateFilterSql += ` AND "createdAt" >= CURRENT_DATE - INTERVAL '7 days'`;
    } else if (query.period === 'thisMonth' && !query.dateFrom) {
      dateFilterSql += ` AND "createdAt" >= DATE_TRUNC('month', CURRENT_DATE)`;
    }

    const summaryRes = await pool.query(
      `SELECT 
         COUNT(*) as total_transactions,
         COALESCE(SUM("totalAmount"), 0) as gross_revenue,
         COALESCE(SUM(CASE WHEN "paymentMethod" ILIKE '%kasbon%' OR "paymentMethod" ILIKE '%tempo%' THEN "totalAmount" ELSE 0 END), 0) as tempo_receivable,
         COALESCE(SUM(CASE WHEN "paymentMethod" NOT ILIKE '%kasbon%' AND "paymentMethod" NOT ILIKE '%tempo%' THEN "totalAmount" ELSE 0 END), 0) as cash_qris_revenue,
         COALESCE(SUM("totalTpPoints"), 0) as total_tp_points,
         COALESCE(SUM("discountAmount"), 0) as total_discount
       FROM orders.orders
       WHERE "orderStatus" NOT IN ('CANCELLED', 'REJECTED') ${dateFilterSql}`,
      params
    );

    const s = summaryRes.rows[0];
    const grossRevenue = Number(s.gross_revenue) || 0;
    const estimatedHpp = Math.round(grossRevenue * 0.65);
    const estimatedGrossProfit = grossRevenue - estimatedHpp;

    // Daily breakdown untuk Chart visual
    const trendRes = await pool.query(
      `SELECT 
         TO_CHAR("createdAt", 'YYYY-MM-DD') as date,
         COUNT(*) as order_count,
         COALESCE(SUM("totalAmount"), 0) as revenue,
         COALESCE(SUM("totalTpPoints"), 0)::int as tp_points
       FROM orders.orders
       WHERE "orderStatus" NOT IN ('CANCELLED', 'REJECTED') ${dateFilterSql}
       GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD')
       ORDER BY date ASC
       LIMIT 30`,
      params
    );

    return {
      summary: {
        totalTransactions: Number(s.total_transactions) || 0,
        grossRevenue,
        cashQrisRevenue: Number(s.cash_qris_revenue) || 0,
        tempoReceivable: Number(s.tempo_receivable) || 0,
        estimatedHpp,
        estimatedGrossProfit,
        profitMarginPct: grossRevenue > 0 ? Math.round((estimatedGrossProfit / grossRevenue) * 100) : 35,
        totalTpPoints: Number(s.total_tp_points) || 0,
        totalDiscount: Number(s.total_discount) || 0,
      },
      chartData: trendRes.rows.map((r) => ({
        date: r.date,
        orderCount: Number(r.order_count) || 0,
        revenue: Number(r.revenue) || 0,
        tpPoints: Number(r.tp_points) || 0,
        profit: Math.round(Number(r.revenue) * 0.35),
      })),
    };
  },

  async exportFinancialReportCsv(query: { dateFrom?: string; dateTo?: string }) {
    let dateFilterSql = '';
    const params: any[] = [];
    if (query.dateFrom) {
      params.push(query.dateFrom);
      dateFilterSql += ` AND "createdAt" >= $${params.length}`;
    }
    if (query.dateTo) {
      params.push(query.dateTo + ' 23:59:59');
      dateFilterSql += ` AND "createdAt" <= $${params.length}`;
    }

    const res = await pool.query(
      `SELECT 
         "orderNumber", "createdAt", "recipientName", "paymentMethod", 
         "paymentStatus", "orderStatus", "totalTpPoints", "totalAmount"
       FROM orders.orders
       WHERE "orderStatus" NOT IN ('CANCELLED', 'REJECTED') ${dateFilterSql}
       ORDER BY "createdAt" DESC`,
      params
    );

    let csv = "No Order,Tanggal,Nama Pelanggan,Metode Bayar,Status Bayar,Status Order,Poin TP,Total Belanja (Rp)\n";
    for (const r of res.rows) {
      const dateStr = new Date(r.createdAt).toISOString().replace('T', ' ').slice(0, 19);
      csv += `"${r.orderNumber}","${dateStr}","${r.recipientName || 'Pelanggan'}","${r.paymentMethod}","${r.paymentStatus}","${r.orderStatus}",${r.totalTpPoints || 0},${r.totalAmount}\n`;
    }
    return csv;
  },

  // ==========================================
  // 22. EXPORT & IMPORT STOK INVENTORY (POIN 14)
  // ==========================================
  async exportInventoryCsv() {
    const res = await pool.query(
      `SELECT sku, name, category, "normalPrice", "agentPrice", stock, "tpPoints", "isActive"
       FROM products.products
       ORDER BY name ASC`
    );

    let csv = "\uFEFFSKU,Nama Produk,Kategori,Harga Konsumen,Harga Agen,Stok,Poin TP,Status\n";
    for (const p of res.rows) {
      const statusText = p.isActive ? 'AKTIF' : 'NONAKTIF';
      csv += `"${p.sku}","${(p.name || '').replace(/"/g, '""')}","${p.category || 'Herbal'}",${p.normalPrice || 0},${p.agentPrice || 0},${p.stock || 0},${p.tpPoints || 0},"${statusText}"\n`;
    }
    return csv;
  },

  async importInventory(items: Array<{ sku: string; stock: number; mode?: 'SET' | 'ADD' }>) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError('Daftar item untuk import tidak boleh kosong', 400);
    }

    const client = await pool.connect();
    let updatedCount = 0;
    const errors: string[] = [];

    try {
      await client.query('BEGIN');
      for (const item of items) {
        if (!item.sku || typeof item.stock !== 'number') {
          errors.push(`Baris dengan SKU '${item.sku || 'N/A'}' memiliki kuantitas tidak valid.`);
          continue;
        }

        const checkRes = await client.query('SELECT id, stock FROM products.products WHERE sku = $1', [item.sku]);
        if (checkRes.rows.length === 0) {
          errors.push(`SKU '${item.sku}' tidak ditemukan di database produk.`);
          continue;
        }

        const mode = item.mode || 'SET';
        if (mode === 'ADD') {
          await client.query(
            `UPDATE products.products 
             SET stock = stock + $1,
                 physical_stock = COALESCE(physical_stock, stock) + $1,
                 "updatedAt" = NOW() 
             WHERE sku = $2`,
            [item.stock, item.sku]
          );
        } else {
          await client.query(
            `UPDATE products.products 
             SET stock = $1,
                 physical_stock = $1,
                 "updatedAt" = NOW() 
             WHERE sku = $2`,
            [Math.max(0, item.stock), item.sku]
          );
        }
        updatedCount++;
      }
      await client.query('COMMIT');

      return {
        totalReceived: items.length,
        updatedCount,
        errors,
        message: `Berhasil memperbarui stok ${updatedCount} produk.${errors.length > 0 ? ` (${errors.length} dilewati/error)` : ''}`,
      };
    } catch (err: any) {
      await client.query('ROLLBACK');
      throw new AppError(`Gagal melakukan import stok: ${err.message}`, 500);
    } finally {
      client.release();
    }
  },

  // ==========================================
  // 17. MANAJEMEN SEMUA PENGGUNA SISTEM (USER & AGENT MANAGEMENT)
  // ==========================================
  async getSystemUsers(query: {
    search?: string;
    userType?: string;
    role?: string;
    position?: string;
    isActive?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    const offset = (page - 1) * limit;

    const [users, agents, allProfiles] = await Promise.all([
      db.orm.core_auth.User
        .where({ isDeleted: false })
        .include('hniProfile')
        .orderBy((u) => u.createdAt.desc())
        .all(),
      db.orm.store.Agent.all(),
      db.orm.core_auth.HNIProfile.select('rank', 'rankMarketing').all(),
    ]);

    const agentByEmail = new Map<string, (typeof agents)[number]>();
    const agentByPhone = new Map<string, (typeof agents)[number]>();
    const rolesSet = new Set<string>(['OWNER', 'ADMIN', 'KASIR', 'GUDANG', 'AGEN_HNI']);
    const positionsSet = new Set<string>(['AB', 'A', 'M', 'M - SC', 'ED', 'LED']);

    for (const ag of agents) {
      if (ag.email && !agentByEmail.has(ag.email)) agentByEmail.set(ag.email, ag);
      if (ag.phone && !agentByPhone.has(ag.phone)) agentByPhone.set(ag.phone, ag);
      if (ag.role && ag.role.trim()) rolesSet.add(ag.role.trim().toUpperCase());
      if (ag.rank && ag.rank.trim()) positionsSet.add(ag.rank.trim());
    }
    for (const p of allProfiles) {
      if (p.rank && p.rank.trim()) positionsSet.add(p.rank.trim());
      if (p.rankMarketing && p.rankMarketing.trim()) positionsSet.add(p.rankMarketing.trim());
    }

    const searchLower = query.search?.trim().toLowerCase() || '';
    const roleFilter = query.role && query.role !== 'ALL' ? query.role.trim().toUpperCase() : '';
    const posFilter = query.position && query.position !== 'ALL' ? query.position.trim().toUpperCase() : '';
    const hasIsActiveFilter = query.isActive !== undefined && query.isActive !== 'ALL' && query.isActive !== '';
    const boolIsActive = query.isActive === 'true';

    const filtered = users.filter((u) => {
      const hp = u.hniProfile && !u.hniProfile.isDeleted ? u.hniProfile : null;
      const ag =
        (u.email ? agentByEmail.get(u.email) : undefined) ||
        (u.phoneNumber ? agentByPhone.get(u.phoneNumber) : undefined) ||
        null;

      if (searchLower) {
        const fields = [
          u.fullName,
          u.email,
          u.phoneNumber,
          hp?.hniMemberId,
          hp?.hniMemberName,
        ]
          .filter(Boolean)
          .map((v) => String(v).toLowerCase());
        if (!fields.some((f) => f.includes(searchLower))) return false;
      }

      if (query.userType && query.userType !== 'ALL' && u.userType !== query.userType) {
        return false;
      }

      if (roleFilter && String(ag?.role || '').toUpperCase() !== roleFilter) {
        return false;
      }

      if (posFilter) {
        const resolvedPos =
          hp?.rank?.trim() || hp?.rankMarketing?.trim() || ag?.rank?.trim() || '';
        if (resolvedPos.toUpperCase() !== posFilter) return false;
      }

      if (hasIsActiveFilter && u.isActive !== boolIsActive) {
        return false;
      }

      return true;
    });

    const total = filtered.length;
    const pageUsers = filtered.slice(offset, offset + limit);
    const pageUserIds = pageUsers.map((u) => u.id);

    const orderStatsByUser = new Map<string, { orderCount: number; totalSpent: number }>();
    if (pageUserIds.length > 0) {
      const ordRes = await pool.query(
        `SELECT "userId", COUNT(id)::int AS "orderCount", COALESCE(SUM("totalAmount"), 0)::float AS "totalSpent"
         FROM orders.orders
         WHERE "userId" = ANY($1)
         GROUP BY "userId"`,
        [pageUserIds]
      );
      for (const row of ordRes.rows) {
        orderStatsByUser.set(row.userId, {
          orderCount: Number(row.orderCount) || 0,
          totalSpent: Number(row.totalSpent) || 0,
        });
      }
    }

    return {
      users: pageUsers.map((u) => {
        const hp = u.hniProfile && !u.hniProfile.isDeleted ? u.hniProfile : null;
        const ag =
          (u.email ? agentByEmail.get(u.email) : undefined) ||
          (u.phoneNumber ? agentByPhone.get(u.phoneNumber) : undefined) ||
          null;
        const stats = orderStatsByUser.get(u.id);

        return {
          id: u.id,
          fullName: u.fullName || 'Tanpa Nama',
          email: u.email,
          phoneNumber: u.phoneNumber,
          userType: u.userType || 'customer',
          isActive: u.isActive,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
          hniProfile: hp?.hniMemberId
            ? {
                id: hp.id,
                hniMemberId: hp.hniMemberId,
                hniMemberName: hp.hniMemberName,
                rank: hp.rank || 'AB',
                rankMarketing: hp.rankMarketing || hp.rank || 'AB',
                uplineName: hp.uplineName,
                isVerified: hp.isVerified ?? true,
              }
            : null,
          agentMeta: ag?.role
            ? { role: ag.role, tier: ag.tier, rank: ag.rank || hp?.rank || null }
            : null,
          metrics: {
            orderCount: stats?.orderCount || 0,
            totalSpent: stats?.totalSpent || 0,
          },
        };
      }),
      facets: {
        roles: Array.from(rolesSet),
        positions: Array.from(positionsSet),
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getSystemUserDetail(id: string) {
    const u = await db.orm.core_auth.User
      .where((m) => and(m.id.eq(id), m.isDeleted.eq(false)))
      .include('hniProfile')
      .include('addresses')
      .first();

    if (!u) {
      throw new AppError('Pengguna tidak ditemukan atau telah dihapus', 404);
    }

    const hp = u.hniProfile && !u.hniProfile.isDeleted ? u.hniProfile : null;
    const ag =
      u.email || u.phoneNumber
        ? await db.orm.store.Agent
            .where((a) => {
              if (u.email && u.phoneNumber) {
                return or(a.email.eq(u.email), a.phone.eq(u.phoneNumber));
              }
              return u.email ? a.email.eq(u.email) : a.phone.eq(u.phoneNumber!);
            })
            .select('id', 'role', 'tier')
            .first()
        : null;

    const sortedAddresses = [...(u.addresses || [])].sort(
      (a, b) =>
        Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const [orders, allUserOrders] = await Promise.all([
      db.orm.orders.Order
        .where({ userId: id })
        .include('items')
        .orderBy((o) => o.createdAt.desc())
        .limit(15)
        .all(),
      db.orm.orders.Order
        .where({ userId: id })
        .select('orderStatus', 'totalAmount', 'totalTpPoints')
        .all(),
    ]);

    const totalOrders = allUserOrders.length;
    const completedOrders = allUserOrders.filter((o) => o.orderStatus === 'COMPLETED').length;
    const totalSpent = allUserOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const totalPoints = allUserOrders.reduce((sum, o) => sum + (Number(o.totalTpPoints) || 0), 0);

    return {
      user: {
        id: u.id,
        fullName: u.fullName || 'Tanpa Nama',
        email: u.email,
        phoneNumber: u.phoneNumber,
        userType: u.userType || 'customer',
        isActive: u.isActive,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        hniProfile: hp?.hniMemberId
          ? {
              id: hp.id,
              hniMemberId: hp.hniMemberId,
              hniMemberName: hp.hniMemberName,
              rank: hp.rank || 'AB',
              rankMarketing: hp.rankMarketing || hp.rank || 'AB',
              uplineName: hp.uplineName,
              isVerified: hp.isVerified ?? true,
            }
          : null,
        agentMeta: ag?.role ? { id: ag.id, role: ag.role, tier: ag.tier } : null,
      },
      addresses: sortedAddresses.map((a) => ({
        id: a.id,
        recipientName: a.recipientName,
        phoneNumber: a.phoneNumber,
        province: a.province,
        city: a.city,
        district: a.district,
        fullAddress: a.fullAddress,
        postalCode: a.postalCode,
        isPrimary: a.isPrimary,
      })),
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        orderStatus: o.orderStatus,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        totalAmount: Number(o.totalAmount),
        totalTpPoints: Number(o.totalTpPoints) || 0,
        createdAt: o.createdAt,
        items: (o.items || []).map((item) => ({
          id: item.id,
          productId: item.productId,
          sku: item.sku || null,
          productName: item.productName,
          qty: Number(item.qty) || 1,
          unitPrice: Number(item.unitPrice) || 0,
          tpPoints: Number(item.tpPoints) || 0,
          totalPrice: Number(item.totalPrice) || 0,
        })),
      })),
      metrics: {
        totalOrders,
        completedOrders,
        totalSpent,
        totalPoints,
      },
    };
  },

  async createSystemUser(payload: {
    fullName: string;
    email?: string;
    phoneNumber?: string;
    password?: string;
    userType?: string;
    isActive?: boolean;
    hniMemberId?: string;
    hniMemberName?: string;
    rank?: string;
    uplineName?: string;
    agentRole?: string;
    agentTier?: string;
  }) {
    if (!payload.fullName || !payload.fullName.trim()) {
      throw new AppError('Nama lengkap pengguna wajib diisi', 400);
    }

    if (payload.email && payload.email.trim()) {
      const checkEmail = await db.orm.core_auth.User
        .where((u) => and(u.email.eq(payload.email!.trim()), u.isDeleted.eq(false)))
        .select('id')
        .first();
      if (checkEmail) {
        throw new AppError('Email sudah terdaftar pada pengguna lain', 400);
      }
    }

    const userId = crypto.randomUUID();
    const rawPass = payload.password && payload.password.trim() ? payload.password.trim() : 'Tijarah123!';
    const passwordHash = await bcrypt.hash(rawPass, 10);
    const userType = payload.userType || (payload.hniMemberId ? 'agen' : 'customer');
    const isActive = payload.isActive ?? true;

    const createdUser = await db.orm.core_auth.User
      .select('id', 'fullName', 'email', 'phoneNumber', 'userType', 'isActive', 'createdAt')
      .create({
        id: userId,
        fullName: payload.fullName.trim(),
        email: payload.email ? payload.email.trim() : null,
        phoneNumber: payload.phoneNumber ? payload.phoneNumber.trim() : null,
        passwordHash,
        userType,
        isActive,
        isDeleted: false,
      });

    let hniProfile: any = null;
    if (payload.hniMemberId && payload.hniMemberId.trim()) {
      hniProfile = await db.orm.core_auth.HNIProfile.create({
        id: crypto.randomUUID(),
        userId,
        hniMemberId: payload.hniMemberId.trim(),
        hniMemberName: (payload.hniMemberName || payload.fullName).trim(),
        rank: payload.rank || 'AB',
        rankMarketing: payload.rank || 'AB',
        uplineName: payload.uplineName || null,
        isVerified: true,
        isDeleted: false,
      });
    }

    if (['agen', 'staff', 'kasir', 'admin'].includes(userType)) {
      const agtId = `AGT-${Date.now().toString().slice(-4)}`;
      await db.orm.store.Agent
        .create({
          id: agtId,
          name: payload.fullName.trim(),
          hniId: payload.hniMemberId ? payload.hniMemberId.trim() : `USR-${userId.slice(0, 6)}`,
          phone: payload.phoneNumber || '-',
          email: payload.email || null,
          rank: payload.rank || 'AB',
          tier: payload.agentTier || 'BC_3',
          status: isActive ? 'ACTIVE' : 'INACTIVE',
          role: payload.agentRole || (userType === 'agen' ? 'AGEN_HNI' : 'KASIR'),
        })
        .catch(() => {});
    }

    return {
      user: createdUser,
      hniProfile,
      message: 'Pengguna baru berhasil didaftarkan ke sistem',
    };
  },

  async updateSystemUser(
    id: string,
    payload: {
      fullName?: string;
      email?: string;
      phoneNumber?: string;
      userType?: string;
      isActive?: boolean;
      hniMemberId?: string;
      hniMemberName?: string;
      rank?: string;
      uplineName?: string;
      agentRole?: string;
      agentTier?: string;
    }
  ) {
    const current = await db.orm.core_auth.User
      .where((u) => and(u.id.eq(id), u.isDeleted.eq(false)))
      .first();
    if (!current) {
      throw new AppError('Pengguna tidak ditemukan', 404);
    }

    if (payload.email && payload.email.trim()) {
      const emailCheck = await db.orm.core_auth.User
        .where((u) => and(u.email.eq(payload.email!.trim()), u.id.neq(id), u.isDeleted.eq(false)))
        .select('id')
        .first();
      if (emailCheck) {
        throw new AppError('Email sudah digunakan oleh pengguna lain', 400);
      }
    }

    const fullName = payload.fullName !== undefined ? payload.fullName.trim() : current.fullName;
    const email = payload.email !== undefined ? (payload.email ? payload.email.trim() : null) : current.email;
    const phoneNumber = payload.phoneNumber !== undefined ? (payload.phoneNumber ? payload.phoneNumber.trim() : null) : current.phoneNumber;
    const userType = payload.userType !== undefined ? payload.userType : current.userType;
    const isActive = payload.isActive !== undefined ? payload.isActive : current.isActive;

    const updatedUser = await db.orm.core_auth.User
      .where({ id })
      .select('id', 'fullName', 'email', 'phoneNumber', 'userType', 'isActive', 'updatedAt')
      .update({
        fullName,
        email,
        phoneNumber,
        userType,
        isActive,
      });

    let hniProfile: any = null;
    if (payload.hniMemberId !== undefined) {
      if (payload.hniMemberId && payload.hniMemberId.trim()) {
        const hpExisting = await db.orm.core_auth.HNIProfile
          .where({ userId: id })
          .select('id')
          .first();
        if (hpExisting) {
          const hpUpdate: Record<string, any> = {
            hniMemberId: payload.hniMemberId.trim(),
            hniMemberName: (payload.hniMemberName || fullName).trim(),
            isDeleted: false,
          };
          if (payload.rank) {
            hpUpdate.rank = payload.rank;
            hpUpdate.rankMarketing = payload.rank;
          }
          if (payload.uplineName) {
            hpUpdate.uplineName = payload.uplineName;
          }
          hniProfile = await db.orm.core_auth.HNIProfile.where({ userId: id }).update(hpUpdate);
        } else {
          hniProfile = await db.orm.core_auth.HNIProfile.create({
            id: crypto.randomUUID(),
            userId: id,
            hniMemberId: payload.hniMemberId.trim(),
            hniMemberName: (payload.hniMemberName || fullName).trim(),
            rank: payload.rank || 'AB',
            rankMarketing: payload.rank || 'AB',
            uplineName: payload.uplineName || null,
            isVerified: true,
            isDeleted: false,
          });
        }
      }
    }

    if (email || phoneNumber) {
      try {
        await db.orm.store.Agent
          .where((a) => {
            if (email && phoneNumber) {
              return or(a.email.eq(email), a.phone.eq(phoneNumber));
            }
            return email ? a.email.eq(email) : a.phone.eq(phoneNumber!);
          })
          .updateAll({
            name: fullName,
            ...(phoneNumber ? { phone: phoneNumber } : {}),
            ...(email ? { email } : {}),
            status: isActive ? 'ACTIVE' : 'INACTIVE',
            updatedAt: new Date().toISOString(),
          });
      } catch {
        // Abaikan sync error
      }
    }

    return {
      user: updatedUser,
      hniProfile,
      message: 'Data pengguna berhasil diperbarui',
    };
  },

  async deleteSystemUser(id: string) {
    const nowIso = new Date().toISOString();
    const updatedCount = await db.orm.core_auth.User
      .where((u) => and(u.id.eq(id), u.isDeleted.eq(false)))
      .updateAndCount({
        isDeleted: true,
        isActive: false,
        deletedAt: nowIso,
      });

    if (updatedCount === 0) {
      throw new AppError('Pengguna tidak ditemukan atau sudah dihapus', 404);
    }

    await db.orm.core_auth.HNIProfile
      .where({ userId: id })
      .updateAll({
        isDeleted: true,
        deletedAt: nowIso,
      });

    return { success: true, message: 'Pengguna berhasil dinonaktifkan/dihapus' };
  },

  async resetSystemUserPassword(id: string, newPassword: string) {
    if (!newPassword || newPassword.trim().length < 6) {
      throw new AppError('Kata sandi baru minimal harus 6 karakter', 400);
    }

    const user = await db.orm.core_auth.User
      .where((u) => and(u.id.eq(id), u.isDeleted.eq(false)))
      .select('id', 'fullName')
      .first();
    if (!user) {
      throw new AppError('Pengguna tidak ditemukan', 404);
    }

    const passwordHash = await bcrypt.hash(newPassword.trim(), 10);
    await db.orm.core_auth.User.where({ id }).update({
      passwordHash,
    });

    return {
      success: true,
      message: `Kata sandi untuk pengguna ${user.fullName} berhasil diperbarui`,
    };
  },

  // ==========================================
  // 13. MANAJEMEN KONTAK & PESAN PUBLIK
  // ==========================================
  async getContactInfo() {
    const r = await db.orm.store.ContactSettings.where({ id: 'DEFAULT' }).first();
    if (!r) {
      const defaults = {
        id: 'DEFAULT',
        storeName: 'Business Center HNI 3 Bukittinggi',
        whatsapp: '6281267890123',
        phone: '(0752) 624510',
        email: 'admin@tijarahbc3.id',
        address: 'Jl. Panorama No. 18, Guguk Panjang, Kota Bukittinggi, Sumatera Barat 26116',
        operationalHours: 'Senin - Sabtu: 08:00 - 17:00 WIB',
      };
      await db.orm.store.ContactSettings.create(defaults).catch(() => {});
      return defaults;
    }
    return {
      id: r.id,
      storeName: r.storeName,
      whatsapp: r.whatsapp || '',
      phone: r.phone || '',
      email: r.email || '',
      address: r.address || '',
      operationalHours: r.operationalHours || '',
      updatedAt: r.updatedAt,
    };
  },

  async updateContactInfo(payload: {
    storeName?: string;
    whatsapp?: string;
    phone?: string;
    email?: string;
    address?: string;
    operationalHours?: string;
  }) {
    await this.getContactInfo();
    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (payload.storeName) updateData.storeName = payload.storeName;
    if (payload.whatsapp !== undefined && payload.whatsapp !== null) updateData.whatsapp = payload.whatsapp;
    if (payload.phone !== undefined && payload.phone !== null) updateData.phone = payload.phone;
    if (payload.email !== undefined && payload.email !== null) updateData.email = payload.email;
    if (payload.address !== undefined && payload.address !== null) updateData.address = payload.address;
    if (payload.operationalHours !== undefined && payload.operationalHours !== null) updateData.operationalHours = payload.operationalHours;

    const r = (await db.orm.store.ContactSettings.where({ id: 'DEFAULT' }).update(updateData))!;
    return {
      id: r.id,
      storeName: r.storeName,
      whatsapp: r.whatsapp || '',
      phone: r.phone || '',
      email: r.email || '',
      address: r.address || '',
      operationalHours: r.operationalHours || '',
      updatedAt: r.updatedAt,
    };
  },

  async getContactMessages(statusFilter?: string) {
    const query =
      statusFilter && statusFilter !== 'ALL'
        ? db.orm.store.ContactMessage.where({ status: statusFilter })
        : db.orm.store.ContactMessage;

    const rows = await query
      .orderBy((m) => m.createdAt.desc())
      .all();

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email || '',
      phone: r.phone || '',
      subject: r.subject,
      message: r.message,
      status: r.status || 'NEW',
      adminNotes: r.adminNotes || '',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  },

  async createContactMessage(payload: {
    name: string;
    email?: string;
    phone?: string;
    subject: string;
    message: string;
  }) {
    if (!payload.name?.trim() || !payload.subject?.trim() || !payload.message?.trim()) {
      throw new AppError('Nama, subjek, dan pesan wajib diisi', 400);
    }
    const id = `MSG-${Date.now().toString().slice(-6)}`;
    const r = await db.orm.store.ContactMessage.create({
      id,
      name: payload.name.trim(),
      email: payload.email?.trim() || null,
      phone: payload.phone?.trim() || null,
      subject: payload.subject.trim(),
      message: payload.message.trim(),
      status: 'NEW',
    });
    return {
      id: r.id,
      name: r.name,
      email: r.email || '',
      phone: r.phone || '',
      subject: r.subject,
      message: r.message,
      status: r.status,
      createdAt: r.createdAt,
    };
  },

  async updateContactMessage(id: string, payload: { status?: string; adminNotes?: string }) {
    const updateData: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (payload.status) updateData.status = payload.status;
    if (payload.adminNotes !== undefined && payload.adminNotes !== null) updateData.adminNotes = payload.adminNotes;

    const r = await db.orm.store.ContactMessage.where({ id }).update(updateData);
    if (!r) throw new AppError('Pesan kontak tidak ditemukan', 404);
    return {
      id: r.id,
      name: r.name,
      email: r.email || '',
      phone: r.phone || '',
      subject: r.subject,
      message: r.message,
      status: r.status,
      adminNotes: r.adminNotes || '',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  },

  async deleteContactMessage(id: string) {
    const deletedCount = await db.orm.store.ContactMessage.where({ id }).deleteAndCount();
    if (deletedCount === 0) throw new AppError('Pesan kontak tidak ditemukan', 404);
    return { success: true };
  },

  // ==========================================
  // VERIFIKASI HNI & PENCARIAN HSIS (ERP AGEN)
  // ==========================================
  async getHniVerifications() {
    const { ensureHniVerificationColumns } = await import('../profile/profile.service');
    await ensureHniVerificationColumns();
    const res = await pool.query(
      `SELECT hp.id,
              hp."userId",
              hp."hniMemberId",
              hp."hniMemberName",
              hp."uplineName",
              hp.rank,
              hp."rankMarketing",
              hp."isVerified",
              hp.submitted_phone AS "submittedPhone",
              COALESCE(hp.verification_status, CASE WHEN hp."isVerified" THEN 'VERIFIED' ELSE 'PENDING_VERIFICATION' END) AS "verificationStatus",
              hp.verification_notes AS "verificationNotes",
              hp."updatedAt",
              u."fullName" AS "userFullName",
              u.email AS "userEmail",
              u."phoneNumber" AS "userPhone"
       FROM core_auth.hni_profiles hp
       JOIN core_auth.users u ON u.id = hp."userId"
       WHERE hp."isDeleted" = false
       ORDER BY
         CASE COALESCE(hp.verification_status, CASE WHEN hp."isVerified" THEN 'VERIFIED' ELSE 'PENDING_VERIFICATION' END)
           WHEN 'PENDING_VERIFICATION' THEN 0
           WHEN 'REJECTED' THEN 1
           ELSE 2
         END ASC,
         hp."updatedAt" DESC
       LIMIT 200`
    );
    return res.rows;
  },

  async hsisLookupForAgent(payload: { keyword: string; searchType?: 'name' | 'nik' | 'phone' | 'id' }) {
    const { profileService } = await import('../profile/profile.service');
    const kw = String(payload.keyword || '').trim();
    if (!kw) {
      throw new AppError('Kata kunci pencarian HSIS wajib diisi.', 400);
    }
    const res = await profileService.searchHNIProfile(
      { keyword: kw, searchType: payload.searchType || 'name' },
      'id'
    );
    return res;
  },

  async approveHniVerification(
    profileId: string,
    payload: {
      hniMemberId?: string;
      hniMemberName?: string;
      uplineName?: string;
      rank?: string;
      rankMarketing?: string;
      notes?: string;
    },
    actor?: { userId?: string; fullName?: string }
  ) {
    const { ensureHniVerificationColumns } = await import('../profile/profile.service');
    await ensureHniVerificationColumns();

    const cur = await db.orm.core_auth.HNIProfile
      .where({ id: profileId })
      .include('user')
      .first();
    if (!cur) {
      throw new AppError('Pengajuan verifikasi HNI tidak ditemukan.', 404);
    }

    const finalId = String(payload.hniMemberId || cur.hniMemberId || '').trim();
    const finalName = String(payload.hniMemberName || cur.hniMemberName || '').trim();
    const finalRank = String(payload.rank || cur.rank || 'AB').trim();
    const finalRankMkt = String(payload.rankMarketing || cur.rankMarketing || finalRank).trim();
    const finalUpline = String(payload.uplineName || cur.uplineName || '').trim();

    await db.orm.core_auth.HNIProfile.where({ id: profileId }).update({
      hniMemberId: finalId,
      hniMemberName: finalName,
      uplineName: finalUpline,
      rank: finalRank,
      rankMarketing: finalRankMkt,
      isVerified: true,
      verificationStatus: 'VERIFIED' as any,
      verificationNotes: payload.notes || null,
    });

    if (
      cur.user &&
      !['owner', 'admin', 'staff', 'kasir', 'gudang', 'manager'].includes(
        String(cur.user.userType || '').toLowerCase()
      )
    ) {
      await db.orm.core_auth.User
        .where({ id: cur.userId })
        .update({ userType: 'agen' })
        .catch(() => {});
    }

    const phone = cur.submittedPhone || cur.user?.phoneNumber || '-';
    try {
      const existingAgent = await db.orm.store.Agent.where({ hniId: finalId }).first();
      if (existingAgent) {
        await db.orm.store.Agent.where({ id: existingAgent.id }).update({
          name: finalName,
          phone: phone !== '-' ? phone : existingAgent.phone,
          rank: finalRank,
          linkedUserId: cur.userId,
          isRegisteredUser: true,
          status: 'ACTIVE',
          updatedAt: new Date().toISOString(),
        });
      } else {
        await db.orm.store.Agent.create({
          id: `AGT-${finalId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
          name: finalName,
          hniId: finalId,
          phone,
          rank: finalRank,
          tier: 'AB',
          status: 'ACTIVE',
          role: 'AGEN_HNI',
          sourceChannel: 'VERIFICATION_APPROVAL',
          linkedUserId: cur.userId,
          isRegisteredUser: true,
        });
      }
    } catch {
      // ignore sync error
    }

    await notificationsService.createNotification({
      userId: cur.userId,
      title: 'Verifikasi Member HNI Disetujui',
      message: `ID Member HNI ${finalId} (${finalName}) telah diverifikasi oleh tim BC3. Harga Agen & Poin TP kini aktif.`,
      category: 'SYSTEM',
      referenceId: profileId,
    }).catch(() => {});

    await logStoreActivity({
      actorId: actor?.userId,
      actorEmail: actor?.fullName,
      action: 'APPROVE_HNI_VERIFICATION',
      module: 'AGENTS',
      entityId: profileId,
      summary: `Menyetujui verifikasi HNI ${finalId} (${finalName})`,
    });

    return { approved: true, hniMemberId: finalId, hniMemberName: finalName };
  },

  async rejectHniVerification(
    profileId: string,
    payload: {
      notes: string;
      candidatesToRegister?: Array<{
        hniMemberId: string;
        hniMemberName: string;
        phone?: string;
        rank?: string;
        tier?: string;
      }>;
    },
    actor?: { userId?: string; fullName?: string }
  ) {
    const { ensureHniVerificationColumns } = await import('../profile/profile.service');
    await ensureHniVerificationColumns();

    const cur = await db.orm.core_auth.HNIProfile.where({ id: profileId }).first();
    if (!cur) {
      throw new AppError('Pengajuan verifikasi HNI tidak ditemukan.', 404);
    }
    const notes = String(payload.notes || '').trim();
    if (!notes) {
      throw new AppError('Catatan alasan penolakan wajib diisi agar pelanggan mengetahui tindak lanjutnya.', 400);
    }

    const candidates = Array.isArray(payload.candidatesToRegister) ? payload.candidatesToRegister : [];

    await db.orm.core_auth.HNIProfile.where({ id: profileId }).update({
      isVerified: false,
      verificationStatus: 'REJECTED' as any,
      verificationNotes: notes,
      verificationCandidates: candidates,
    });

    let registeredCount = 0;
    for (const cand of candidates) {
      const cid = String(cand.hniMemberId || '').trim();
      const cname = String(cand.hniMemberName || '').trim();
      if (!cid || !cname) continue;
      const candPhone = String(cand.phone || '-').trim() || '-';
      const candRank = String(cand.rank || 'A').trim();
      const candTier = String(cand.tier || 'AB').trim();
      try {
        const existingAgent = await db.orm.store.Agent.where({ hniId: cid }).first();
        if (existingAgent) {
          await db.orm.store.Agent.where({ id: existingAgent.id }).update({
            name: cname,
            phone: candPhone !== '-' ? candPhone : existingAgent.phone,
            rank: candRank,
            tier: candTier,
            status: 'ACTIVE',
            updatedAt: new Date().toISOString(),
          });
        } else {
          await db.orm.store.Agent.create({
            id: `AGT-HSIS-${cid.replace(/[^a-zA-Z0-9_-]/g, '')}`,
            name: cname,
            hniId: cid,
            phone: candPhone,
            rank: candRank,
            tier: candTier,
            status: 'ACTIVE',
            role: 'AGEN_HNI',
            sourceChannel: 'HSIS_VERIFICATION',
            isRegisteredUser: false,
          });
        }
      } catch {
        // ignore sync error
      }
      registeredCount++;
    }

    await notificationsService.createNotification({
      userId: cur.userId,
      title: 'Verifikasi Member HNI Perlu Penyesuaian',
      message: notes,
      category: 'SYSTEM',
      referenceId: profileId,
    }).catch(() => {});

    await logStoreActivity({
      actorId: actor?.userId,
      actorEmail: actor?.fullName,
      action: 'REJECT_HNI_VERIFICATION',
      module: 'AGENTS',
      entityId: profileId,
      summary: `Menolak verifikasi HNI ${cur.hniMemberId}: ${notes} (Tersimpan ${registeredCount} kandidat ID ke DB)`,
    });

    return { rejected: true, registeredCount, notes };
  },
};

