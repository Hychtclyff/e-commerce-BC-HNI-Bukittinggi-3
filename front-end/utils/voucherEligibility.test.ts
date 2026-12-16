// @ts-ignore - bun:test types provided by bun runtime
import { describe, expect, it } from "bun:test";
import { getVoucherViolationReason } from "./voucherEligibility";
import { calculateVoucherDiscount } from "./voucher";
import { VoucherItem } from "@/modules/vouchers/types/vouchers.types";

const baseVoucher: VoucherItem = {
  id: "v1",
  code: "TEST10",
  title: "Test Voucher",
  description: "Test",
  discountType: "PERCENTAGE",
  discountValue: 10,
  minPurchase: 50000,
  maxDiscount: 20000,
  validUntil: new Date(Date.now() + 86400000).toISOString(),
  isActive: true,
};

describe("getVoucherViolationReason", () => {
  it("checks applicableChannels for ONLINE", () => {
    const v: VoucherItem = {
      ...baseVoucher,
      conditions: { applicableChannels: ["POS_CASHIER"] },
    };
    expect(getVoucherViolationReason(v, { subtotal: 100000, channel: "ONLINE" })).toContain("POS_CASHIER");
    expect(getVoucherViolationReason(v, { subtotal: 100000, channel: "POS_CASHIER" })).toBeNull();
  });

  it("checks audienceTypes (AGENTS_ONLY, CONSUMERS_ONLY, SPECIFIC_USERS)", () => {
    const vAgent: VoucherItem = {
      ...baseVoucher,
      conditions: { audienceTypes: ["AGENTS_ONLY"] },
    };
    expect(getVoucherViolationReason(vAgent, { subtotal: 100000, isAgent: false })).toContain("Agen");
    expect(getVoucherViolationReason(vAgent, { subtotal: 100000, isAgent: true })).toBeNull();

    const vSpecific: VoucherItem = {
      ...baseVoucher,
      conditions: { audienceTypes: ["SPECIFIC_USERS"], targetUserIds: ["u1"] },
    };
    expect(getVoucherViolationReason(vSpecific, { subtotal: 100000, userId: "u2" })).toContain("terpilih");
    expect(getVoucherViolationReason(vSpecific, { subtotal: 100000, userId: "u1" })).toBeNull();
  });

  it("checks minItemsCount, allowedCategories, allowedProductSkus, and requireAllAllowedSkus", () => {
    const vBundle: VoucherItem = {
      ...baseVoucher,
      conditions: {
        minItemsCount: 2,
        allowedProductSkus: ["SKU-A", "SKU-B"],
        requireAllAllowedSkus: true,
      },
    };
    expect(
      getVoucherViolationReason(vBundle, {
        subtotal: 100000,
        items: [{ sku: "SKU-A", qty: 1 }],
      })
    ).toContain("Minimal 2 item");

    expect(
      getVoucherViolationReason(vBundle, {
        subtotal: 100000,
        items: [{ sku: "SKU-A", qty: 2 }],
      })
    ).toContain("bundling");

    expect(
      getVoucherViolationReason(vBundle, {
        subtotal: 100000,
        items: [
          { sku: "SKU-A", qty: 1 },
          { sku: "SKU-B", qty: 1 },
        ],
      })
    ).toBeNull();
  });

  it("checks customRules for TOTAL_TP_POINTS", () => {
    const vTp: VoucherItem = {
      ...baseVoucher,
      conditions: {
        customRules: [{ field: "TOTAL_TP_POINTS", operator: ">=", value: 50 }],
      },
    };
    expect(
      getVoucherViolationReason(vTp, {
        subtotal: 100000,
        items: [{ qty: 2, tpPoints: 10 }],
      })
    ).toContain("TOTAL_TP_POINTS");

    expect(
      getVoucherViolationReason(vTp, {
        subtotal: 100000,
        items: [{ qty: 5, tpPoints: 10 }],
      })
    ).toBeNull();
  });
});

describe("calculateVoucherDiscount", () => {
  it("respects PERCENT alias, conditions.minTransactionAmount, and conditions.maxDiscountAmount", () => {
    const v = {
      discountType: "PERCENT",
      discountValue: 20,
      minPurchase: 50000,
      conditions: {
        minTransactionAmount: 100000,
        maxDiscountAmount: 15000,
      },
    };
    expect(calculateVoucherDiscount(v, 80000, 0)).toBe(0);
    expect(calculateVoucherDiscount(v, 100000, 0)).toBe(15000);
  });

  it("caps SHIPPING_SUBSIDY by shippingCost", () => {
    const v = {
      discountType: "SHIPPING_SUBSIDY",
      discountValue: 20000,
      minPurchase: 50000,
    };
    expect(calculateVoucherDiscount(v, 100000, 12000)).toBe(12000);
  });
});
