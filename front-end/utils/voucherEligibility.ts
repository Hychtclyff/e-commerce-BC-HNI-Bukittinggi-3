import { VoucherCartItemContext, VoucherItem } from "@/modules/vouchers/types/vouchers.types";
import { formatCurrency } from "./formatters";

const DAY_NAMES_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export interface VoucherEligibilityContext {
  subtotal: number;
  shippingType?: string;
  paymentMethod?: string;
  channel?: string;
  userId?: string;
  isAgent?: boolean;
  completedOrdersCount?: number;
  items?: VoucherCartItemContext[];
}

function normalizeCategoryGroup(raw?: string): string[] {
  const val = String(raw || "").trim().toUpperCase();
  if (!val) return [];
  if (val.includes("HERBAL") || val.includes("KESEHATAN") || val.includes("HEALTH")) {
    return [val, "HERBAL", "KESEHATAN"];
  }
  if (val.includes("COSMETIC") || val.includes("KOSMETIK") || val.includes("SKINCARE") || val.includes("BEAUTY")) {
    return [val, "COSMETIC", "KOSMETIK", "SKINCARE"];
  }
  if (val.includes("FOOD") || val.includes("BEVERAGE") || val.includes("MINUMAN") || val.includes("MAKANAN")) {
    return [val, "FOOD", "BEVERAGE", "FOOD_BEVERAGE"];
  }
  return [val];
}

/**
 * Mengembalikan alasan pelanggaran syarat voucher (null jika memenuhi semua syarat).
 */
