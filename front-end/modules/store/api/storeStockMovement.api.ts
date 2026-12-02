import { apiClient } from "@/lib/axios/client";

export type StockMovementType =
  | "PERSONAL_USE"
  | "UNPOSTED_DEBT"
  | "NON_AGENT_SALE"
  | "FRACTION_BREAKDOWN";

export interface IStockMovementRow {
  id: string;
  productId: string;
  productName: string;
  movementType: StockMovementType;
  qty: number;
  targetProductId?: string | null;
  addedChildQty?: number;
  recipientOrDebtor?: string | null;
  notes?: string | null;
  hsisSyncStatus: "NOT_APPLICABLE" | "PENDING_HSIS" | "POSTED";
  hsisInvoiceId?: string | null;
  actorEmail?: string | null;
  createdAt: string;
}

export interface RecordStockMovementPayload {
  productId: string;
  movementType: StockMovementType;
  qty: number;
  targetProductId?: string;
  breakdownQty?: number;
  recipientOrDebtorName?: string;
  notes?: string;
}

export const storeStockMovementApi = {
  async listMovements(limit = 30): Promise<IStockMovementRow[]> {
    const res: any = await apiClient.get(`/store/stock-movements?limit=${limit}`);
    const rows = res?.data?.data || res?.data || [];
    return Array.isArray(rows) ? rows : [];
  },

  async recordMovement(payload: RecordStockMovementPayload) {
    const res = await apiClient.post("/store/stock-movements", payload);
    return res.data;
  },

  async markHsisPosted(id: string, hsisInvoiceId?: string) {
    const res = await apiClient.patch(`/store/stock-movements/${id}/hsis-posted`, {
      hsisInvoiceId,
    });
    return res.data;
  },
};
