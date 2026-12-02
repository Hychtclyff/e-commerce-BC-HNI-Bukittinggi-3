import {
  OrderStatusType,
  ShippingType,
  PaymentMethodType,
  CheckoutPayload,
  OrderReceiptResponse,
  VoucherItem,
  CheckoutItem,
} from "@/types/checkout.types";

export interface IProductKnowledgeInfo {
  id: string;
  benefits?: string | null;
  composition?: string | null;
  bpomNumber?: string | null;
  halalStatus?: string | null;
  usageGuidelines?: string | null;
}

export interface IRelatedArticle {
  id: string;
  title: string;
  titleEn?: string | null;
  slug: string;
  summary?: string | null;
  summaryEn?: string | null;
  category?: string;
  thumbnailUrl?: string | null;
  publishedAt?: string | null;
}

export interface ShopProduct {
  id: string;
  name: string;
  sku?: string;
  category: string;
  categoryKey?: string;
  agentPrice: number;
  normalPrice: number;
  tpPoints: number;
  stock: number;
  imageUrl?: string;
  rating?: string;
  sold?: string;
  description?: string;
  isSeparable?: boolean;
  defaultBreakdownQty?: number | null;
  isFraction?: boolean;
  parentProductId?: string | null;
  allowAgentPrice?: boolean;
  knowledge?: IProductKnowledgeInfo | null;
  relatedArticles?: IRelatedArticle[];
}

export interface CartItem {
  product: ShopProduct;
  qty: number;
}

export type {
  OrderStatusType,
  ShippingType,
  PaymentMethodType,
  CheckoutPayload,
  OrderReceiptResponse,
  VoucherItem,
  CheckoutItem,
};
