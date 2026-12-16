// @ts-ignore - bun:test types provided by bun runtime
import { describe, expect, it } from "bun:test";
import { restoreOrderItemsStock, restoreVoucherQuotaByCode, type SqlExecutor } from "./stockSync";

describe("stockSync helper", () => {
  it("restores HNI stock + physical_stock and falls back to non_hni_products", async () => {
    const queries: Array<{ text: string; values?: any[] }> = [];
    const mockExecutor: SqlExecutor = {
      async query(text: string, values?: any[]) {
        queries.push({ text, values });
        if (text.includes("FROM orders.order_items")) {
          return {
            rows: [
              { productId: "hni-1", sku: "SKU-1", qty: 2 },
              { productId: "non-hni-1", sku: "NH-1", qty: 3 },
            ],
          };
        }
        if (text.includes("UPDATE products.products") && values?.[1] === "hni-1") {
          return { rows: [{ id: "hni-1" }], rowCount: 1 };
        }
        if (text.includes("UPDATE products.products") && values?.[1] === "non-hni-1") {
          return { rows: [], rowCount: 0 };
        }
        if (text.includes("UPDATE store.non_hni_products") && values?.[1] === "non-hni-1") {
          return { rows: [{ id: "non-hni-1" }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      },
    };

    const total = await restoreOrderItemsStock("ord-1", mockExecutor);
    expect(total).toBe(5);
    expect(queries.some((q) => q.text.includes("physical_stock = COALESCE(physical_stock, stock) + $1"))).toBe(true);
    expect(queries.some((q) => q.text.includes("UPDATE store.non_hni_products") && q.values?.[1] === "non-hni-1")).toBe(true);
  });

  it("restores voucher quota when voucherCode is provided", async () => {
    const queries: Array<{ text: string; values?: any[] }> = [];
    const mockExecutor: SqlExecutor = {
      async query(text: string, values?: any[]) {
        queries.push({ text, values });
        return { rows: [], rowCount: 1 };
      },
    };

    await restoreVoucherQuotaByCode("PROMO10", mockExecutor);
    await restoreVoucherQuotaByCode(null, mockExecutor);
    expect(queries.length).toBe(1);
    expect(queries[0].values).toEqual(["PROMO10"]);
  });
});
