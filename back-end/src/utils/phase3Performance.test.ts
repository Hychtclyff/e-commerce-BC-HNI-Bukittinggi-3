// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import { db, pool } from "@/prisma/db";
import { ordersService } from "@/modules/orders/orders.service";
import { storeService } from "@/modules/store/store.service";
import { hsisSyncService } from "@/modules/store/hsisSync.service";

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

describe("Fase 3: Eliminasi N+1, Paginasi SQL & Performa Unit Tests", () => {
  describe("3.1 ordersService.getUserOrders & getStatusCounts", () => {
    it("skenario positif: memakai SQL LIMIT/OFFSET, COUNT FILTER, dan batch OrderItem (tanpa N+1 atau DDL)", async () => {
      const queries: Array<{ sql: string; params: any[] }> = [];
      const orderAllSpy = spyOn(db.orm.orders.Order, "all");
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any, params?: any[]) => {
        const text = String(sql);
        queries.push({ sql: text, params: params || [] });

        if (text.includes("COUNT(*) FILTER")) {
          return {
            rows: [{ ALL: 2, PENDING_PAYMENT: 1, WAITING_APPROVAL: 0, PROCESSING: 1, READY_FOR_PICKUP: 0, SHIPPED: 0, DELIVERED: 0, COMPLETED: 0, REJECTED: 0, CANCELLED: 0 }],
          } as any;
        }
        if (text.includes("FROM orders.orders o")) {
          return {
            rows: [
              {
                id: "ord-1",
                slug: "ord-1",
                orderNumber: "ORD-1",
                createdAt: "2026-12-01T10:00:00Z",
                orderStatus: "PROCESSING",
                paymentMethod: "VA_BCA",
                paymentStatus: "PAID",
                shippingType: "DELIVERY",
                totalAmount: 100000,
                totalTpPoints: 10,
                _total_count: 2,
              },
              {
                id: "ord-2",
                slug: "ord-2",
                orderNumber: "ORD-2",
                createdAt: "2026-12-01T09:00:00Z",
                orderStatus: "PENDING_PAYMENT",
                paymentMethod: "QRIS",
                paymentStatus: "UNPAID",
                shippingType: "PICKUP",
                totalAmount: 50000,
                totalTpPoints: 5,
                _total_count: 2,
              },
            ],
          } as any;
        }
        if (text.includes("FROM orders.order_items")) {
          return {
            rows: [
              { id: "oi-1", orderId: "ord-1", productId: "p1", productName: "Madu HNI", qty: 1, unitPrice: 100000, tpPoints: 10, totalPrice: 100000 },
              { id: "oi-2", orderId: "ord-2", productId: "p2", productName: "Kopi Sevel", qty: 1, unitPrice: 50000, tpPoints: 5, totalPrice: 50000 },
            ],
          } as any;
        }
        return { rows: [] } as any;
      });

      restores.push(() => {
        orderAllSpy.mockRestore();
        poolSpy.mockRestore();
      });

      const res = await ordersService.getUserOrders("u1", { page: 1, limit: 10, status: "ALL" } as any);

      expect(orderAllSpy).not.toHaveBeenCalled();
      expect(queries.some((q) => q.sql.includes("ALTER TABLE"))).toBe(false);
      expect(queries.filter((q) => q.sql.includes("FROM orders.order_items")).length).toBe(1);
      expect(res.data.length).toBe(2);
      expect(res.data[0].previewItems[0].productName).toBe("Madu HNI");
      expect(res.meta.totalItems).toBe(2);
      expect(res.meta.countsPerStatus.PROCESSING).toBe(1);
    });

    it("skenario negatif: order kosong tidak memicu query order_items dan error DB melempar AppError 500", async () => {
      const queries: string[] = [];
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        const text = String(sql);
        queries.push(text);
        if (text.includes("COUNT(*) FILTER")) {
          return { rows: [{ ALL: 0 }] } as any;
        }
        return { rows: [] } as any;
      });
      restores.push(() => poolSpy.mockRestore());

      const emptyRes = await ordersService.getUserOrders("u-empty", { page: 1, limit: 10 } as any);
      expect(emptyRes.data).toEqual([]);
      expect(emptyRes.meta.totalItems).toBe(0);
      expect(queries.some((q) => q.includes("FROM orders.order_items"))).toBe(false);

      poolSpy.mockRejectedValueOnce(new Error("DB connection lost"));
      await expect(
        ordersService.getUserOrders("u-err", { page: 1, limit: 10 } as any)
      ).rejects.toMatchObject({ statusCode: 500 });
    });
  });

  describe("3.2 storeService.getOrders (SQL Pagination & No Runtime DDL)", () => {
    it("skenario positif: menerapkan filter status/search dan LIMIT/OFFSET tanpa ALTER TABLE", async () => {
      let capturedSql = "";
      let capturedParams: any[] = [];
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any, params?: any[]) => {
        capturedSql = String(sql);
        capturedParams = params || [];
        return { rows: [] } as any;
      });
      restores.push(() => poolSpy.mockRestore());

      await storeService.getOrders({ page: 2, limit: 25, status: "PROCESSING", search: "Budi" });

      expect(capturedSql.includes("ALTER TABLE")).toBe(false);
      expect(capturedSql).toContain("LIMIT $3 OFFSET $4");
      expect(capturedParams).toEqual(["PROCESSING", "%Budi%", 25, 25]);
    });

    it("skenario negatif: melakukan clamp pada page negatif dan limit berlebih (maks 200)", async () => {
      let capturedParams: any[] = [];
      const poolSpy = spyOn(pool, "query").mockImplementation(async (_sql: any, params?: any[]) => {
        capturedParams = params || [];
        return { rows: [] } as any;
      });
      restores.push(() => poolSpy.mockRestore());

      await storeService.getOrders({ page: -5, limit: 9999 });
      expect(capturedParams).toEqual([200, 0]);
    });
  });

  describe("3.3 hsisSyncService (Tanpa Order.all() & Batch Query)", () => {
    it("skenario positif: getPendingHsisOrders & getOfflineHsisOrders memakai batch query tanpa Order.all()", async () => {
      const orderAllSpy = spyOn(db.orm.orders.Order, "all");
      const queries: string[] = [];
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        const text = String(sql);
        queries.push(text);
        if (text.includes("FROM orders.orders")) {
          return {
            rows: [
              {
                id: "ord-h1",
                orderNumber: "ORD-H1",
                createdAt: "2026-12-01T10:00:00Z",
                orderStatus: "PROCESSING",
                paymentStatus: "PAID",
                totalAmount: 75000,
                totalTpPoints: 15,
                userFullName: "Siti",
                profileHniMemberId: "009988",
              },
            ],
          } as any;
        }
        if (text.includes("FROM orders.order_items")) {
          return {
            rows: [
              { orderId: "ord-h1", productId: "p1", sku: "HNI-01", productName: "Madu", qty: 1, unitPrice: 75000, totalPrice: 75000 },
            ],
          } as any;
        }
        return { rows: [] } as any;
      });
      restores.push(() => {
        orderAllSpy.mockRestore();
        poolSpy.mockRestore();
      });

      const pending = await hsisSyncService.getPendingHsisOrders();
      const offline = await hsisSyncService.getOfflineHsisOrders();

      expect(orderAllSpy).not.toHaveBeenCalled();
      expect(pending.length).toBe(1);
      expect(pending[0].hniMemberId).toBe("009988");
      expect(pending[0].items.length).toBe(1);
      expect(offline.length).toBe(1);
      expect(queries.filter((q) => q.includes("FROM orders.order_items") && q.includes("ANY($1::text[])")).length).toBe(2);
    });

    it("skenario negatif: jika tidak ada order pending/offline, tidak memanggil query order_items", async () => {
      const queries: string[] = [];
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        queries.push(String(sql));
        return { rows: [] } as any;
      });
      restores.push(() => poolSpy.mockRestore());

      const pending = await hsisSyncService.getPendingHsisOrders();
      const offline = await hsisSyncService.getOfflineHsisOrders();

      expect(pending).toEqual([]);
      expect(offline).toEqual([]);
      expect(queries.some((q) => q.includes("FROM orders.order_items"))).toBe(false);
    });
  });
});
