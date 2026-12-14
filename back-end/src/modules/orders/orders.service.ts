import { db, pool } from "@/prisma/db";
import { AppError } from "@/utils/AppError";
import { SupportedLanguage, t } from "@/i18n";
import { GetUserOrdersQuery, CancelOrderBody } from "./orders.schema";
import { notificationsService } from "../notifications/notifications.service";
import { paymentEvents } from "../payments/paymentEvents";


export const ordersService = {
    async getUserOrders(userId: string, query: GetUserOrdersQuery, lang: SupportedLanguage = "id") {
        try {
            const page = Math.max(1, Number(query.page || 1));
            const limit = Math.min(100, Math.max(1, Number(query.limit || 10)));
            const offset = (page - 1) * limit;

            const conditions: string[] = [`o."userId" = $1`];
            const params: any[] = [userId];

            if (query.status && query.status !== "ALL") {
                params.push(query.status);
                conditions.push(`o."orderStatus" = $${params.length}`);
            }

            if (query.paymentMethod) {
                params.push(query.paymentMethod);
                conditions.push(`o."paymentMethod" = $${params.length}`);
            }

            if (query.startDate) {
                params.push(new Date(query.startDate).toISOString());
                conditions.push(`o."createdAt" >= $${params.length}::timestamptz`);
            }

            if (query.endDate) {
                const endIso = new Date(new Date(query.endDate).getTime() + 86400000).toISOString();
                params.push(endIso);
                conditions.push(`o."createdAt" <= $${params.length}::timestamptz`);
            }

            if (query.search && query.search.trim()) {
                params.push(`%${query.search.trim()}%`);
                const idx = params.length;
                conditions.push(
                    `(o."orderNumber" ILIKE $${idx} OR EXISTS (SELECT 1 FROM orders.order_items oi WHERE oi."orderId" = o.id AND oi."productName" ILIKE $${idx}))`
                );
            }

            const whereClause = conditions.join(" AND ");
            const limitIdx = params.length + 1;
            const offsetIdx = params.length + 2;

            const [ordersRes, countsPerStatus] = await Promise.all([
                pool.query(
                    `SELECT
                        o.id, o.slug, o."orderNumber", o."createdAt", o."orderStatus",
                        o."paymentMethod", o."paymentStatus", o."dueDate",
                        o."hsisPostingStatus", o."hsisReceiptNo", o."shippingType",
                        o."shippingCourier", o."trackingNumber",
                        o.biteship_order_id, o.biteship_status, o.biteship_tracking_url,
                        o.biteship_price, o.biteship_history,
                        o."totalAmount", o."totalTpPoints",
                        COUNT(*) OVER()::int AS _total_count
                     FROM orders.orders o
                     WHERE ${whereClause}
                     ORDER BY o."createdAt" DESC
                     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
                    [...params, limit, offset]
                ),
                this.getStatusCounts(userId, lang),
            ]);

            const rows = ordersRes.rows || [];
            const totalItems = rows.length > 0 ? Number(rows[0]._total_count) || 0 : 0;
            const totalPages = Math.ceil(totalItems / limit) || 1;

            // Batch fetch order items in 1 query (zero N+1)
            const orderIds = rows.map((r: any) => r.id);
            const itemsMap = new Map<string, any[]>();
            if (orderIds.length > 0) {
                const itemsRes = await pool.query(
                    `SELECT id, "orderId", "productId", "productName", "productImageUrl",
                            qty, "unitPrice", "tpPoints", "totalPrice"
                     FROM orders.order_items
                     WHERE "orderId" = ANY($1::text[])`,
                    [orderIds]
                );
                for (const item of itemsRes.rows || []) {
                    const list = itemsMap.get(item.orderId) || [];
                    list.push({
                        id: item.id,
                        productId: item.productId,
                        productName: item.productName,
                        productImageUrl: item.productImageUrl || null,
                        qty: item.qty,
                        unitPrice: item.unitPrice,
                        tpPoints: item.tpPoints,
                        totalPrice: item.totalPrice,
                    });
                    itemsMap.set(item.orderId, list);
                }
            }

            const paginatedData = rows.map((order: any) => {
                const previewItems = itemsMap.get(order.id) || [];
                return {
                    id: order.id,
                    slug: order.slug || String(order.orderNumber || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
                    orderNumber: order.orderNumber,
                    createdAt: order.createdAt,
                    status: order.orderStatus,
                    paymentMethod: order.paymentMethod,
                    paymentStatus: order.paymentStatus,
                    dueDate: order.dueDate || null,
                    hsisPostingStatus: order.hsisPostingStatus || "PENDING",
                    hsisReceiptNo: order.hsisReceiptNo || null,
                    shippingType: order.shippingType,
                    shippingCourier: order.shippingCourier || (order.shippingType === 'PICKUP' ? 'Ambil Mandiri di Outlet BC3' : 'Pengiriman Lokal'),
                    trackingNumber: order.trackingNumber || null,
                    biteshipOrderId: order.biteship_order_id || null,
                    biteshipStatus: order.biteship_status || null,
                    biteshipTrackingUrl: order.biteship_tracking_url || null,
                    biteshipPrice: order.biteship_price != null ? Number(order.biteship_price) : null,
                    biteshipHistory: Array.isArray(order.biteship_history) ? order.biteship_history : [],
                    totalAmount: order.totalAmount,
                    totalPoints: order.totalTpPoints,
                    itemsCount: previewItems.length,
                    previewItems,
                };
            });

            return {
                data: paginatedData,
                meta: {
                    page,
                    limit,
                    totalItems,
                    totalPages,
                    countsPerStatus,
                },
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('orders.get_orders_failed', { message: error.message }, lang), 500);
        }
    },

    async getStatusCounts(userId: string, lang: SupportedLanguage = "id") {
        try {
            const res = await pool.query(
                `SELECT
                    COUNT(*)::int AS "ALL",
                    COUNT(*) FILTER (WHERE "orderStatus" IN ('PENDING_PAYMENT', 'PENDING'))::int AS "PENDING_PAYMENT",
                    COUNT(*) FILTER (WHERE "orderStatus" = 'WAITING_APPROVAL')::int AS "WAITING_APPROVAL",
                    COUNT(*) FILTER (WHERE "orderStatus" IN ('PROCESSING', 'PAID'))::int AS "PROCESSING",
                    COUNT(*) FILTER (WHERE "orderStatus" = 'READY_FOR_PICKUP')::int AS "READY_FOR_PICKUP",
                    COUNT(*) FILTER (WHERE "orderStatus" = 'SHIPPED')::int AS "SHIPPED",
                    COUNT(*) FILTER (WHERE "orderStatus" = 'DELIVERED')::int AS "DELIVERED",
                    COUNT(*) FILTER (WHERE "orderStatus" = 'COMPLETED')::int AS "COMPLETED",
                    COUNT(*) FILTER (WHERE "orderStatus" = 'REJECTED')::int AS "REJECTED",
                    COUNT(*) FILTER (WHERE "orderStatus" = 'CANCELLED')::int AS "CANCELLED"
                 FROM orders.orders
                 WHERE "userId" = $1`,
                [userId]
            );
            const row = res.rows[0] || {};
            return {
                ALL: Number(row.ALL) || 0,
                PENDING_PAYMENT: Number(row.PENDING_PAYMENT) || 0,
                WAITING_APPROVAL: Number(row.WAITING_APPROVAL) || 0,
                PROCESSING: Number(row.PROCESSING) || 0,
                READY_FOR_PICKUP: Number(row.READY_FOR_PICKUP) || 0,
                SHIPPED: Number(row.SHIPPED) || 0,
                DELIVERED: Number(row.DELIVERED) || 0,
                COMPLETED: Number(row.COMPLETED) || 0,
                REJECTED: Number(row.REJECTED) || 0,
                CANCELLED: Number(row.CANCELLED) || 0,
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('orders.get_orders_failed', { message: error.message }, lang), 500);
        }
    },

    async getOrderDetail(orderId: string, userId?: string, lang: SupportedLanguage = "id") {
        try {
            let order = await db.orm.orders.Order.where({ id: orderId }).first();
            if (!order) {
                order = await db.orm.orders.Order.where({ slug: orderId }).first();
            }
            if (!order) {
                order = await db.orm.orders.Order.where({ orderNumber: orderId }).first();
            }
            if (!order) {
                throw new AppError(t('orders.order_not_found', {}, lang), 404);
            }

            if (userId && order.userId !== userId) {
                throw new AppError(t('common.forbidden', {}, lang), 403);
            }

            const user = await db.orm.core_auth.User
                .where({ id: order.userId })
                .include('hniProfile')
                .include('addresses')
                .first();

            const items = await db.orm.orders.OrderItem
                .where({ orderId: order.id })
                .all();

            const creditProfile = order.paymentMethod === "B2B_CREDIT"
                ? await db.orm.b2b_credit.CreditProfile.where({ userId: order.userId }).first()
                : null;

            const primaryAddress = user?.addresses?.find(a => a.isPrimary) || user?.addresses?.[0];

            return {
                id: order.id,
                slug: order.slug || order.orderNumber.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
                orderNumber: order.orderNumber,
                createdAt: order.createdAt,
                updatedAt: order.updatedAt,
                status: order.orderStatus,
                rejectionReason: order.rejectionReason || null,
                cancellationReason: order.cancellationReason || null,

                customer: {
                    userId: order.userId,
                    fullName: user?.fullName || "Pelanggan",
                    email: user?.email || null,
                    phoneNumber: user?.phoneNumber || null,
                    hniMemberId: user?.hniProfile?.hniMemberId || null,
                    hniMemberName: user?.hniProfile?.hniMemberName || null,
                    isAgentPriceApplied: order.isAgentPriceApplied,
                },

                shipping: {
                    type: order.shippingType,
                    recipientName: order.recipientName || primaryAddress?.recipientName || user?.fullName || "Pelanggan",
                    recipientPhone: order.recipientPhone || primaryAddress?.phoneNumber || user?.phoneNumber || "-",
                    destinationAddress: order.shippingAddressText || primaryAddress?.fullAddress || "Pick Up Outlet BC HNI 3 Bukittinggi",
                    courierName: order.shippingCourier || (order.shippingType === 'PICKUP' ? 'Ambil Mandiri di Outlet BC3' : 'Pengiriman BC3'),
                    trackingNumber: order.trackingNumber || null,
                    shippingCost: order.shippingCost,
                    notes: order.notes || null,
                },

                payment: {
                    method: order.paymentMethod,
                    status: order.paymentStatus,
                    paidAt: order.paymentStatus === "PAID" ? order.updatedAt : null,
                    dueDate: order.dueDate || null,
                    vaNumber: null,
                    qrisPayload: null,
                    creditProfileId: creditProfile?.id || null,
                },

                hsisIntegration: {
                    status: order.hsisPostingStatus || "PENDING",
                    receiptNo: order.hsisReceiptNo || null,
                    postedAt: order.hsisPostedAt || null,
                    totalTpPoints: order.totalTpPoints,
                },

                items: items.map(item => ({
                    id: item.id,
                    productId: item.productId,
                    sku: item.sku || null,
                    productName: item.productName,
                    productImageUrl: item.productImageUrl || null,
                    qty: item.qty,
                    normalPrice: item.normalPrice || item.unitPrice,
                    unitPrice: item.unitPrice,
                    tpPoints: item.tpPoints,
                    totalPrice: item.totalPrice,
                    totalPoints: item.totalPoints || (item.tpPoints * item.qty),
                })),

                summary: {
                    subtotal: order.subtotal,
                    shippingCost: order.shippingCost,
                    voucherCode: order.voucherCode || null,
                    voucherDiscount: order.discountAmount,
                    totalAmount: order.totalAmount,
                    totalTpPoints: order.totalTpPoints,
                },

                actedByUserId: order.actedByUserId || null,
                actedByName: order.actedByName || null,
                actedBySignatureCode: order.actedBySignatureCode || null,

                timeline: [
                    {
                        status: "WAITING_APPROVAL",
                        title: "Pesanan Dibuat",
                        description: `Pesanan ${order.orderNumber} berhasil dibuat dengan metode ${order.paymentMethod}.`,
                        timestamp: order.createdAt,
                    },
                    ...(order.orderStatus === "PROCESSING" || order.orderStatus === "SHIPPED" || order.orderStatus === "COMPLETED" ? [{
                        status: "PROCESSING",
                        title: "Disetujui Toko & Sedang Dikemas",
                        description: order.actedByName
                            ? `Disetujui oleh ${order.actedByName}. Stok fisik tersedia dan paket sedang dikemas.`
                            : "Petugas toko menyetujui pesanan. Stok fisik tersedia dan paket sedang dikemas.",
                        timestamp: order.updatedAt,
                    }] : []),
                    ...(order.orderStatus === "SHIPPED" || order.orderStatus === "COMPLETED" ? [{
                        status: "SHIPPED",
                        title: "Sedang Dikirim / Siap Diambil",
                        description: order.actedByName
                            ? `Diproses oleh ${order.actedByName} — paket diserahkan ke pengiriman atau siap diambil di toko.`
                            : "Paket diserahkan ke pengiriman atau siap diambil di toko.",
                        timestamp: order.updatedAt,
                    }] : []),
                    ...(order.orderStatus === "COMPLETED" ? [{
                        status: "COMPLETED",
                        title: "Pesanan Selesai",
                        description: order.actedByName
                            ? `Diselesaikan oleh ${order.actedByName}. Paket telah diterima atau selesai diambil.`
                            : "Paket telah diterima atau selesai diambil.",
                        timestamp: order.updatedAt,
                    }] : []),
                    ...(order.orderStatus === "REJECTED" ? [{
                        status: "REJECTED",
                        title: "Pesanan Ditolak",
                        description: `${order.rejectionReason || "Pesanan ditolak oleh toko."}${order.actedByName ? ` (Oleh: ${order.actedByName})` : ""}`,
                        timestamp: order.updatedAt,
                    }] : []),
                    ...(order.orderStatus === "CANCELLED" ? [{
                        status: "CANCELLED",
                        title: "Pesanan Dibatalkan",
                        description: order.cancellationReason || "Dibatalkan oleh pelanggan.",
                        timestamp: order.updatedAt,
                    }] : []),
                ],
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('orders.get_orders_failed', { message: error.message }, lang), 500);
        }
    },

    async cancelOrder(orderId: string, userId: string, payload: CancelOrderBody, lang: SupportedLanguage = "id") {
        try {
            const order = await db.orm.orders.Order.where({ id: orderId }).first();
            if (!order) {
                throw new AppError(t('orders.order_not_found', {}, lang), 404);
            }

            if (order.userId !== userId) {
                throw new AppError(t('common.forbidden', {}, lang), 403);
            }

            // Boleh dibatalkan saat PENDING_PAYMENT, WAITING_APPROVAL, atau PROCESSING (maksimal 1 jam setelah order dibuat, dan belum READY_FOR_PICKUP/SHIPPED/COMPLETED)
            const cancellableStatuses = new Set(["PENDING_PAYMENT", "WAITING_APPROVAL", "PROCESSING"]);
            if (!cancellableStatuses.has(order.orderStatus)) {
                throw new AppError(t('orders.cannot_cancel', {}, lang), 400);
            }

            if (order.orderStatus === "PROCESSING" || order.paymentStatus === "PAID") {
                const createdMs = new Date(order.createdAt).getTime();
                const oneHourMs = 60 * 60 * 1000;
                if (Number.isFinite(createdMs) && Date.now() - createdMs > oneHourMs) {
                    throw new AppError(
                        lang === "en"
                            ? "Orders in processing can only be cancelled within 1 hour of creation."
                            : "Pesanan yang sedang dikemas hanya dapat dibatalkan maksimal 1 jam setelah pemesanan.",
                        400
                    );
                }
            }

            const isPaidOrder = order.paymentStatus === "PAID";
            if (isPaidOrder && (!payload.refundBankName?.trim() || !payload.refundAccountNumber?.trim() || !payload.refundAccountName?.trim())) {
                throw new AppError(
                    lang === "en"
                        ? "Please provide bank/e-wallet details for refund."
                        : "Pesanan sudah lunas. Wajib mengisi tujuan Bank/E-Wallet, Nomor Rekening, dan Atas Nama untuk pengembalian dana.",
                    400
                );
            }

            let creditRestored = false;
            let restoredAmount = 0;

            // Restore Kasbon B2B jika digunakan
            if (order.paymentMethod === "B2B_CREDIT" && order.paymentStatus === "TEMPO_ACTIVE") {
                const creditProfile = await db.orm.b2b_credit.CreditProfile.where({ userId }).first();
                if (creditProfile) {
                    const newCurrentBalance = creditProfile.currentBalance + order.totalAmount;
                    const newUsedBalance = Math.max(0, creditProfile.usedBalance - order.totalAmount);

                    await db.orm.b2b_credit.CreditProfile
                        .where({ id: creditProfile.id })
                        .update({
                            currentBalance: newCurrentBalance,
                            usedBalance: newUsedBalance,
                        });

                    await db.orm.b2b_credit.CreditLedgerEntry.create({
                        creditProfileId: creditProfile.id,
                        type: "ADJUSTMENT",
                        amount: order.totalAmount,
                        runningBalance: newUsedBalance,
                        referenceNo: order.orderNumber,
                        description: `Pembatalan Pesanan User (${order.orderNumber}): ${payload.reason || "Pembatalan oleh pelanggan"}`,
                    });

                    creditRestored = true;
                    restoredAmount = order.totalAmount;
                }
            }

            // Restore product stock
            const items = await db.orm.orders.OrderItem.where({ orderId: order.id }).all();
            for (const item of items) {
                const product = await db.orm.products.Product.where({ id: item.productId }).first();
                if (product) {
                    await db.orm.products.Product
                        .where({ id: product.id })
                        .update({ stock: product.stock + item.qty });
                }
            }

            // Update order status
            const nextPaymentStatus = creditRestored
                ? "REFUNDED"
                : isPaidOrder
                  ? "REFUND_PENDING"
                  : order.paymentStatus;

            await db.orm.orders.Order
                .where({ id: order.id })
                .update({
                    orderStatus: "CANCELLED",
                    cancellationReason: payload.reason || "Pembatalan oleh pelanggan",
                    paymentStatus: nextPaymentStatus,
                });

            if (isPaidOrder) {
                await pool.query(
                    `UPDATE orders.orders
                     SET refund_bank_name = $1,
                         refund_account_number = $2,
                         refund_account_name = $3
                     WHERE id = $4`,
                    [
                        payload.refundBankName?.trim() || null,
                        payload.refundAccountNumber?.trim() || null,
                        payload.refundAccountName?.trim() || null,
                        order.id,
                    ]
                );
            }

            await notificationsService.createNotification({
                userId,
                title: "Pesanan Dibatalkan",
                message: `Pesanan ${order.orderNumber} telah dibatalkan: ${payload.reason || "Dibatalkan oleh pelanggan"}.`,
                category: "ORDER_STATUS",
                referenceId: order.id,
            });

            return {
                id: order.id,
                slug: order.slug || order.orderNumber.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
                orderNumber: order.orderNumber,
                status: "CANCELLED",
                cancelledAt: new Date().toISOString(),
                cancellationReason: payload.reason || "Pembatalan oleh pelanggan",
                creditRestored,
                restoredAmount,
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('orders.cancel_failed', { message: error.message }, lang), 500);
        }
    },

    async confirmDelivered(orderId: string, userId: string, lang: SupportedLanguage = "id") {
        try {
            const order = await db.orm.orders.Order.where({ id: orderId }).first();
            if (!order) {
                throw new AppError(t('orders.order_not_found', {}, lang), 404);
            }

            if (order.userId !== userId) {
                throw new AppError(t('common.forbidden', {}, lang), 403);
            }

            const confirmableStatuses = ["SHIPPED", "DELIVERED", "READY_FOR_PICKUP"];
            if (!confirmableStatuses.includes(String(order.orderStatus || "").toUpperCase())) {
                throw new AppError(t('orders.cannot_confirm_delivered', {}, lang), 400);
            }

            await db.orm.orders.Order
                .where({ id: order.id })
                .update({
                    orderStatus: "COMPLETED",
                });

            paymentEvents.emitOrderUpdated({
                orderId: order.id,
                slug: order.slug,
                orderNumber: order.orderNumber,
                paymentStatus: order.paymentStatus,
                orderStatus: "COMPLETED",
                updatedAt: new Date().toISOString(),
            });

            await notificationsService.createNotification({
                userId,
                title: "Pesanan Selesai",
                message: `Pesanan ${order.orderNumber} telah dikonfirmasi selesai. Terima kasih telah berbelanja di BC HNI 3 Bukittinggi!`,
                category: "ORDER_STATUS",
                referenceId: order.id,
            });

            return {
                id: order.id,
                slug: order.slug || order.orderNumber.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
                orderNumber: order.orderNumber,
                status: "COMPLETED",
                completedAt: new Date().toISOString(),
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('orders.confirm_delivered_failed', { message: error.message }, lang), 500);
        }
    },

    async confirmRefundReceived(orderId: string, userId: string) {
        const orderRes = await pool.query(
            `SELECT id, "userId", "orderNumber", "paymentStatus" FROM orders.orders WHERE id = $1 LIMIT 1`,
            [orderId]
        );
        if (orderRes.rows.length === 0) throw new AppError('Pesanan tidak ditemukan.', 404);
        const order = orderRes.rows[0];
        if (order.userId !== userId) throw new AppError('Anda tidak berhak mengakses pesanan ini.', 403);
        if (String(order.paymentStatus || '').toUpperCase() !== 'REFUNDED') {
            throw new AppError('Status pengembalian dana belum ditandai REFUNDED oleh toko.', 400);
        }

        await pool.query(
            `UPDATE orders.orders
             SET refund_confirmed_by_user = TRUE, refund_confirmed_at = NOW(), "updatedAt" = NOW()
             WHERE id = $1`,
            [order.id]
        );

        return {
            id: order.id,
            orderNumber: order.orderNumber,
            refundConfirmedByUser: true,
            refundConfirmedAt: new Date().toISOString(),
        };
    }

};
