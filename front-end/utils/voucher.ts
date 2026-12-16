/**
 * Voucher discount calculation helper conforming to FEATURE_SHOPPING_CHECKOUT_FE.md
 */

export interface VoucherDiscountCalculationInput {
  discountType: "FIXED" | "PERCENTAGE" | "PERCENT" | "SHIPPING_SUBSIDY" | string;
  discountValue: number;
  maxDiscount?: number;
  minPurchase: number;
  conditions?: {
    minTransactionAmount?: number;
    maxDiscountAmount?: number;
  };
}

/**
 * Calculates voucher discount based on subtotal, shipping cost, and voucher rules
 */
export const calculateVoucherDiscount = (
  voucher: VoucherDiscountCalculationInput,
  subtotal: number,
  shippingCost: number
): number => {
  if (!voucher) return 0;

  const effectiveMinPurchase = Math.max(
    Number(voucher.minPurchase || 0),
    Number(voucher.conditions?.minTransactionAmount || 0)
  );
  if (subtotal < effectiveMinPurchase) return 0;

  const maxCap =
    Number(voucher.conditions?.maxDiscountAmount || 0) > 0
      ? Number(voucher.conditions?.maxDiscountAmount)
      : voucher.maxDiscount
      ? Number(voucher.maxDiscount)
      : undefined;

  const type = String(voucher.discountType || "").toUpperCase();

  if (type === "FIXED") {
    const base = Math.min(voucher.discountValue, subtotal);
    return maxCap ? Math.min(base, maxCap) : base;
  }

  if (type === "PERCENTAGE" || type === "PERCENT") {
    const calculated = (subtotal * voucher.discountValue) / 100;
    return maxCap ? Math.min(calculated, maxCap) : calculated;
  }

  if (type === "SHIPPING_SUBSIDY") {
    const base = Math.min(voucher.discountValue, shippingCost);
    return maxCap ? Math.min(base, maxCap) : base;
  }

  return 0;
};
