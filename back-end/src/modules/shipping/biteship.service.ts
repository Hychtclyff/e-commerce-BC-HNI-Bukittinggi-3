import axios from "axios";
import { or } from "@prisma/orm-postgres/orm-client";
import { db, pool } from "@/prisma/db";
import { env } from "@/config/env";
import { AppError } from "@/utils/AppError";
import { paymentEvents } from "../payments/paymentEvents";
import { notificationsService } from "../notifications/notifications.service";
import { logStoreActivity } from "@/utils/auditLog";
import { adminService } from "../admin/admin.service";
import { whatsappService } from "@/services/whatsapp.service";
import { restoreOrderItemsStock, restoreVoucherQuotaByCode } from "@/utils/stockSync";

const BITESHIP_BASE_URL = "https://api.biteship.com/v1";

// Short 60s cache for identical (postal, weight, couriers) rate queries
const ratesCache = new Map<string, { expiresAt: number; data: any }>();

async function getBiteshipHeaders() {
  const apiKey = await adminService.getConfigValue(
    "BITESHIP_API_KEY",
    env.BITESHIP_API_KEY || process.env.BITESHIP_API_KEY || ""
  );
  if (!apiKey) {
    throw new AppError(
      "BITESHIP_API_KEY belum dikonfigurasi pada Admin Panel / environment server.",
      503
    );
  }
  return {
    Authorization: apiKey,
    "Content-Type": "application/json",
  };
}

async function getOriginPostalCode(): Promise<number> {
  const val = await adminService.getConfigValue(
    "STORE_ORIGIN_POSTAL_CODE",
    env.STORE_ORIGIN_POSTAL_CODE || "26111"
  );
  return Number(val) || 26111;
}

export interface BiteshipRatesInput {
  destinationPostalCode?: string | number;
  destinationLatitude?: number;
  destinationLongitude?: number;
  couriers?: string;
  items: Array<{
    productId?: string;
    sku?: string;
    name?: string;
    qty?: number;
    weightGrams?: number;
    value?: number;
  }>;
}

