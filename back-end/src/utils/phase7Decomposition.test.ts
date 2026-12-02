// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import { pool } from "@/prisma/db";
import { storeService } from "@/modules/store/store.service";
import { storeMetricsService } from "@/modules/store/domains/storeMetrics.service";

const restores: Array<() => void> = [];

afterEach(() => {
  while (restores.length > 0) {
    const restore = restores.pop();
    try {
      restore?.();
    } catch {
      // ignore cleanup error
    }
  }
});

describe("Fase 7: Dekomposisi Monolit Unit Tests", () => {
  it("skenario positif: storeService.getMetrics mendelegasikan ke domain storeMetricsService secara konsisten", async () => {
    const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
      const text = String(sql);
      if (text.includes("FROM orders.orders")) {
        return { rows: [{ total_orders: 12, total_revenue: 1500000, pending_approval: 2, pending_shipment: 3 }] } as any;
      }
      if (text.includes("FROM products.products")) {
        return { rows: [{ total_sku: 40, low_stock: 4 }] } as any;
      }
      return { rows: [{ pending_credit: 1 }] } as any;
    });
    restores.push(() => poolSpy.mockRestore());

    const viaFacade = await storeService.getMetrics();
    const viaDomain = await storeMetricsService.getMetrics();

    expect(viaFacade).toEqual(viaDomain);
    expect(viaFacade.totalRevenue).toBe(1500000);
    expect(viaFacade.pendingApprovalCount).toBe(2);
    expect(viaFacade.lowStockCount).toBe(4);
  });

  it("skenario negatif: storeMetricsService melempar error jika query database gagal", async () => {
    const poolSpy = spyOn(pool, "query").mockRejectedValueOnce(new Error("DB metrics timeout"));
    restores.push(() => poolSpy.mockRestore());

    await expect(storeService.getMetrics()).rejects.toThrow("DB metrics timeout");
  });
});
