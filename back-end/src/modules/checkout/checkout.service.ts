import { db, pool } from "@/prisma/db";
import { env } from "@/config/env";
import { AppError } from "@/utils/AppError";
import { verifyEsignVerifyToken } from "@/utils/esignToken";
import { SupportedLanguage, t } from "@/i18n";
import {
  CheckoutItem,
  CalculateCheckoutBody,
  ProcessCheckoutBody,
  ApproveOrderBody,
  RejectOrderBody,
  ShipOrderBody,
} from "./checkout.schema";
import { voucherService } from "../vouchers/voucher.service";
import { notificationsService } from "../notifications/notifications.service";
// import { dummyHniProducts } from "../products/products.service"; 
import { xenditService } from "@/config/xendit";
import { paymentService } from "../payments/payment.service";
import { storeService } from "../store/store.service";
import { paymentEvents } from "../payments/paymentEvents";
import { biteshipService } from "../shipping/biteship.service";
import { restoreOrderItemsStock, restoreVoucherQuotaByCode } from "@/utils/stockSync";
import {
  dispatchOutboxInBackground,
  enqueueOutboxEvent,
} from "@/services/outbox.service";

export function generateOrderSlug(orderNumber: string): string {
  return orderNumber
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function findOrderByIdOrSlug(orderKey: string) {
  let order = await db.orm.orders.Order.where({ id: orderKey }).first();
  if (!order) {
    order = await db.orm.orders.Order.where({ slug: orderKey }).first();
  }
  if (!order) {
    order = await db.orm.orders.Order.where({ orderNumber: orderKey }).first();
  }
  return order;
}

async function resolveServerShippingCost(params: {
  shippingType: "DELIVERY" | "PICKUP";
  shippingCourier?: string;
  fallbackCost?: number;
  addressId?: string;
  items?: Array<{
    productId: string;
    productName?: string;
    unitPrice?: number;
    qty: number;
  }>;
}): Promise<number> {
  if (params.shippingType === "PICKUP") return 0;
  const fallback = Math.max(0, Number(params.fallbackCost) || 0);
  const courier = params.shippingCourier;
  if (!courier) return fallback;

  if (courier.startsWith("BITESHIP_")) {
    let destinationPostalCode: string | number | undefined;
    if (params.addressId) {
      try {
        const addr = await db.orm.core_auth.Address.where({
          id: params.addressId,
        }).first();
        destinationPostalCode = addr?.postalCode || undefined;
      } catch {
        // Ignore address lookup failure
      }
    }
    const rateItems = (params.items || []).map((i) => ({
      name: i.productName || "Produk Tijarah",
      value: Math.max(1000, Number(i.unitPrice) || 10000),
      quantity: Math.max(1, Number(i.qty) || 1),
      weightGrams: 500,
    }));
    return biteshipService.resolveLiveRatePrice({
      shippingCourier: courier,
      destinationPostalCode,
      items: rateItems,
      fallbackCost: fallback,
    });
  }

  try {
    const methods = await storeService.getDeliveryMethods();
    const matched = methods.find(
      (m: any) => m.isActive && (m.code === courier || m.id === courier),
    );
    if (matched) {
      return Number(matched.baseCost) || 0;
    }
  } catch {
    // Fallback to client-supplied cost if delivery_methods table is unavailable
  }
  return fallback;
}

const LEGACY_MOCK_ID_TO_SKU: Record<string, string> = {
  p_01: "HNI-MHS-100",
  p_02: "HNI-MADU-250",
  p_03: "HNI-SEVEL-20",
  p_04: "HNI-EXF-250",
  p_05: "HNI-HABB-50",
  p_06: "HNI-PGH-120",
};

interface ResolvedCheckoutProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  normalPrice: number;
  agentPrice: number;
  tpPoints: number;
  stock: number;
  isActive: boolean;
  allowAgentPrice: boolean;
  isNonHni?: boolean;
}

async function resolveCheckoutProduct(item: CheckoutItem): Promise<ResolvedCheckoutProduct | null> {
  const lookupId = String(item.productId || "").trim();
  const lookupSku = String(item.sku || LEGACY_MOCK_ID_TO_SKU[lookupId] || "").trim();
  const lookupName = String(item.productName || "").trim();

  // 1. Cari berdasarkan UUID / ID di products.products
  let product = lookupId
    ? await db.orm.products.Product.where({ id: lookupId }).first()
    : null;

  // 2. Fallback berdasarkan SKU (mengatasi pergantian UUID saat ganti DB lokal/cloud atau mock ID)
  if (!product && (lookupSku || lookupId)) {
    const skuCandidates = Array.from(new Set([lookupSku, lookupId].filter(Boolean)));
    for (const candidate of skuCandidates) {
      product = await db.orm.products.Product.where({ sku: candidate }).first();
      if (product) break;
    }
  }

  // 3. Fallback berdasarkan nama produk persis (case-insensitive) jika keranjang lama belum punya SKU
  if (!product && lookupName) {
    try {
      const byNameRes = await pool.query(
        `SELECT id, sku, name, category, "normalPrice", "agentPrice", "tpPoints", stock, "isActive",
                COALESCE(allow_agent_price, true) AS "allowAgentPrice"
         FROM products.products
         WHERE LOWER(name) = LOWER($1)
         LIMIT 1`,
        [lookupName]
      );
      if (byNameRes.rows[0]) {
        const r = byNameRes.rows[0];
        return {
          id: r.id,
          sku: r.sku,
          name: r.name,
          category: r.category,
          normalPrice: Number(r.normalPrice || 0),
          agentPrice: Number(r.agentPrice || r.normalPrice || 0),
          tpPoints: Number(r.tpPoints || 0),
          stock: Number(r.stock ?? 0),
          isActive: r.isActive !== false,
          allowAgentPrice: r.allowAgentPrice !== false,
        };
      }
    } catch {
      // Ignore query fallback error
    }
  }

  if (product) {
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category,
      normalPrice: Number(product.normalPrice || 0),
      agentPrice: Number(product.agentPrice || product.normalPrice || 0),
      tpPoints: Number(product.tpPoints || 0),
      stock: Number(product.stock ?? 0),
      isActive: product.isActive !== false,
      allowAgentPrice: product.allowAgentPrice !== false,
    };
  }

  // 4. Fallback ke produk mitra Non-HNI (store.non_hni_products) yang tampil di katalog shop
  try {
    const nhRes = await pool.query(
      `SELECT id, sku, name, category, price, stock
       FROM store.non_hni_products
       WHERE id = $1
          OR ($2::text <> '' AND LOWER(COALESCE(sku, '')) = LOWER($2))
          OR ($3::text <> '' AND LOWER(name) = LOWER($3))
       LIMIT 1`,
      [lookupId, lookupSku || lookupId, lookupName]
    );
    if (nhRes.rows[0]) {
      const nh = nhRes.rows[0];
      return {
        id: nh.id,
        sku: nh.sku || nh.id,
        name: nh.name,
        category: nh.category || "Non-HNI",
        normalPrice: Number(nh.price || 0),
        agentPrice: Number(nh.price || 0),
        tpPoints: 0,
        stock: Number(nh.stock ?? 0),
        isActive: true,
        allowAgentPrice: false,
        isNonHni: true,
      };
    }
  } catch {
    // Ignore if store.non_hni_products not initialized
  }

  return null;
}

