const LIFECYCLE_STEP_INDEX_MAP: Record<string, number> = {
  PENDING_PAYMENT: 0,
  WAITING_APPROVAL: 0,
  PAID: 1,
  PROCESSING: 1,
  SHIPPED: 2,
  READY_FOR_PICKUP: 2,
  DELIVERED: 2,
  COMPLETED: 3,
};

/**
 * Maps an order status (including pickup and intermediate statuses) to its
 * 0-based index in the 4-step order lifecycle timeline:
 * 0: PENDING_PAYMENT, 1: PROCESSING, 2: SHIPPED / READY_FOR_PICKUP, 3: COMPLETED.
 * Returns -1 for terminal non-completed or unknown statuses (e.g., REJECTED, CANCELLED).
 */
export function getOrderLifecycleStepIndex(status: string | undefined | null): number {
  const normalized = String(status || "").trim().toUpperCase();
  return LIFECYCLE_STEP_INDEX_MAP[normalized] ?? -1;
}