export function getVoucherViolationReason(
  voucher: VoucherItem,
  ctx: VoucherEligibilityContext
): string | null {
  const nowMs = Date.now();
  const cond = voucher.conditions || {};

  if (voucher.isActive === false) {
    return "Voucher sedang tidak aktif";
  }

  if (voucher.validUntil) {
    const untilMs = new Date(voucher.validUntil).getTime();
    if (!Number.isNaN(untilMs) && untilMs < nowMs) {
      return "Masa berlaku voucher sudah berakhir";
    }
  }

  const validFrom = cond.validFrom || voucher.validFrom;
  if (validFrom) {
    const fromMs = new Date(validFrom).getTime();
    if (!Number.isNaN(fromMs) && nowMs < fromMs) {
      return `Belum berlaku (mulai ${new Date(validFrom).toLocaleDateString("id-ID")})`;
    }
  }

  const quota = Number(voucher.quota ?? 0);
  const usedCount = Number(voucher.usedCount ?? 0);
  if (quota > 0 && usedCount >= quota) {
    return "Kuota pemakaian voucher sudah habis";
  }

  const maxUsagePerUser = Number(cond.maxUsagePerUser ?? 1);
  if (voucher.isUsed || (voucher.userUsageCount !== undefined && maxUsagePerUser > 0 && voucher.userUsageCount >= maxUsagePerUser)) {
    return "Voucher sudah mencapai batas pemakaian per akun";
  }

  const channel = (ctx.channel || "ONLINE").toUpperCase();
  if (Array.isArray(cond.applicableChannels) && cond.applicableChannels.length > 0) {
    const allowedChannels = cond.applicableChannels.map((c) => String(c).toUpperCase());
    if (!allowedChannels.includes(channel)) {
      return `Khusus transaksi ${allowedChannels.join(" / ")}`;
    }
  }

  if (Array.isArray(cond.allowedDaysOfWeek) && cond.allowedDaysOfWeek.length > 0) {
    const allowedDays = cond.allowedDaysOfWeek.map((d) => Number(d)).filter((d) => !Number.isNaN(d));
    const wibNow = new Date(nowMs + 7 * 60 * 60 * 1000);
    const todayDay = wibNow.getUTCDay();
    if (allowedDays.length > 0 && !allowedDays.includes(todayDay)) {
      const dayLabels = allowedDays.map((d) => DAY_NAMES_ID[d] || String(d)).join(", ");
      return `Tidak sesuai jadwal (khusus hari ${dayLabels})`;
    }
  }

  const audiences =
    Array.isArray(cond.audienceTypes) && cond.audienceTypes.length > 0
      ? cond.audienceTypes
      : cond.targetAudience && cond.targetAudience !== "ALL"
      ? [cond.targetAudience]
      : [];

  if (audiences.includes("SPECIFIC_USERS")) {
    const allowedUsers = cond.targetUserIds || [];
    if (!ctx.userId || !allowedUsers.includes(ctx.userId)) {
      return "Voucher khusus pengguna terpilih";
    }
  }
  if (ctx.isAgent !== undefined) {
    if (audiences.includes("AGENTS_ONLY") && !ctx.isAgent) {
      return "Khusus Agen / Mitra HNI";
    }
    if (audiences.includes("CONSUMERS_ONLY") && ctx.isAgent) {
      return "Khusus Konsumen Reguler";
    }
  }
  if (ctx.completedOrdersCount !== undefined) {
    if (audiences.includes("FIRST_TIME_BUYER") && ctx.completedOrdersCount > 0) {
      return "Khusus pembeli pertama";
    }
    if (cond.minPurchaseCount && cond.minPurchaseCount > 0 && ctx.completedOrdersCount < cond.minPurchaseCount) {
      return `Minimal ${cond.minPurchaseCount} transaksi selesai`;
    }
  }

  if (Array.isArray(cond.allowedShippingTypes) && cond.allowedShippingTypes.length > 0 && ctx.shippingType) {
    const allowed = cond.allowedShippingTypes.map((s) => s.toUpperCase());
    if (!allowed.includes(ctx.shippingType.toUpperCase())) {
      return `Khusus pengiriman ${allowed.join(" / ")}`;
    }
  }

  const allowedPayments =
    Array.isArray(cond.allowedPaymentMethods) && cond.allowedPaymentMethods.length > 0
      ? cond.allowedPaymentMethods
      : cond.paymentMethodRestriction && cond.paymentMethodRestriction !== "ALL"
      ? [cond.paymentMethodRestriction]
      : [];
  if (allowedPayments.length > 0 && ctx.paymentMethod) {
    const allowed = allowedPayments.map((p) => p.toUpperCase());
    const pm = ctx.paymentMethod.toUpperCase();
    const groups: string[] = [pm];
    if (pm === "CASH_STORE" || pm === "CASH_ONLY" || pm === "COD") {
      groups.push("CASH_STORE", "CASH_ONLY");
    } else if (pm === "QRIS" || pm === "QRIS_MOCKUP" || pm === "TRANSFER_QRIS" || pm.startsWith("EWALLET_")) {
      groups.push("QRIS", "QRIS_MOCKUP", "TRANSFER_QRIS");
    } else if (pm.startsWith("VA_") || pm === "BANK_TRANSFER_MOCKUP") {
      groups.push("BANK_TRANSFER_MOCKUP", "TRANSFER_QRIS");
    } else if (pm === "ONLINE_XENDIT") {
      groups.push("QRIS", "QRIS_MOCKUP", "BANK_TRANSFER_MOCKUP", "TRANSFER_QRIS");
    }
    if (!allowed.some((ap) => groups.includes(ap))) {
      return `Khusus metode bayar ${allowed.join(" / ")}`;
    }
  }

  const minPurchase = Math.max(Number(voucher.minPurchase || 0), Number(cond.minTransactionAmount || 0));
  if (ctx.subtotal < minPurchase) {
    return `Minimal belanja ${formatCurrency(minPurchase)}`;
  }

  if (ctx.items !== undefined) {
    const items = ctx.items;
    const totalQty = items.reduce((s, it) => s + Number(it.qty || 1), 0);
    const totalTpPoints = items.reduce((s, it) => s + Number(it.tpPoints || 0) * Number(it.qty || 1), 0);

    if (cond.minItemsCount && cond.minItemsCount > 1 && totalQty < cond.minItemsCount) {
      return `Minimal ${cond.minItemsCount} item di keranjang`;
    }

    const allowedCats =
      Array.isArray(cond.allowedCategories) && cond.allowedCategories.length > 0
        ? cond.allowedCategories
        : cond.categoryRestriction && cond.categoryRestriction !== "ALL"
        ? [cond.categoryRestriction]
        : [];
    if (allowedCats.length > 0) {
      const hasMatchingCategory = items.some((it) => {
        const groups = normalizeCategoryGroup(it.category);
        return allowedCats.some((ac) => groups.includes(ac.toUpperCase()));
      });
      if (!hasMatchingCategory) {
        return `Khusus kategori ${allowedCats.join(", ")}`;
      }
    }

    if (Array.isArray(cond.allowedProductSkus) && cond.allowedProductSkus.length > 0) {
      const requiredSkus = cond.allowedProductSkus
        .map((s) => String(s || "").trim().toUpperCase())
        .filter(Boolean);
      const cartSkuSet = new Set(items.map((it) => String(it.sku || "").trim().toUpperCase()).filter(Boolean));
      if (cond.requireAllAllowedSkus) {
        if (!requiredSkus.every((sku) => cartSkuSet.has(sku))) {
          return "Produk paket bundling voucher belum lengkap";
        }
      } else if (!requiredSkus.some((sku) => cartSkuSet.has(sku))) {
        return "Produk di keranjang tidak memenuhi syarat SKU voucher";
      }
    }

    if (Array.isArray(cond.customRules) && cond.customRules.length > 0) {
      for (const rule of cond.customRules) {
        const actual =
          rule.field === "SUBTOTAL"
            ? ctx.subtotal
            : rule.field === "TOTAL_QTY"
            ? totalQty
            : totalTpPoints;
        const targetVal = Number(rule.value || 0);
        const pass =
          rule.operator === ">="
            ? actual >= targetVal
            : rule.operator === "<="
            ? actual <= targetVal
            : actual === targetVal;
        if (!pass) {
          return `Syarat ${rule.field} ${rule.operator} ${targetVal} belum terpenuhi`;
        }
      }
    }
  } else if (Array.isArray(cond.customRules) && cond.customRules.length > 0) {
    for (const rule of cond.customRules) {
      if (rule.field !== "SUBTOTAL") continue;
      const targetVal = Number(rule.value || 0);
      const pass =
        rule.operator === ">="
          ? ctx.subtotal >= targetVal
          : rule.operator === "<="
          ? ctx.subtotal <= targetVal
          : ctx.subtotal === targetVal;
      if (!pass) {
        return `Syarat SUBTOTAL ${rule.operator} ${formatCurrency(targetVal)} belum terpenuhi`;
      }
    }
  }

  return null;
}