export const checkoutService = {
  async calculateCheckout(
    userId: string,
    payload: CalculateCheckoutBody,
    lang: SupportedLanguage = "id",
  ) {
    try {
      const user = await db.orm.core_auth.User.where({ id: userId })
        .include("hniProfile")
        .first();

      const isAgent = Boolean(
        (user?.hniProfile && user.hniProfile.isVerified) ||
        ["AGENT", "AGEN", "MEMBER", "STOKIS", "DISTRIBUTOR", "LEADER"].includes(
          String(user?.userType || "").toUpperCase()
        )
      );

      let subtotal = 0;
      let totalTpPoints = 0;
      const voucherContextItems: any[] = [];

      for (const item of payload.items) {
        const product = await resolveCheckoutProduct(item);
        if (!product) {
          throw new AppError(t("products.product_not_found", {}, lang), 404);
        }
        if (product.isActive === false) {
          throw new AppError(
            t("products.product_inactive", { productName: product.name }, lang),
            400,
          );
        }
        if (Number(product.stock ?? 0) < item.qty) {
          throw new AppError(
            t(
              "checkout.insufficient_stock",
              { productName: product.name, stock: Number(product.stock ?? 0) },
              lang,
            ),
            400,
          );
        }
        const effectiveAgent = isAgent && product.allowAgentPrice !== false;
        const unitPrice = effectiveAgent ? product.agentPrice : product.normalPrice;
        const tp = effectiveAgent ? product.tpPoints || 0 : 0;

        subtotal += unitPrice * item.qty;
        totalTpPoints += tp * item.qty;

        voucherContextItems.push({
          productId: product.id,
          productName: product.name,
          unitPrice,
          sku: product.sku,
          category: product.category,
          qty: item.qty,
          tpPoints: tp,
        });
      }

      const shippingCost = await resolveServerShippingCost({
        shippingType: payload.shippingType,
        shippingCourier: payload.shippingCourier,
        fallbackCost: payload.shippingCost || 0,
        addressId: payload.addressId,
        items: voucherContextItems,
      });

      let discountAmount = 0;
      if (payload.voucherCode) {
        const voucherResult = await voucherService.validateVoucher(
          payload.voucherCode,
          subtotal,
          shippingCost,
          lang,
          userId,
          {
            paymentMethod: payload.paymentMethod,
            shippingType: payload.shippingType,
            channel: "ONLINE",
            items: voucherContextItems,
          },
        );
        discountAmount = voucherResult.discountAmount;
      }

      const grandTotal = Math.max(0, subtotal + shippingCost - discountAmount);

      // Cek kelayakan Kasbon B2B jika ada
      const creditProfile = await db.orm.b2b_credit.CreditProfile.where({
        userId,
      }).first();
      const kasbonEligible =
        !!creditProfile &&
        creditProfile.status === "ACTIVE" &&
        !creditProfile.isLocked &&
        creditProfile.currentBalance >= grandTotal;

      return {
        subtotal,
        shippingCost,
        discountAmount,
        totalTpPoints,
        grandTotal,
        isAgentPriceApplied: isAgent,
        kasbonEligible,
        kasbonAvailableBalance: creditProfile
          ? creditProfile.currentBalance
          : 0,
      };
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.calculate_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async processCheckout(
    userId: string,
    payload: ProcessCheckoutBody,
    lang: SupportedLanguage = "id",
  ) {
    try {
      if (payload.paymentMethod === "CASH_STORE" && payload.shippingType !== "PICKUP") {
        throw new AppError(
          "Metode pembayaran CASH_STORE hanya tersedia untuk pengambilan langsung di toko (PICKUP).",
          400,
        );
      }

      const user = await db.orm.core_auth.User.where({ id: userId })
        .include("hniProfile")
        .first();

      if (!user) {
        throw new AppError(t("profile.user_not_found", {}, lang), 404);
      }

      const isAgent = Boolean(
        (user.hniProfile && user.hniProfile.isVerified) ||
        ["AGENT", "AGEN", "MEMBER", "STOKIS", "DISTRIBUTOR", "LEADER"].includes(
          String(user.userType || "").toUpperCase()
        )
      );

      // Validasi & Hitung item
      let subtotal = 0;
      let totalTpPoints = 0;
      const processedItems: Array<{
        productId: string;
        productName: string;
        qty: number;
        unitPrice: number;
        tpPoints: number;
        totalPrice: number;
      }> = [];

      for (const item of payload.items) {
        const product = await resolveCheckoutProduct(item);
        if (!product) {
          throw new AppError(t("products.product_not_found", {}, lang), 404);
        }
        if (product.isActive === false) {
          throw new AppError(
            t("products.product_inactive", { productName: product.name }, lang),
            400,
          );
        }
        if (Number(product.stock ?? 0) < item.qty) {
          throw new AppError(
            t(
              "checkout.insufficient_stock",
              { productName: product.name, stock: Number(product.stock ?? 0) },
              lang,
            ),
            400,
          );
        }

        const effectiveAgent = isAgent && product.allowAgentPrice !== false;
        const unitPrice = effectiveAgent ? product.agentPrice : product.normalPrice;
        const tpPoints = effectiveAgent ? product.tpPoints || 0 : 0;
        const totalPrice = unitPrice * item.qty;

        subtotal += totalPrice;
        totalTpPoints += tpPoints * item.qty;

        processedItems.push({
          productId: product.id,
          productName: product.name,
          qty: item.qty,
          unitPrice,
          tpPoints,
          totalPrice,
        });
      }

      const shippingCost = await resolveServerShippingCost({
        shippingType: payload.shippingType,
        shippingCourier: payload.shippingCourier,
        fallbackCost: payload.shippingCost || 0,
        addressId: payload.addressId,
        items: processedItems,
      });

      let discountAmount = 0;
      let appliedVoucherId: string | undefined = undefined;
      if (payload.voucherCode) {
        const voucherContextItems: any[] = [];
        for (const item of processedItems) {
          const p = await db.orm.products.Product.where({ id: item.productId }).first();
          voucherContextItems.push({
            productId: item.productId,
            sku: p?.sku,
            category: p?.category,
            qty: item.qty,
            tpPoints: item.tpPoints,
          });
        }
        const voucherResult = await voucherService.validateVoucher(
          payload.voucherCode,
          subtotal,
          shippingCost,
          lang,
          userId,
          {
            paymentMethod: payload.paymentMethod,
            shippingType: payload.shippingType,
            channel: "ONLINE",
            items: voucherContextItems,
          },
        );
        discountAmount = voucherResult.discountAmount;
        appliedVoucherId = voucherResult.voucher?.id;
      }

      const totalAmount = Math.max(0, subtotal + shippingCost - discountAmount);

      // Generate Order Number & URL-safe Slug
      const randomCode = Math.floor(1000 + Math.random() * 9000);
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const orderNumber = `ORD/${dateStr}/BC3-${randomCode}`;
      const slug = generateOrderSlug(orderNumber);

      let dueDateIso: string | undefined = undefined;
      let orderStatus = "PROCESSING";
      let paymentStatus = "UNPAID";

      const isXenditOnline = [
        "ONLINE_XENDIT",
        "QRIS",
        "VA_BCA",
        "VA_BNI",
        "VA_BRI",
        "VA_MANDIRI",
        "VA_PERMATA",
        "VA_BSI",
        "VA_CIMB",
        "VA_MUAMALAT",
        "EWALLET_SHOPEEPAY",
        "EWALLET_OVO",
        "EWALLET_DANA",
        "EWALLET_GOPAY",
      ].includes(payload.paymentMethod);

      // Penanganan Kasbon B2B Tempo H+14 (Validasi awal sebelum transaksi; pemotongan atomik dilakukan di dalam BEGIN..COMMIT)
      if (payload.paymentMethod === "B2B_CREDIT") {
        const creditProfile = await db.orm.b2b_credit.CreditProfile.where({
          userId,
        }).first();
        if (
          !creditProfile ||
          creditProfile.status !== "ACTIVE" ||
          creditProfile.isLocked
        ) {
          throw new AppError(t("checkout.kasbon_not_eligible", {}, lang), 400);
        }
        if (creditProfile.currentBalance < totalAmount) {
          throw new AppError(
            t("checkout.kasbon_insufficient_balance", {}, lang),
            400,
          );
        }

        dueDateIso = new Date(
          Date.now() + 14 * 24 * 60 * 60 * 1000,
        ).toISOString();
        orderStatus = "PROCESSING";
        paymentStatus = "TEMPO_ACTIVE";
      } else if (
        payload.paymentMethod === "QRIS_MOCKUP" ||
        payload.paymentMethod === "BANK_TRANSFER_MOCKUP"
      ) {
        if (env.NODE_ENV === "production") {
          throw new AppError(
            "Metode pembayaran simulasi tidak tersedia di environment production.",
            400,
          );
        }
        orderStatus = "PENDING_PAYMENT";
        paymentStatus = "UNPAID";
      } else if (isXenditOnline) {
        orderStatus = "PENDING_PAYMENT";
        paymentStatus = "UNPAID";
      } else if (
        payload.paymentMethod === "CASH_STORE" ||
        payload.paymentMethod === "COD"
      ) {
        orderStatus = "PROCESSING";
        paymentStatus = "UNPAID";
      }

      // Buat Invoice & Channel Xendit jika metode online Xendit
      let xenditPaymentData: {
        invoiceId: string;
        invoiceUrl: string;
        expiryDate: string;
      } | null = null;
      let vaNumber: string | undefined = undefined;
      let bankCode: string | undefined = payload.paymentMethod.startsWith("VA_")
        ? payload.paymentMethod.replace("VA_", "")
        : undefined;
      let qrString: string | undefined = undefined;

      if (isXenditOnline) {
        // 1. Jika Virtual Account, generate nomor VA langsung
        if (payload.paymentMethod.startsWith("VA_") && bankCode) {
          try {
            const vaRes = await xenditService.createFixedVA({
              externalId: `va-${orderNumber}`,
              bankCode,
              name: user.fullName || "Pelanggan Tijarah",
              amount: totalAmount,
            });
            vaNumber = vaRes.accountNumber;
          } catch (e: any) {
            console.warn(
              "❌ Gagal generate direct Fixed VA, lanjut menggunakan Xendit Invoice:",
              e.message,
            );
          }
        }

        // 2. Jika QRIS, generate string QRIS langsung
        if (payload.paymentMethod === "QRIS") {
          try {
            const qrRes = await xenditService.createQRIS({
              externalId: `qr-${orderNumber}`,
              amount: totalAmount,
            });
            qrString = qrRes.qrString;
          } catch (e: any) {
            console.warn(
              "❌ Gagal generate direct QRIS, lanjut menggunakan Xendit Invoice:",
              e.message,
            );
          }
        }

        // 3. Buat Invoice Xendit (Wajib berhasil untuk metode Xendit Online)
        try {
          let specificMethods: string[] | undefined = undefined;
          if (payload.paymentMethod === "QRIS") {
            specificMethods = ["QRIS"];
          } else if (payload.paymentMethod.startsWith("VA_")) {
            specificMethods = [payload.paymentMethod.replace("VA_", "")];
          } else if (payload.paymentMethod.startsWith("EWALLET_")) {
            specificMethods = [payload.paymentMethod.replace("EWALLET_", "")];
          }

          const xenditRes = await xenditService.createInvoice({
            externalId: orderNumber,
            amount: totalAmount,
            description: `Pesanan Tijarah #${orderNumber}`,
            customerEmail: user.email || "pelanggan@tijarah.co",
            customerName: user.fullName || "Pelanggan Tijarah",
            customerPhone: user.phoneNumber || undefined,
            items: processedItems.map((i) => ({
              name: i.productName,
              price: i.unitPrice,
              quantity: i.qty,
            })),
            paymentMethods: specificMethods,
          });

          xenditPaymentData = {
            invoiceId: xenditRes.invoiceId,
            invoiceUrl: xenditRes.invoiceUrl,
            expiryDate: xenditRes.expiryDate,
          };
        } catch (err: any) {
          console.error("❌ Gagal membuat invoice Xendit:", err.message);
          throw new AppError(
            "Layanan pembayaran Xendit sedang tidak tersedia. Silakan coba beberapa saat lagi.",
            503,
          );
        }
      }

      // Siapkan metadata alamat & notes sebelum transaksi ACID
      let shippingAddressText: string | undefined =
        payload.shippingType === "PICKUP"
          ? "Pickup di Outlet BC HNI 3 Bukittinggi (Jl. Sudirman No. 45)"
          : undefined;
      let recipientName: string | undefined = user.fullName || undefined;
      let recipientPhone: string | undefined = user.phoneNumber || undefined;

      if (payload.shippingType === "DELIVERY" && payload.addressId) {
        const address = await db.orm.core_auth.Address.where({
          id: payload.addressId,
          userId,
        }).first();
        if (!address) {
          throw new AppError("Alamat pengiriman tidak ditemukan atau bukan milik Anda.", 403);
        }
        if (address) {
          recipientName = address.recipientName || recipientName;
          recipientPhone = address.phoneNumber || recipientPhone;
          shippingAddressText = [
            address.fullAddress,
            address.district,
            address.city,
            address.province,
            address.postalCode,
          ]
            .filter(Boolean)
            .join(", ");
        }
      }

      if (payload.shippingType === "DELIVERY" && payload.selectedPoolStop) {
        const poolLabel = `[Pool Tujuan: ${payload.selectedPoolStop}]`;
        shippingAddressText = shippingAddressText
          ? `${poolLabel} — ${shippingAddressText}`
          : poolLabel;
      }

      const finalNotes =
        xenditPaymentData || vaNumber || qrString
          ? JSON.stringify({
              userNotes: payload.notes || "",
              xenditInvoiceId: xenditPaymentData?.invoiceId,
              paymentUrl: xenditPaymentData?.invoiceUrl,
              expiryDate: xenditPaymentData?.expiryDate,
              vaNumber,
              bankCode,
              qrString,
            })
          : payload.notes || undefined;

      const resolvedCourier =
        payload.shippingCourier ||
        (payload.shippingType === "PICKUP"
          ? "PICKUP_STORE"
          : "LOCAL_BC3_DELIVERY");

      // Eksekusi mutasi kritis (Kasbon FOR UPDATE, Stok Atomik, Order & OrderItems) dalam 1 ACID Transaction
      const client = await pool.connect();
      let order: { id: string; orderNumber: string; slug: string };
      try {
        await client.query("BEGIN");

        if (payload.paymentMethod === "B2B_CREDIT") {
          const cpRes = await client.query(
            `SELECT id, status, "isLocked", "currentBalance", "usedBalance", "dueDate"
             FROM b2b_credit.b2b_credit_profiles
             WHERE "userId" = $1
             FOR UPDATE`,
            [userId],
          );
          const cp = cpRes.rows[0];
          if (!cp || cp.status !== "ACTIVE" || cp.isLocked) {
            throw new AppError(t("checkout.kasbon_not_eligible", {}, lang), 400);
          }
          if (Number(cp.currentBalance) < totalAmount) {
            throw new AppError(
              t("checkout.kasbon_insufficient_balance", {}, lang),
              400,
            );
          }

          const newCurrentBalance = Number(cp.currentBalance) - totalAmount;
          const newUsedBalance = Number(cp.usedBalance) + totalAmount;

          await client.query(
            `UPDATE b2b_credit.b2b_credit_profiles
             SET "currentBalance" = $1,
                 "usedBalance" = $2,
                 "dueDate" = COALESCE("dueDate", $3),
                 "updatedAt" = NOW()
             WHERE id = $4`,
            [newCurrentBalance, newUsedBalance, dueDateIso, cp.id],
          );

          await client.query(
            `INSERT INTO b2b_credit.credit_ledger_entries
               (id, "creditProfileId", type, amount, "runningBalance", "referenceNo", description, "itemsJson", "createdAt")
             VALUES (gen_random_uuid()::text, $1, 'DISBURSEMENT', $2, $3, $4, $5, $6, NOW())`,
            [
              cp.id,
              totalAmount,
              newUsedBalance,
              orderNumber,
              `Pembelian Produk Tempo H+14 (${orderNumber})`,
              JSON.stringify(processedItems),
            ],
          );
        }

        // Kurangi stok secara atomik di level SQL (mencegah lost update / overselling)
        for (const item of processedItems) {
          const hniUpdate = await client.query(
            `UPDATE products.products
             SET stock = stock - $1,
                 physical_stock = GREATEST(0, COALESCE(physical_stock, stock) - $1),
                 "updatedAt" = NOW()
             WHERE id = $2 AND stock >= $1
             RETURNING id`,
            [item.qty, item.productId],
          );

          if ((hniUpdate.rowCount ?? 0) === 0) {
            const nonHniUpdate = await client.query(
              `UPDATE store.non_hni_products
               SET stock = stock - $1, updated_at = NOW()
               WHERE id = $2 AND stock >= $1
               RETURNING id`,
              [item.qty, item.productId],
            );
            if ((nonHniUpdate.rowCount ?? 0) === 0) {
              throw new AppError(
                t(
                  "checkout.insufficient_stock",
                  { productName: item.productName, stock: 0 },
                  lang,
                ),
                400,
              );
            }
          }
        }

        // Buat record Order
        const orderInsertRes = await client.query(
          `INSERT INTO orders.orders
             (id, "orderNumber", slug, "userId", "isAgentPriceApplied", "shippingType", "addressId",
              "recipientName", "recipientPhone", "shippingAddressText", "shippingCourier",
              subtotal, "shippingCost", "discountAmount", "voucherCode", "totalAmount", "totalTpPoints",
              "paymentMethod", "paymentStatus", "orderStatus", "dueDate", notes, "createdAt", "updatedAt")
           VALUES
             (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6,
              $7, $8, $9, $10,
              $11, $12, $13, $14, $15, $16,
              $17, $18, $19, $20, $21, NOW(), NOW())
           RETURNING id, "orderNumber", slug`,
          [
            orderNumber,
            slug,
            userId,
            isAgent,
            payload.shippingType,
            payload.shippingType === "DELIVERY" ? payload.addressId || null : null,
            recipientName || null,
            recipientPhone || null,
            shippingAddressText || null,
            resolvedCourier,
            subtotal,
            shippingCost,
            discountAmount,
            payload.voucherCode || null,
            totalAmount,
            totalTpPoints,
            payload.paymentMethod,
            paymentStatus,
            orderStatus,
            dueDateIso || null,
            finalNotes || null,
          ],
        );
        order = orderInsertRes.rows[0];

        // Buat OrderItems
        for (const item of processedItems) {
          await client.query(
            `INSERT INTO orders.order_items
               (id, "orderId", "productId", "productName", qty, "unitPrice", "tpPoints", "totalPrice")
             VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7)`,
            [
              order.id,
              item.productId,
              item.productName,
              item.qty,
              item.unitPrice,
              item.tpPoints,
              item.totalPrice,
            ],
          );
        }

        // Catat event email resi ke transactional outbox dalam 1 transaksi atomik
        await enqueueOutboxEvent(
          {
            eventType: "ORDER_RECEIPT_EMAIL",
            payload: { orderId: order.id, lang },
            dedupeKey: `order-receipt:${order.id}`,
          },
          client,
        );

        await client.query("COMMIT");
      } catch (txErr) {
        await client.query("ROLLBACK").catch(() => {});
        throw txErr;
      } finally {
        client.release();
      }

      // Tandai voucher sudah digunakan oleh user jika ada
      if (appliedVoucherId) {
        try {
          await voucherService.markVoucherUsed(userId, appliedVoucherId);
        } catch (e) {
          console.error("Failed to mark voucher as used:", e);
        }
      }

      // 1. Trigger Notification Pesanan Utama
      await notificationsService.createNotification({
        userId,
        title: "Pesanan Berhasil Dibuat",
        message: `Pesanan #${order.orderNumber} senilai Rp ${totalAmount.toLocaleString("id-ID")} telah berhasil dibuat.`,
        category: "ORDER_STATUS",
        referenceId: order.id,
      });

      // 2. Trigger Notifikasi Kode Pembayaran Spesifik
      if (payload.paymentMethod.startsWith("VA_")) {
        const detectedBank =
          bankCode || payload.paymentMethod.replace("VA_", "");
        await notificationsService.createNotification({
          userId,
          title: `Kode Bayar Virtual Account (${detectedBank})`,
          message: `Nomor Virtual Account ${detectedBank} Anda adalah: ${vaNumber}. Total tagihan: Rp ${totalAmount.toLocaleString("id-ID")}. Batas pembayaran 24 jam.`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        });
      } else if (
        payload.paymentMethod === "QRIS" ||
        payload.paymentMethod === "QRIS_MOCKUP"
      ) {
        await notificationsService.createNotification({
          userId,
          title: "Kode QRIS Pembayaran Diterbitkan",
          message: `Kode QRIS pesanan #${order.orderNumber} senilai Rp ${totalAmount.toLocaleString("id-ID")} siap dibayar. Silakan scan melalui m-banking atau e-wallet.`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        });
      } else if (payload.paymentMethod === "B2B_CREDIT") {
        const formattedDueDate = dueDateIso
          ? new Date(dueDateIso).toLocaleDateString("id-ID", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })
          : "H+14";
        await notificationsService.createNotification({
          userId,
          title: "Pengajuan Kasbon Tempo Tercatat",
          message: `Pesanan #${order.orderNumber} senilai Rp ${totalAmount.toLocaleString("id-ID")} berhasil dicatat menggunakan fasilitas Kasbon B2B (Jatuh tempo: ${formattedDueDate}). Status: Menunggu verifikasi toko.`,
          category: "B2B_KASBON",
          referenceId: order.id,
        });
      } else if (payload.paymentMethod === "COD") {
        await notificationsService.createNotification({
          userId,
          title: "Pesanan COD (Bayar di Tempat)",
          message: `Pesanan #${order.orderNumber} senilai Rp ${totalAmount.toLocaleString("id-ID")} diproses dengan metode Bayar di Tempat. Siapkan uang tunai pas saat kurir mengantar pesanan.`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        });
      } else if (payload.paymentMethod === "BANK_TRANSFER_MOCKUP") {
        await notificationsService.createNotification({
          userId,
          title: "Instruksi Transfer Bank Toko",
          message: `Silakan transfer pesanan #${order.orderNumber} senilai Rp ${totalAmount.toLocaleString("id-ID")} ke BSI Rekening: 7123-4567-89 a/n BC HNI Bukittinggi.`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        });
      } else if (
        payload.shippingType === "PICKUP" ||
        payload.paymentMethod === "CASH_STORE"
      ) {
        await notificationsService.createNotification({
          userId,
          title: "Kode Pengambilan Pesanan Toko",
          message: `Pesanan #${order.orderNumber} telah dibuat. Tunjukkan nomor pesanan #${order.orderNumber} kepada petugas kasir BC HNI 3 Bukittinggi saat pengambilan.`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        });
      } else if (paymentStatus === "UNPAID") {
        await notificationsService.createNotification({
          userId,
          title: "Menunggu Pembayaran Pesanan",
          message: `Pesanan #${order.orderNumber} senilai Rp ${totalAmount.toLocaleString("id-ID")} belum dibayar. Silakan lakukan pembayaran via ${payload.paymentMethod} sebelum batas waktu berakhir.`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        });
      }

      // Trigger pengiriman email resi secara asinkron via outbox
      dispatchOutboxInBackground();

      return this.getOrderReceipt(order.id, lang);
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.process_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async simulateMockPayment(orderId: string, lang: SupportedLanguage = "id") {
    try {
      const order = await findOrderByIdOrSlug(orderId);
      if (!order) {
        throw new AppError(t("checkout.order_not_found", {}, lang), 404);
      }

      if (order.orderStatus === "CANCELLED" || order.paymentStatus === "EXPIRED") {
        throw new AppError(
          "Pesanan sudah dibatalkan atau melewati batas waktu pembayaran.",
          400,
        );
      }

      if (
        order.paymentStatus !== "PAID" &&
        order.dueDate &&
        new Date(order.dueDate).getTime() < Date.now()
      ) {
        throw new AppError(
          "Batas waktu pembayaran pesanan telah berakhir.",
          400,
        );
      }

      await db.orm.orders.Order.where({ id: order.id }).update({
        paymentStatus: "PAID",
        orderStatus: "PROCESSING",
      });

      paymentEvents.emitOrderUpdated({
        orderId: order.id,
        slug: order.slug,
        orderNumber: order.orderNumber,
        paymentStatus: "PAID",
        orderStatus: "PROCESSING",
        updatedAt: new Date().toISOString(),
      });

      // Enqueue receipt email & WhatsApp owner notification via outbox
      try {
        await enqueueOutboxEvent({
          eventType: "ORDER_RECEIPT_EMAIL",
          payload: { orderId: order.id, lang },
          dedupeKey: `order-paid-receipt:${order.id}`,
        });
        await enqueueOutboxEvent({
          eventType: "WHATSAPP_OWNER_ORDER_PAID",
          payload: {
            orderNumber: order.orderNumber,
            customerName: order.recipientName || "Pelanggan Tijarah",
            courier: order.shippingCourier || order.shippingType || "DELIVERY",
            totalAmount: Number(order.totalAmount || 0),
          },
          dedupeKey: `wa-owner-paid:${order.id}`,
        });
        dispatchOutboxInBackground();
      } catch (outboxErr: any) {
        console.warn("[checkout] Outbox enqueue warning:", outboxErr?.message);
      }

      await notificationsService.createNotification({
        userId: order.userId,
        title: "Pembayaran Dikonfirmasi",
        message: `Pembayaran untuk pesanan #${order.orderNumber} telah diterima. Status pesanan kini beralih ke Sedang Dikemas.`,
        category: "ORDER_STATUS",
        referenceId: order.id,
      });

      await notificationsService.createNotification({
        userId: order.userId,
        title: "Pesanan Sedang Dikemas",
        message: `Pesanan #${order.orderNumber} saat ini sedang dikemas dan dipersiapkan oleh tim gudang BC 3 Bukittinggi.`,
        category: "ORDER_STATUS",
        referenceId: order.id,
      });

      return this.getOrderReceipt(order.id, lang);
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.order_not_found", { message: error.message }, lang),
        500,
      );
    }
  },

  async approveOrder(
    orderId: string,
    payload: ApproveOrderBody,
    adminUserId: string = "OWNER",
    lang: SupportedLanguage = "id",
  ) {
    try {
      const order = await findOrderByIdOrSlug(orderId);
      if (!order) {
        throw new AppError(t("checkout.order_not_found", {}, lang), 404);
      }

      if (order.orderStatus === "CANCELLED" || order.paymentStatus === "EXPIRED") {
        throw new AppError(
          "Pesanan sudah dibatalkan atau melewati batas waktu pembayaran.",
          400,
        );
      }

      if (
        order.paymentStatus !== "PAID" &&
        order.dueDate &&
        new Date(order.dueDate).getTime() < Date.now()
      ) {
        throw new AppError(
          "Batas waktu pembayaran pesanan telah berakhir.",
          400,
        );
      }

      if (
        order.orderStatus === "PROCESSING" ||
        order.orderStatus === "SHIPPED" ||
        order.orderStatus === "COMPLETED"
      ) {
        throw new AppError(
          t("checkout.order_already_processed", {}, lang),
          400,
        );
      }

      await db.orm.orders.Order.where({ id: order.id }).update({
        orderStatus: "PROCESSING", // Berubah menjadi Dikemas
      });

      paymentEvents.emitOrderUpdated({
        orderId: order.id,
        slug: order.slug,
        orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus,
        orderStatus: "PROCESSING",
        updatedAt: new Date().toISOString(),
      });

      await notificationsService.createNotification({
        userId: order.userId,
        title: "Pesanan Sedang Dikemas",
        message: `Pesanan #${order.orderNumber} telah disetujui toko dan saat ini sedang dikemas di gudang BC 3 Bukittinggi.`,
        category: "ORDER_STATUS",
        referenceId: order.id,
      });

      return this.getOrderReceipt(order.id, lang);
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.approve_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async rejectOrder(
    orderId: string,
    payload: RejectOrderBody,
    adminUserId: string = "OWNER",
    lang: SupportedLanguage = "id",
  ) {
    try {
      const order = await db.orm.orders.Order.where({ id: orderId }).first();
      if (!order) {
        throw new AppError(t("checkout.order_not_found", {}, lang), 404);
      }
      if (
        order.orderStatus === "CANCELLED" ||
        order.orderStatus === "REJECTED" ||
        order.orderStatus === "COMPLETED"
      ) {
        throw new AppError(t("checkout.order_already_processed", {}, lang), 400);
      }

      if (
        order.orderStatus === "REJECTED" ||
        order.orderStatus === "CANCELLED" ||
        order.orderStatus === "COMPLETED"
      ) {
        throw new AppError(
          t("checkout.order_already_processed", {}, lang),
          400,
        );
      }

      // 1. Jika Pembayaran Kasbon B2B, pulihkan saldo plafon kasbon
      if (
        order.paymentMethod === "B2B_CREDIT" &&
        order.paymentStatus === "TEMPO_ACTIVE"
      ) {
        const creditProfile = await db.orm.b2b_credit.CreditProfile.where({
          userId: order.userId,
        }).first();
        if (creditProfile) {
          const newCurrentBalance =
            creditProfile.currentBalance + order.totalAmount;
          const newUsedBalance = Math.max(
            0,
            creditProfile.usedBalance - order.totalAmount,
          );

          await db.orm.b2b_credit.CreditProfile.where({
            id: creditProfile.id,
          }).update({
            currentBalance: newCurrentBalance,
            usedBalance: newUsedBalance,
          });

          await db.orm.b2b_credit.CreditLedgerEntry.create({
            creditProfileId: creditProfile.id,
            type: "ADJUSTMENT",
            amount: order.totalAmount,
            runningBalance: newUsedBalance,
            referenceNo: order.orderNumber,
            description: `Pembatalan / Penolakan Pesanan Tempo (${order.orderNumber}): ${payload.rejectionReason}`,
          });
        }
      }

      // 2. Kembalikan stok produk (HNI & Non-HNI) serta kuota voucher secara atomik
      await restoreOrderItemsStock(order.id);
      await restoreVoucherQuotaByCode((order as any).voucherCode);

      // 3. Update status Order menjadi REJECTED
      await db.orm.orders.Order.where({ id: order.id }).update({
        orderStatus: "REJECTED",
        rejectionReason: payload.rejectionReason,
      });

      paymentEvents.emitOrderUpdated({
        orderId: order.id,
        slug: order.slug,
        orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus,
        orderStatus: "REJECTED",
        updatedAt: new Date().toISOString(),
      });

      await notificationsService.createNotification({
        userId: order.userId,
        title: "Pesanan Ditolak Toko",
        message: `Pesanan ${order.orderNumber} ditolak oleh toko: ${payload.rejectionReason}. Saldo Kasbon B2B (jika ada) telah dipulihkan.`,
        category: "ORDER_STATUS",
        referenceId: order.id,
      });

      return this.getOrderReceipt(order.id, lang);
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.reject_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async shipOrder(
    orderId: string,
    payload: ShipOrderBody,
    adminUserId: string = "OWNER",
    lang: SupportedLanguage = "id",
  ) {
    try {
      const order = await db.orm.orders.Order.where({ id: orderId }).first();
      if (!order) {
        throw new AppError(t("checkout.order_not_found", {}, lang), 404);
      }
      if (
        order.orderStatus === "CANCELLED" ||
        order.orderStatus === "REJECTED" ||
        order.orderStatus === "COMPLETED"
      ) {
        throw new AppError(t("checkout.order_already_processed", {}, lang), 400);
      }

      await db.orm.orders.Order.where({ id: order.id }).update({
        orderStatus: "SHIPPED",
        trackingNumber: payload.trackingNumber || undefined,
        shippingCourier: payload.courierName || order.shippingCourier,
      });

      paymentEvents.emitOrderUpdated({
        orderId: order.id,
        slug: order.slug,
        orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus,
        orderStatus: "SHIPPED",
        updatedAt: new Date().toISOString(),
      });

      const isPickup = order.shippingType === "PICKUP";
      const courier =
        payload.courierName || order.shippingCourier || "Kurir Pengiriman";
      const resi = payload.trackingNumber
        ? ` Nomor Resi: ${payload.trackingNumber}.`
        : "";
      const message = isPickup
        ? `Pesanan #${order.orderNumber} telah selesai dikemas dan SIAP DIAMBIL di Outlet BC HNI 3 Bukittinggi (Jl. Sudirman No. 45).`
        : `Pesanan #${order.orderNumber} sedang dalam perjalanan via ${courier}.${resi} Paket menuju ke alamat tujuan Anda.`;

      await notificationsService.createNotification({
        userId: order.userId,
        title: isPickup
          ? "Pesanan Siap Diambil di Outlet"
          : "Pesanan Dalam Pengiriman",
        message,
        category: "ORDER_STATUS",
        referenceId: order.id,
      });

      return this.getOrderReceipt(order.id, lang);
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.approve_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async getOrderReceipt(
    orderId: string,
    lang: SupportedLanguage = "id",
    options?: { confirmReceived?: boolean; viewerUserId?: string; isStaff?: boolean },
  ) {
    try {
      let order = await findOrderByIdOrSlug(orderId);
      if (!order) {
        throw new AppError(t("checkout.order_not_found", {}, lang), 404);
      }
      if (
        options?.viewerUserId &&
        !options?.isStaff &&
        order.userId &&
        order.userId !== options.viewerUserId
      ) {
        throw new AppError("Akses ditolak: pesanan ini bukan milik Anda.", 403);
      }

      // Auto-sync status terbaru dari Biteship saat reload halaman order (#BUG-9E3C60AA)
      try {
        const bsCheck = await pool.query(
          `SELECT biteship_order_id FROM orders.orders WHERE id = $1 LIMIT 1`,
          [order.id],
        );
        if (bsCheck.rows[0]?.biteship_order_id) {
          await biteshipService.getOrderTracking(order.id).catch(() => null);
          const refreshed = await findOrderByIdOrSlug(order.id);
          if (refreshed) order = refreshed;
        }
      } catch {
        // Ignore if biteship columns not ready
      }

      const user = await db.orm.core_auth.User.where({ id: order.userId })
        .include("hniProfile")
        .first();

      const items = await db.orm.orders.OrderItem.where({
        orderId: order.id,
      }).all();

      let paymentUrl: string | undefined = undefined;
      let xenditInvoiceId: string | undefined = undefined;
      let paymentExpiredAt: string | undefined = undefined;
      let vaNumber: string | undefined = undefined;
      let bankCode: string | undefined = undefined;
      let qrString: string | undefined = undefined;
      let displayNotes = order.notes || undefined;

      if (
        order.notes &&
        order.notes.startsWith("{") &&
        (order.notes.includes("xenditInvoiceId") ||
          order.notes.includes("vaNumber") ||
          order.notes.includes("qrString"))
      ) {
        try {
          const parsed = JSON.parse(order.notes);
          paymentUrl = parsed.paymentUrl;
          xenditInvoiceId = parsed.xenditInvoiceId;
          paymentExpiredAt = parsed.expiryDate;
          vaNumber = parsed.vaNumber;
          bankCode = parsed.bankCode;
          qrString = parsed.qrString;
          displayNotes = parsed.userNotes || undefined;
        } catch (e) {
          // Ignore JSON parse error
        }
      }

      let biteshipFields: {
        biteshipOrderId?: string;
        biteshipStatus?: string;
        biteshipTrackingUrl?: string;
        biteshipPrice?: number;
        biteshipHistory?: any[];
      } = {};
      try {
        const bsRes = await pool.query(
          `SELECT biteship_order_id, biteship_status, biteship_tracking_url, biteship_price, biteship_history
           FROM orders.orders WHERE id = $1 LIMIT 1`,
          [order.id],
        );
        const bsRow = bsRes.rows[0];
        if (bsRow) {
          biteshipFields = {
            biteshipOrderId: bsRow.biteship_order_id || undefined,
            biteshipStatus: bsRow.biteship_status || undefined,
            biteshipTrackingUrl: bsRow.biteship_tracking_url || undefined,
            biteshipPrice: bsRow.biteship_price != null ? Number(bsRow.biteship_price) : undefined,
            biteshipHistory: Array.isArray(bsRow.biteship_history) ? bsRow.biteship_history : [],
          };
        }
      } catch {
        // Columns may not exist yet before first Biteship shipment
      }

      let finalOrderStatus = order.orderStatus;
      let autoConfirmedByQr = false;

      if (
        options?.confirmReceived &&
        options.viewerUserId &&
        options.viewerUserId === order.userId &&
        finalOrderStatus !== "COMPLETED"
      ) {
        const isBiteshipOrder =
          Boolean(biteshipFields.biteshipOrderId) ||
          String(order.shippingCourier || "").startsWith("BITESHIP_");
        const bsDelivered =
          String(biteshipFields.biteshipStatus || "").toLowerCase() === "delivered";

        const canConfirm = isBiteshipOrder
          ? bsDelivered || finalOrderStatus === "DELIVERED"
          : ["SHIPPED", "DELIVERED", "READY_FOR_PICKUP"].includes(finalOrderStatus);

        if (canConfirm) {
          await db.orm.orders.Order.where({ id: order.id }).update({
            orderStatus: "COMPLETED",
          });
          finalOrderStatus = "COMPLETED";
          autoConfirmedByQr = true;
          paymentEvents.emitOrderUpdated({
            orderId: order.id,
            slug: order.slug || generateOrderSlug(order.orderNumber),
            orderNumber: order.orderNumber,
            paymentStatus: order.paymentStatus,
            orderStatus: "COMPLETED",
            biteshipStatus: biteshipFields.biteshipStatus || null,
            trackingNumber: order.trackingNumber || null,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      return {
        id: order.id,
        slug: order.slug || generateOrderSlug(order.orderNumber),
        orderNumber: order.orderNumber,
        userName: user?.fullName || "Pelanggan",
        hniMemberId: user?.hniProfile?.hniMemberId || undefined,
        isAgentPriceApplied: order.isAgentPriceApplied,
        shippingType: order.shippingType,
        shippingCourier: order.shippingCourier || undefined,
        trackingNumber: order.trackingNumber || undefined,
        ...biteshipFields,
        autoConfirmedByQr,
        shippingAddressText: order.shippingAddressText || undefined,
        subtotal: order.subtotal,
        shippingCost: order.shippingCost,
        discountAmount: order.discountAmount,
        totalAmount: order.totalAmount,
        totalTpPoints: order.totalTpPoints,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        orderStatus: finalOrderStatus,
        rejectionReason: order.rejectionReason || undefined,
        dueDate: order.dueDate || undefined,
        notes: displayNotes,
        paymentUrl,
        xenditInvoiceId,
        paymentExpiredAt,
        vaNumber,
        bankCode,
        qrString,
        createdAt: order.createdAt,
        actedByUserId: order.actedByUserId || null,
        actedByName: order.actedByName || null,
        actedBySignatureCode: order.actedBySignatureCode || null,
        items,
      };
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.receipt_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async regeneratePaymentCode(orderId: string, lang: SupportedLanguage = "id") {
    try {
      const order = await db.orm.orders.Order.where({ id: orderId }).first();
      if (!order) {
        throw new AppError(t("checkout.order_not_found", {}, lang), 404);
      }
      if (
        order.orderStatus === "CANCELLED" ||
        order.orderStatus === "REJECTED" ||
        order.orderStatus === "COMPLETED"
      ) {
        throw new AppError(t("checkout.order_already_processed", {}, lang), 400);
      }

      if (!["PENDING_PAYMENT"].includes(order.orderStatus)) {
        throw new AppError(
          t("orders.cannot_regenerate_payment", {}, lang),
          400,
        );
      }

      const user = await db.orm.core_auth.User.where({ id: order.userId })
        .include("hniProfile")
        .first();

      const customerName = user?.fullName || "Pelanggan Tijarah";
      const customerEmail = user?.email || `order-${order.id}@tijarah.test`;
      const customerPhone = user?.phoneNumber || "08123456789";

      const expiryDate = new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ).toISOString();
      const newNotes: Record<string, any> = {
        ...(typeof order.notes === "string"
          ? JSON.parse(order.notes || "{}")
          : order.notes),
        userNotes: order.notes,
      };

      const method = order.paymentMethod;
      if (method.startsWith("VA_")) {
        const bankCode = method.replace("VA_", "");
        let vaNumber = "";
        const bankPrefixes: Record<string, string> = {
          BCA: "388",
          MANDIRI: "108",
          BNI: "009",
          BRI: "002",
          BSI: "451",
          PERMATA: "133",
          CIMB: "506",
          MUAMALAT: "147",
        };
        const prefix = bankPrefixes[bankCode] || "888";
        const suffix = String(
          Math.floor(Math.random() * 9000000000) + 1000000000,
        ).slice(0, 10 - prefix.length);
        vaNumber = `${prefix}${suffix}`;

        try {
          const vaRes = await xenditService.createFixedVA({
            externalId: order.id,
            bankCode,
            name: customerName,
            amount: order.totalAmount,
            expirationDate: expiryDate,
          });
          newNotes.vaNumber = vaRes.accountNumber;
          newNotes.bankCode = vaRes.bankCode;
        } catch (e) {
          newNotes.vaNumber = `${prefix}${String(Math.floor(Math.random() * 9000000000) + 1000000000).slice(0, 10 - prefix.length)}`;
          newNotes.bankCode = bankCode;
        }
      } else if (["QRIS", "QRIS_MOCKUP", "ONLINE_XENDIT"].includes(method)) {
        try {
          const qrRes = await xenditService.createQRIS({
            externalId: order.id,
            amount: order.totalAmount,
          });
          newNotes.qrString = qrRes.qrString;
        } catch (e) {
          newNotes.qrString = `00020101021226600016ID.CO.TIJARAH.WWW01189360000201112233440215${order.orderNumber}520${order.totalAmount}5802ID5919BC HNI BUKITTINGGI6011BUKITTINGGI61052611162230${Date.now()}6304ABCD`;
        }
        if (method === "ONLINE_XENDIT") {
          try {
            const invRes = await xenditService.createInvoice({
              externalId: order.id,
              amount: order.totalAmount,
              description: `Pesanan ${order.orderNumber}`,
              customerEmail,
              customerName,
              customerPhone,
              items: [],
            });
            newNotes.xenditInvoiceId = invRes.invoiceId;
            newNotes.paymentUrl = invRes.invoiceUrl;
          } catch (e) {
            console.error("Regenerate Xendit invoice error:", e);
          }
        }
      }

      newNotes.expiryDate = expiryDate;
      newNotes.regeneratedAt = new Date().toISOString();

      await db.orm.orders.Order.where({ id: order.id }).update({
        paymentStatus: "UNPAID",
        orderStatus: "PENDING_PAYMENT",
        notes: JSON.stringify(newNotes),
      });

      try {
        await notificationsService.createNotification({
          userId: order.userId,
          title: "Kode Pembayaran Diperbarui",
          message: `Kode pembayaran untuk pesanan #${order.orderNumber} telah dibuat ulang. Silakan lakukan pembayaran sebelum batas waktu habis.`,
          category: "ORDER_STATUS",
          referenceId: order.id,
        });
      } catch (e) {
        console.error("Regenerate payment notification error:", e);
      }

      return this.getOrderReceipt(order.id, lang);
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("checkout.receipt_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async verifyEsignature(token: string, lang: SupportedLanguage = "id") {
    const decoded = verifyEsignVerifyToken(String(token || "").trim());
    if (!decoded) {
      throw new AppError(
        lang === "en"
          ? "Invalid or tampered e-signature verification token. Please scan an official QR code."
          : "Token verifikasi e-signature tidak valid atau bukan berasal dari scan barcode resmi.",
        403,
      );
    }

    if (decoded.orderId) {
      const orderRes = await pool.query(
        `SELECT o.id, o."orderNumber", o."orderStatus", o."paymentStatus", o."paymentMethod",
                o."shippingType", o."shippingCourier", o."trackingNumber", o."shippingAddressText",
                o."recipientName", o."totalAmount", o.subtotal, o."shippingCost", o."discountAmount",
                o."totalTpPoints", o."createdAt", o."updatedAt",
                o.acted_by_user_id, o.acted_by_name, o.acted_by_signature_code
         FROM orders.orders o
         WHERE o.id = $1
         LIMIT 1`,
        [decoded.orderId],
      );
      const order = orderRes.rows[0];
      if (!order) {
        throw new AppError(
          lang === "en" ? "Order not found." : "Pesanan tidak ditemukan.",
          404,
        );
      }
      if (
        order.acted_by_signature_code &&
        order.acted_by_signature_code !== decoded.sigCode
      ) {
        throw new AppError(
          lang === "en"
            ? "E-signature code mismatch."
            : "Kode e-signature tidak cocok dengan catatan pesanan.",
          403,
        );
      }

      const itemsRes = await pool.query(
        `SELECT id, "productName", sku, qty, "unitPrice", "totalPrice", "tpPoints"
         FROM orders.order_items
         WHERE "orderId" = $1`,
        [order.id],
      );

      const sigRes = await pool.query(
        `SELECT id, title, signer_name, signer_role, verification_code, payload_hash, status, created_at
         FROM store.esignatures
         WHERE verification_code = $1
         LIMIT 1`,
        [decoded.sigCode],
      );
      const esig = sigRes.rows[0] || null;

      return {
        verified: true,
        type: "ORDER_ESIGN" as const,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.orderStatus,
          paymentStatus: order.paymentStatus,
          paymentMethod: order.paymentMethod,
          shippingType: order.shippingType,
          shippingCourier: order.shippingCourier,
          trackingNumber: order.trackingNumber,
          shippingAddressText: order.shippingAddressText,
          recipientName: order.recipientName,
          subtotal: Number(order.subtotal || 0),
          shippingCost: Number(order.shippingCost || 0),
          discountAmount: Number(order.discountAmount || 0),
          totalAmount: Number(order.totalAmount || 0),
          totalTpPoints: Number(order.totalTpPoints || 0),
          createdAt: order.createdAt,
          updatedAt: order.updatedAt,
          items: itemsRes.rows.map((it) => ({
            id: it.id,
            productName: it.productName,
            sku: it.sku,
            qty: Number(it.qty || 1),
            unitPrice: Number(it.unitPrice || 0),
            totalPrice: Number(it.totalPrice || 0),
            tpPoints: Number(it.tpPoints || 0),
          })),
        },
        approver: {
          name: order.acted_by_name || esig?.signer_name || decoded.signerName || "Petugas Resmi Toko",
          role: esig?.signer_role || "STAFF",
          signatureCode: order.acted_by_signature_code || decoded.sigCode,
          signatureTitle: esig?.title || "Pengesahan Pesanan Digital",
          payloadHash: esig?.payload_hash || null,
          signatureStatus: esig?.status || "ACTIVE",
          approvedAt: order.updatedAt || order.createdAt,
        },
      };
    }

    const sigRes = await pool.query(
      `SELECT id, title, signer_name, signer_role, verification_code, payload_hash, status, created_at
       FROM store.esignatures
       WHERE verification_code = $1
       LIMIT 1`,
      [decoded.sigCode],
    );
    const esig = sigRes.rows[0];
    if (!esig) {
      throw new AppError(
        lang === "en" ? "E-signature record not found." : "Data e-signature tidak ditemukan.",
        404,
      );
    }

    const recentOrdersRes = await pool.query(
      `SELECT id, "orderNumber", "recipientName", "orderStatus", "totalAmount", "updatedAt"
       FROM orders.orders
       WHERE acted_by_signature_code = $1
       ORDER BY "updatedAt" DESC
       LIMIT 10`,
      [decoded.sigCode],
    );

    return {
      verified: true,
      type: "STAFF_ESIGN" as const,
      approver: {
        name: esig.signer_name,
        role: esig.signer_role,
        signatureCode: esig.verification_code,
        signatureTitle: esig.title,
        payloadHash: esig.payload_hash,
        signatureStatus: esig.status,
        approvedAt: esig.created_at,
      },
      recentOrders: recentOrdersRes.rows.map((r) => ({
        id: r.id,
        orderNumber: r.orderNumber,
        recipientName: r.recipientName,
        orderStatus: r.orderStatus,
        totalAmount: Number(r.totalAmount || 0),
        updatedAt: r.updatedAt,
      })),
    };
  },
};