export const biteshipService = {
  /**
   * GET https://api.biteship.com/v1/couriers
   */
  async getCouriers() {
    const headers = await getBiteshipHeaders();
    try {
      const res = await axios.get(`${BITESHIP_BASE_URL}/couriers`, {
        headers,
        timeout: 10000,
      });
      return res.data?.couriers || [];
    } catch (err: any) {
      const status = err?.response?.status || 502;
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        "Gagal mengambil daftar kurir dari Biteship.";
      throw new AppError(msg, status);
    }
  },

  /**
   * POST https://api.biteship.com/v1/rates/couriers
   */
  async getRates(input: BiteshipRatesInput) {
    const headers = await getBiteshipHeaders();
    const originPostalCode = await getOriginPostalCode();
    const destPostalCode = input.destinationPostalCode
      ? Number(String(input.destinationPostalCode).replace(/\D/g, ""))
      : undefined;

    if (!destPostalCode && (input.destinationLatitude == null || input.destinationLongitude == null)) {
      throw new AppError(
        "Kode pos tujuan atau koordinat GPS tujuan wajib diisi untuk cek ongkir Biteship.",
        400
      );
    }

    const itemsPayload: Array<{
      name: string;
      value: number;
      weight: number;
      quantity: number;
    }> = [];

    for (const item of input.items || []) {
      let unitWeight = Number(item.weightGrams || 0);
      let unitValue = Number(item.value || 0);
      let itemName = String(item.name || "Produk Tijarah");

      if ((unitWeight <= 0 || unitValue <= 0) && (item.productId || item.sku)) {
        const product = await db.orm.products.Product
          .where((p) => {
            if (item.productId && item.sku) {
              return or(p.id.eq(item.productId), p.sku.eq(item.sku));
            }
            if (item.productId) {
              return p.id.eq(item.productId);
            }
            return p.sku.eq(item.sku!);
          })
          .select("name", "normalPrice", "agentPrice", "weightGrams")
          .first()
          .catch(() => null);
        if (product) {
          itemName = product.name || itemName;
          if (unitWeight <= 0) {
            unitWeight = Number(product.weightGrams || 250);
          }
          if (unitValue <= 0) {
            unitValue = Number(product.normalPrice || product.agentPrice || 50000);
          }
        }
      }

      itemsPayload.push({
        name: itemName,
        value: Math.max(1000, Math.round(unitValue || 50000)),
        weight: Math.max(100, Math.round(unitWeight || 250)),
        quantity: Math.max(1, Number(item.qty || 1)),
      });
    }

    if (itemsPayload.length === 0) {
      itemsPayload.push({
        name: "Paket Tijarah BC3",
        value: 100000,
        weight: 1000,
        quantity: 1,
      });
    }

    const totalWeightGrams = itemsPayload.reduce(
      (sum, it) => sum + it.weight * it.quantity,
      0
    );
    const totalValue = itemsPayload.reduce(
      (sum, it) => sum + it.value * it.quantity,
      0
    );
    const allowedCouriersConfig = await adminService.getConfigValue(
      "BITESHIP_ALLOWED_COURIERS",
      "sicepat,gosend"
    );
    const couriersStr = input.couriers || allowedCouriersConfig || "sicepat,gosend";
    const cacheKey = `${originPostalCode}:${destPostalCode || ""}:${input.destinationLatitude || ""}:${input.destinationLongitude || ""}:${totalWeightGrams}:${totalValue}:${couriersStr}`;
    const cached = ratesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const requestBody: Record<string, any> = {
      origin_postal_code: originPostalCode,
      couriers: couriersStr,
      items: itemsPayload,
    };

    if (destPostalCode) {
      requestBody.destination_postal_code = destPostalCode;
    }
    if (input.destinationLatitude != null && input.destinationLongitude != null) {
      requestBody.destination_latitude = Number(input.destinationLatitude);
      requestBody.destination_longitude = Number(input.destinationLongitude);
    }

    try {
      const res = await axios.post(`${BITESHIP_BASE_URL}/rates/couriers`, requestBody, {
        headers,
        timeout: 12000,
      });
      const pricing = Array.isArray(res.data?.pricing) ? res.data.pricing : [];
      const result = {
        originPostalCode,
        destinationPostalCode: destPostalCode || null,
        totalWeightGrams,
        rates: pricing.map((p: any) => ({
          id: `BITESHIP_${String(p.courier_code || "").toUpperCase()}_${String(p.courier_service_code || "").toUpperCase()}`,
          courierCode: String(p.courier_code || "").toLowerCase(),
          courierName: String(p.courier_name || p.company || p.courier_code || ""),
          serviceCode: String(p.courier_service_code || "").toLowerCase(),
          serviceName: String(p.courier_service_name || p.type || ""),
          description: String(p.description || `${p.courier_name} ${p.courier_service_name}`),
          price: Number(p.price || 0),
          duration: String(p.duration || p.shipment_duration_range || "2-4 Hari"),
        })),
      };
      ratesCache.set(cacheKey, { expiresAt: Date.now() + 60_000, data: result });
      return result;
    } catch (err: any) {
      const status = err?.response?.status || 502;
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        "Gagal menghitung ongkir dari Biteship.";
      throw new AppError(msg, status);
    }
  },

  /**
   * Resolves the authoritative live price for a BITESHIP_<COURIER>_<SERVICE> ID
   * during /checkout/calculate and /checkout/process.
   */
  async resolveLiveRatePrice(params: {
    shippingCourier: string;
    destinationPostalCode?: string | number;
    items: BiteshipRatesInput["items"];
    fallbackCost: number;
  }): Promise<number> {
    const code = String(params.shippingCourier || "").trim();
    if (!code.startsWith("BITESHIP_") || !params.destinationPostalCode) {
      return Math.max(0, Number(params.fallbackCost) || 0);
    }
    // Parse BITESHIP_<COURIER>_<SERVICE...>
    const parts = code.split("_");
    const courierCode = (parts[1] || "").toLowerCase();
    const serviceCode = parts.slice(2).join("_").toLowerCase();

    try {
      const rateRes = await this.getRates({
        destinationPostalCode: params.destinationPostalCode,
        couriers: courierCode || undefined,
        items: params.items,
      });
      const matched =
        rateRes.rates.find((r: any) => r.id === code) ||
        rateRes.rates.find(
          (r: any) => r.courierCode === courierCode && r.serviceCode === serviceCode
        ) ||
        rateRes.rates.find((r: any) => r.courierCode === courierCode);
      if (matched && Number(matched.price) > 0) {
        return Number(matched.price);
      }
    } catch {
      // Fallback safely if Biteship API is unreachable
    }
    return Math.max(0, Number(params.fallbackCost) || 0);
  },

  /**
   * POST https://api.biteship.com/v1/orders (Buat Resi & Request Pickup)
   */
  async createShipmentOrder(
    orderId: string,
    payload: {
      courierCompany?: string;
      courierType?: string;
      courierName?: string;
      trackingNumber?: string;
      notes?: string;
      useBiteship?: boolean;
    },
    actor?: { userId?: string; fullName?: string }
  ) {
    const order = await db.orm.orders.Order
      .where({ id: orderId })
      .include("items")
      .first();
    if (!order) {
      throw new AppError("Pesanan tidak ditemukan.", 404);
    }

    if (
      order.paymentStatus !== "PAID" &&
      order.paymentStatus !== "ON_CREDIT" &&
      order.orderStatus !== "PROCESSING"
    ) {
      throw new AppError(
        "Pesanan harus berstatus PAID atau PROCESSING sebelum membuat resi pengiriman.",
        400
      );
    }

    const user = order.userId
      ? await db.orm.core_auth.User
          .where({ id: order.userId })
          .select("fullName", "phoneNumber", "email")
          .first()
          .catch(() => null)
      : null;

    const orderItems = order.items || [];

    const shouldUseBiteship =
      payload.useBiteship === true ||
      Boolean(payload.courierCompany && payload.courierType) ||
      String(order.shippingCourier || "").startsWith("BITESHIP_");

    let parsedCompany = payload.courierCompany;
    let parsedType = payload.courierType;
    if ((!parsedCompany || !parsedType) && String(order.shippingCourier || "").startsWith("BITESHIP_")) {
      const parts = String(order.shippingCourier).split("_");
      parsedCompany = parsedCompany || (parts[1] || "jne").toLowerCase();
      parsedType = parsedType || (parts.slice(2).join("_") || "reg").toLowerCase();
    }

    let waybillId = String(payload.trackingNumber || "").trim();
    let biteshipOrderId: string | null = null;
    let biteshipStatus: string | null = null;
    let biteshipTrackingUrl: string | null = null;
    let biteshipPrice: number | null = null;
    let finalCourierName = String(payload.courierName || parsedCompany || order.shippingCourier || "Kurir Toko").trim();

    if (shouldUseBiteship) {
      const headers = await getBiteshipHeaders();
      const courierCompany = String(parsedCompany || "jne").toLowerCase();
      const courierType = String(parsedType || "reg").toLowerCase();
      const originPostal = await getOriginPostalCode();

      const addrText = String(order.shippingAddressText || "");
      const postalMatch = addrText.match(/\b(\d{5})\b/);
      const destPostal = postalMatch ? Number(postalMatch[1]) : originPostal;

      const biteshipItems =
        orderItems.length > 0
          ? orderItems.map((it) => ({
              name: String(it.productName || "Produk Herbal HNI"),
              value: Math.max(1000, Number(it.unitPrice || 50000)),
              weight: 250,
              quantity: Math.max(1, Number(it.qty || 1)),
            }))
          : [
              {
                name: `Pesanan ${order.orderNumber}`,
                value: Math.max(1000, Number(order.totalAmount || 50000)),
                weight: 500,
                quantity: 1,
              },
            ];

      const [storeSettings, contactSettings] = await Promise.all([
        db.orm.store.StoreSettings.where({ id: "default" }).first().catch(() => null),
        db.orm.store.ContactSettings.first().catch(() => null),
      ]);
      const storeName = contactSettings?.storeName || storeSettings?.storeName;
      const storePhone = contactSettings?.phone || contactSettings?.whatsapp;
      const storeAddress = contactSettings?.address;

      try {
        const res = await axios.post(
          `${BITESHIP_BASE_URL}/orders`,
          {
            shipper_contact_name: storeName || "BC HNI 3 Bukittinggi",
            shipper_contact_phone: storePhone || "081267000003",
            shipper_organization: "Tijarah BC HNI 3 Bukittinggi",
            origin_contact_name: storeName || "Gudang BC HNI 3 Bukittinggi",
            origin_contact_phone: storePhone || "081267000003",
            origin_address: storeAddress || "Jl. Raya Bukittinggi - Payakumbuh KM 4, Bukittinggi",
            origin_postal_code: originPostal,
            destination_contact_name: order.recipientName || user?.fullName || "Pelanggan",
            destination_contact_phone: order.recipientPhone || user?.phoneNumber || "08123456789",
            destination_address: addrText || "Alamat Pengiriman Pelanggan",
            destination_postal_code: destPostal,
            courier_company: courierCompany,
            courier_type: courierType,
            delivery_type: "now",
            order_note: payload.notes || `Order #${order.orderNumber}`,
            items: biteshipItems,
          },
          { headers, timeout: 15000 }
        );

        const bOrder = res.data || {};
        biteshipOrderId = bOrder.id ? String(bOrder.id) : null;
        biteshipStatus = bOrder.status ? String(bOrder.status) : "confirmed";
        biteshipTrackingUrl = bOrder.courier?.link ? String(bOrder.courier.link) : null;
        biteshipPrice = bOrder.price != null ? Number(bOrder.price) : null;
        waybillId = String(
          bOrder.courier?.waybill_id ||
            bOrder.courier?.tracking_id ||
            waybillId ||
            biteshipOrderId ||
            ""
        ).trim();
        finalCourierName = `${courierCompany.toUpperCase()} (${courierType.toUpperCase()})`;
      } catch (err: any) {
        const status = err?.response?.status || 502;
        const msg =
          err?.response?.data?.error ||
          err?.response?.data?.message ||
          err?.message ||
          "Gagal membuat resi & request pickup ke Biteship.";
        throw new AppError(msg, status);
      }
    }

    if (!waybillId) {
      throw new AppError("Nomor resi / waybill_id wajib diisi.", 400);
    }

    const initialHistoryEntry = JSON.stringify([
      {
        status: biteshipStatus || "shipped",
        note: `Resi dibuat (${finalCourierName}: ${waybillId})`,
        timestamp: new Date().toISOString(),
      },
    ]);

    await pool.query(
      `UPDATE orders.orders
       SET "orderStatus" = 'SHIPPED',
           "shippingCourier" = $1,
           "trackingNumber" = $2,
           biteship_order_id = COALESCE($3, biteship_order_id),
           biteship_status = COALESCE($4, biteship_status),
           biteship_tracking_url = COALESCE($5, biteship_tracking_url),
           biteship_price = COALESCE($6, biteship_price),
           biteship_history = COALESCE(biteship_history, '[]'::jsonb) || $7::jsonb,
           "updatedAt" = NOW()
       WHERE id = $8`,
      [
        finalCourierName,
        waybillId,
        biteshipOrderId,
        biteshipStatus,
        biteshipTrackingUrl,
        biteshipPrice,
        initialHistoryEntry,
        orderId,
      ]
    );

    paymentEvents.emitOrderUpdated({
      orderId,
      slug: order.slug,
      orderNumber: order.orderNumber,
      paymentStatus: order.paymentStatus,
      orderStatus: "SHIPPED",
      biteshipStatus,
      trackingNumber: waybillId,
      updatedAt: new Date().toISOString(),
    });

    await logStoreActivity({
      actorId: actor?.userId || "STAFF",
      actorEmail: actor?.fullName || "Staff",
      actorRole: "STAFF",
      action: shouldUseBiteship ? "BITESHIP_CREATE_ORDER" : "SHIP_ORDER",
      module: "ORDERS",
      entityId: orderId,
      summary: `Mengirimkan pesanan ${order.orderNumber} via ${finalCourierName} (Resi: ${waybillId})`,
    });

    if (order.userId) {
      await notificationsService.createNotification({
        userId: order.userId,
        title: "Pesanan Dikirim",
        message: `Pesanan #${order.orderNumber} telah dikirim via ${finalCourierName} dengan nomor resi ${waybillId}.`,
        category: "ORDER_STATUS",
        referenceId: orderId,
      });
    }

    return {
      orderId,
      orderNumber: order.orderNumber,
      orderStatus: "SHIPPED",
      courierName: finalCourierName,
      trackingNumber: waybillId,
      waybillId,
      biteshipOrderId,
      biteshipStatus,
      biteshipTrackingUrl,
      biteshipPrice,
    };
  },

  /**
   * GET /api/v1/shipping/orders/:id/tracking
   */
  async getOrderTracking(orderId: string) {
    const order = await db.orm.orders.Order
      .where((o) => or(o.id.eq(orderId), o.orderNumber.eq(orderId), o.slug.eq(orderId)))
      .select(
        "id",
        "orderNumber",
        "orderStatus",
        "shippingCourier",
        "trackingNumber",
        "biteshipOrderId",
        "biteshipStatus",
        "biteshipTrackingUrl",
        "biteshipPrice",
        "biteshipHistory"
      )
      .first();
    if (!order) {
      throw new AppError("Pesanan tidak ditemukan.", 404);
    }
    let liveHistory: any[] = Array.isArray(order.biteshipHistory) ? order.biteshipHistory : [];
    let liveStatus: string | null = order.biteshipStatus || null;
    let trackingUrl = order.biteshipTrackingUrl || null;

    let liveWaybill = order.trackingNumber || null;
    let nextOrderStatus = order.orderStatus;

    if (order.biteshipOrderId) {
      try {
        const headers = await getBiteshipHeaders();
        const res = await axios.get(
          `${BITESHIP_BASE_URL}/orders/${encodeURIComponent(order.biteshipOrderId)}`,
          { headers, timeout: 8000 }
        );
        const bOrder = res.data || {};
        if (bOrder.status) liveStatus = String(bOrder.status);
        if (bOrder.courier?.waybill_id) liveWaybill = String(bOrder.courier.waybill_id);
        if (bOrder.courier?.link) trackingUrl = String(bOrder.courier.link);
        if (Array.isArray(bOrder.courier?.history) && bOrder.courier.history.length > 0) {
          liveHistory = bOrder.courier.history.map((h: any) => ({
            status: h.status || liveStatus,
            note: h.note || h.service_type || "",
            updatedAt: h.updated_at || h.created_at || new Date().toISOString(),
          }));
        }

        const lowerStatus = String(liveStatus || "").toLowerCase();
        if (lowerStatus === "delivered" && nextOrderStatus === "SHIPPED") {
          nextOrderStatus = "DELIVERED";
        }

        if (
          liveStatus !== order.biteshipStatus ||
          liveWaybill !== order.trackingNumber ||
          trackingUrl !== order.biteshipTrackingUrl ||
          nextOrderStatus !== order.orderStatus
        ) {
          await db.orm.orders.Order
            .where({ id: order.id })
            .update({
              biteshipStatus: liveStatus as any,
              ...(liveWaybill != null ? { trackingNumber: liveWaybill } : {}),
              ...(trackingUrl != null ? { biteshipTrackingUrl: trackingUrl } : {}),
              biteshipHistory: liveHistory,
              orderStatus: nextOrderStatus,
            });
        }
      } catch {
        // Return stored history cleanly if Biteship API times out
      }
    }

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderStatus: nextOrderStatus,
      shippingCourier: order.shippingCourier,
      trackingNumber: liveWaybill,
      biteshipOrderId: order.biteshipOrderId,
      biteshipStatus: liveStatus,
      biteshipTrackingUrl: trackingUrl,
      biteshipPrice: order.biteshipPrice != null ? Number(order.biteshipPrice) : null,
      history: liveHistory,
    };
  },

  async listBiteshipOrders() {
    const orders = await db.orm.orders.Order
      .where((o) => o.biteshipOrderId.isNotNull())
      .select(
        "id",
        "orderNumber",
        "orderStatus",
        "shippingCourier",
        "trackingNumber",
        "biteshipOrderId",
        "biteshipStatus",
        "biteshipTrackingUrl",
        "biteshipPrice",
        "createdAt",
        "updatedAt"
      )
      .orderBy((o) => o.updatedAt.desc())
      .limit(100)
      .all();
    return orders.map((o) => ({
      ...o,
      biteshipPrice: o.biteshipPrice != null ? Number(o.biteshipPrice) : null,
    }));
  },

  /**
   * POST /api/v1/webhooks/biteship (Webhook Status & Price Update Real-Time)
   */
  async handleWebhook(payload: any) {
    // Biteship ping / verification check
    if (!payload || (!payload.order_id && !payload.courier_waybill_id && !payload.status && !payload.event)) {
      return { ok: true, message: "Biteship webhook active" };
    }

    const biteshipOrderId = payload.order_id ? String(payload.order_id).trim() : null;
    const waybillId = payload.courier_waybill_id
      ? String(payload.courier_waybill_id).trim()
      : payload.waybill_id
      ? String(payload.waybill_id).trim()
      : null;
    const rawStatus = String(payload.status || "").trim().toLowerCase();
    const trackingUrl = payload.courier_link ? String(payload.courier_link).trim() : null;
    const adjustedPrice =
      payload.price != null
        ? Number(payload.price)
        : payload.courier_price != null
        ? Number(payload.courier_price)
        : null;

    const order =
      biteshipOrderId || waybillId
        ? await db.orm.orders.Order
            .where((o) => {
              if (biteshipOrderId && waybillId) {
                return or(
                  o.biteshipOrderId.eq(biteshipOrderId as any),
                  o.trackingNumber.eq(waybillId)
                );
              }
              if (biteshipOrderId) {
                return o.biteshipOrderId.eq(biteshipOrderId as any);
              }
              return o.trackingNumber.eq(waybillId!);
            })
            .select(
              "id",
              "userId",
              "orderNumber",
              "slug",
              "orderStatus",
              "paymentStatus",
              "paymentMethod",
              "totalAmount",
              "shippingCost",
              "recipientPhone",
              "recipientName"
            )
            .first()
        : null;

    if (!order) {
      return {
        ok: true,
        matched: false,
        message: "Order tidak ditemukan untuk webhook Biteship ini.",
      };
    }
    let nextOrderStatus = order.orderStatus;
    if (["confirmed", "allocated", "picking_up", "picked", "dropping_off", "on_hold", "return_in_transit"].includes(rawStatus)) {
      nextOrderStatus = "SHIPPED";
    } else if (rawStatus === "delivered") {
      nextOrderStatus = "DELIVERED";
    } else if (["cancelled", "rejected", "disposed", "returned", "courier_not_found", "schedule_failed"].includes(rawStatus)) {
      nextOrderStatus = "CANCELLED";
    }

    const noteParts: string[] = [];
    if (rawStatus) noteParts.push(`Status Biteship: ${rawStatus}`);
    if (payload.note) noteParts.push(String(payload.note));
    if (adjustedPrice != null && adjustedPrice !== Number(order.shippingCost || 0)) {
      noteParts.push(`Penyesuaian ongkir kurir: Rp ${adjustedPrice.toLocaleString("id-ID")}`);
    }

    const historyEntry = JSON.stringify([
      {
        status: rawStatus || String(payload.event || "updated"),
        note: noteParts.join(" — ") || "Update dari webhook Biteship",
        timestamp: payload.updated_at || new Date().toISOString(),
      },
    ]);

    await pool.query(
      `UPDATE orders.orders
       SET "orderStatus" = $1,
           biteship_status = COALESCE(NULLIF($2, ''), biteship_status),
           "trackingNumber" = COALESCE($3, "trackingNumber"),
           biteship_tracking_url = COALESCE($4, biteship_tracking_url),
           biteship_price = COALESCE($5, biteship_price),
           biteship_history = COALESCE(biteship_history, '[]'::jsonb) || $6::jsonb,
           "updatedAt" = NOW()
       WHERE id = $7`,
      [
        nextOrderStatus,
        rawStatus,
        waybillId,
        trackingUrl,
        adjustedPrice,
        historyEntry,
        order.id,
      ]
    );

    if (nextOrderStatus === "CANCELLED" && order.orderStatus !== "CANCELLED" && order.orderStatus !== "REJECTED") {
      await restoreOrderItemsStock(order.id);
      await restoreVoucherQuotaByCode((order as any).voucherCode);
      if (order.paymentMethod === "B2B_CREDIT" && order.paymentStatus === "TEMPO_ACTIVE" && order.userId) {
        const cp = await db.orm.b2b_credit.CreditProfile.where({ userId: order.userId }).first();
        if (cp) {
          const newCurrentBalance = Number(cp.currentBalance || 0) + Number(order.totalAmount || 0);
          const newUsedBalance = Math.max(0, Number(cp.usedBalance || 0) - Number(order.totalAmount || 0));
          await db.orm.b2b_credit.CreditProfile.where({ id: cp.id }).update({
            currentBalance: newCurrentBalance,
            usedBalance: newUsedBalance,
          });
          await db.orm.b2b_credit.CreditLedgerEntry.create({
            creditProfileId: cp.id,
            type: "ADJUSTMENT",
            amount: Number(order.totalAmount || 0),
            runningBalance: newUsedBalance,
            referenceNo: order.orderNumber,
            description: `Pembatalan pengiriman Biteship (${order.orderNumber}): ${rawStatus}`,
          });
        }
      }
    }

    paymentEvents.emitOrderUpdated({
      orderId: order.id,
      slug: order.slug,
      orderNumber: order.orderNumber,
      paymentStatus: order.paymentStatus,
      orderStatus: nextOrderStatus,
      biteshipStatus: rawStatus || null,
      trackingNumber: waybillId,
      updatedAt: new Date().toISOString(),
    });

    if (order.userId && (nextOrderStatus !== order.orderStatus || rawStatus)) {
      const statusText =
        nextOrderStatus === "DELIVERED"
          ? "telah tiba di tujuan. Silakan konfirmasi pesanan selesai."
          : nextOrderStatus === "CANCELLED"
          ? "dibatalkan oleh kurir."
          : `diperbarui oleh kurir (${rawStatus || payload.event}).`;
      await notificationsService
        .createNotification({
          userId: order.userId,
          title: `Update Pengiriman #${order.orderNumber}`,
          message: `Paket untuk pesanan #${order.orderNumber} ${statusText}`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        })
        .catch(() => {});

      // FR-12: Notifikasi WA ke Customer saat paket DELIVERED
      if (nextOrderStatus === "DELIVERED" && order.orderStatus !== "DELIVERED") {
        void whatsappService.notifyCustomerOrderCompleted({
          customerPhone: order.recipientPhone || null,
          customerName: order.recipientName || "Pelanggan",
          orderNumber: order.orderNumber,
          slug: order.slug || null,
        });
      }
    }

    return {
      ok: true,
      matched: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      biteshipStatus: rawStatus,
      biteshipPrice: adjustedPrice,
      orderStatus: nextOrderStatus,
    };
  },

  /**
   * Simulasi / Dummy Trigger update status Biteship untuk testing & QA (#BUG-26EFACB8)
   */
  async simulateStatusUpdate(orderId: string, targetStatus?: string) {
    if (env.NODE_ENV === "production") {
      throw new AppError("Simulasi Biteship hanya tersedia di mode non-production.", 403);
    }

    const order = await db.orm.orders.Order
      .where((o) => or(o.id.eq(orderId), o.orderNumber.eq(orderId), o.slug.eq(orderId)))
      .select("id", "orderNumber", "trackingNumber", "biteshipOrderId", "biteshipStatus")
      .first();
    if (!order) {
      throw new AppError("Pesanan tidak ditemukan.", 404);
    }
    const sequence = ["confirmed", "allocated", "picking_up", "picked", "dropping_off", "delivered"];
    const current = String(order.biteshipStatus || "").toLowerCase();
    const curIdx = sequence.indexOf(current);
    const nextStatus =
      targetStatus && targetStatus.trim()
        ? targetStatus.trim().toLowerCase()
        : curIdx >= 0 && curIdx < sequence.length - 1
          ? sequence[curIdx + 1]
          : curIdx === sequence.length - 1
            ? "delivered"
            : "confirmed";

    let bsOrderId: string | null = order.biteshipOrderId;
    let waybill = order.trackingNumber;
    if (!bsOrderId && !waybill) {
      bsOrderId = `SIM-BS-${order.id.slice(0, 8).toUpperCase()}`;
      waybill = `SIM-RESI-${Date.now().toString().slice(-6)}`;
      await db.orm.orders.Order
        .where({ id: order.id })
        .update({
          biteshipOrderId: bsOrderId as any,
          trackingNumber: waybill,
        });
    }

    return this.handleWebhook({
      event: "order.status",
      order_id: bsOrderId,
      courier_waybill_id: waybill,
      status: nextStatus,
      note: `Simulasi update status Biteship (${nextStatus})`,
      updated_at: new Date().toISOString(),
    });
  },
};
