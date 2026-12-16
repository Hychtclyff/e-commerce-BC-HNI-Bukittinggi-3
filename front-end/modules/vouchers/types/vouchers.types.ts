export type VoucherDiscountType = "FIXED" | "PERCENTAGE" | "PERCENT" | "SHIPPING_SUBSIDY";

export interface VoucherCustomRule {
  field: "SUBTOTAL" | "TOTAL_QTY" | "TOTAL_TP_POINTS";
  operator: ">=" | "<=" | "==";
  value: number;
}

export interface VoucherConditions {
  audienceTypes?: string[];
  targetAudience?: string;
  targetUserIds?: string[];
  minPurchaseCount?: number;
  minTransactionAmount?: number;
  maxDiscountAmount?: number;
  minItemsCount?: number;
  maxUsagePerUser?: number;
  allowedPaymentMethods?: string[];
  paymentMethodRestriction?: string;
  allowedCategories?: string[];
  categoryRestriction?: string;
  allowedProductSkus?: string[];
  requireAllAllowedSkus?: boolean;
  validFrom?: string;
  allowedDaysOfWeek?: number[];
  allowedShippingTypes?: string[];
  applicableChannels?: string[];
  autoApply?: boolean;
  stackable?: boolean;
  customRules?: VoucherCustomRule[];
}

export interface VoucherItem {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: VoucherDiscountType;
  discountValue: number;
  minPurchase: number;
  maxDiscount?: number;
  quota?: number;
  usedCount?: number;
  validFrom?: string;
  validUntil: string;
  isUsed?: boolean;
  isActive?: boolean;
  isClaimed?: boolean;
  userUsageCount?: number;
  conditions?: VoucherConditions;
}

export interface VoucherCartItemContext {
  productId?: string;
  sku?: string;
  category?: string;
  qty?: number;
  tpPoints?: number;
}

export interface ValidateVoucherRequest {
  code: string;
  subtotal: number;
  shippingCost?: number;
  userId?: string;
  paymentMethod?: string;
  shippingType?: string;
  channel?: string;
  items?: VoucherCartItemContext[];
}

export interface VoucherValidationResponse {
  valid?: boolean;
  message?: string;
  voucher?: VoucherItem;
  code?: string;
  title?: string;
  discountType?: VoucherDiscountType;
  discountAmount: number;
  finalSubtotal?: number;
  minPurchase?: number;
}
