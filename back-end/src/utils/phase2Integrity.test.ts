// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import { db, pool } from "@/prisma/db";
import { checkoutService } from "@/modules/checkout/checkout.service";
import { notificationsService } from "@/modules/notifications/notifications.service";
import { storeService } from "@/modules/store/store.service";
import { cancelExpiredOrders } from "@/modules/orders/expireOrders";
import { expirePendingPayments } from "@/cron/expireOrders";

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

describe("Fase 2: Data Integrity & Cron Fix Unit Tests", () => {
  describe("2.1 ACID Transaction Checkout (Kasbon FOR UPDATE & Atomic Stock)", () => {
    it("skenario positif: checkout B2B_CREDIT mengeksekusi BEGIN -> FOR UPDATE -> UPDATE stock >= qty -> COMMIT", async () => {
      const executedSql: string[] = [];
      let released = false;

      const userMock = { id: "u1", fullName: "Agen Budi", userType: "AGENT", hniProfile: { isVerified: true, hniMemberId: "001" } };
      const prodMock = {
        id: "p1",
        sku: "HNI-01",
        name: "Madu HNI",
        category: "HERBAL",
        normalPrice: 100000,
        agentPrice: 80000,
        tpPoints: 10,
        stock: 10,
        isActive: true,
        allowAgentPrice: true,
      };
      const creditMock = {
        id: "cp-1",
        userId: "u1",
        status: "ACTIVE",
        isLocked: false,
        currentBalance: 500000,
        usedBalance: 0,
        dueDate: null,
      };

      const userSpy = spyOn(db.orm.core_auth.User, "where").mockReturnValue({
        include: () => ({ first: async () => userMock }),
      } as any);
      const prodSpy = spyOn(db.orm.products.Product, "where").mockReturnValue({
        first: async () => prodMock,
      } as any);
      const cpSpy = spyOn(db.orm.b2b_credit.CreditProfile, "where").mockReturnValue({
        first: async () => creditMock,
      } as any);
      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          executedSql.push(sql.trim());
          if (sql.includes("FOR UPDATE")) return { rows: [creditMock] };
          if (sql.includes("UPDATE products.products")) return { rowCount: 1, rows: [{ id: "p1" }] };
          if (sql.includes("INSERT INTO orders.orders")) {
            return { rows: [{ id: "ord-1", orderNumber: "ORD/20261202/BC3-1111", slug: "ord-1" }] };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);
      const notifSpy = spyOn(notificationsService, "createNotification").mockResolvedValue({} as any);
      const receiptSpy = spyOn(checkoutService, "getOrderReceipt").mockResolvedValue({ orderId: "ord-1" } as any);

      restores.push(() => {
        userSpy.mockRestore();
        prodSpy.mockRestore();
        cpSpy.mockRestore();
        poolSpy.mockRestore();
        notifSpy.mockRestore();
        receiptSpy.mockRestore();
      });

      const res: any = await checkoutService.processCheckout("u1", {
        items: [{ productId: "p1", qty: 2 }],
        shippingType: "PICKUP",
        paymentMethod: "B2B_CREDIT",
      } as any);

      expect(res.orderId).toBe("ord-1");
      expect(executedSql[0]).toBe("BEGIN");
      expect(executedSql.some((s) => s.includes("FOR UPDATE"))).toBe(true);
      expect(executedSql.some((s) => s.includes("stock = stock - $1") && s.includes("stock >= $1"))).toBe(true);
      expect(executedSql[executedSql.length - 1]).toBe("COMMIT");
      expect(released).toBe(true);
    });

    it("skenario negatif: stok habis secara konkuren di dalam transaksi memicu ROLLBACK (tidak ada COMMIT)", async () => {
      const executedSql: string[] = [];
      let released = false;

      const userMock = { id: "u1", fullName: "Budi", userType: "CUSTOMER", hniProfile: null };
      const prodMock = {
        id: "p1",
        sku: "HNI-01",
        name: "Madu HNI",
        category: "HERBAL",
        normalPrice: 100000,
        agentPrice: 80000,
        tpPoints: 10,
        stock: 5,
        isActive: true,
        allowAgentPrice: true,
      };

      const userSpy = spyOn(db.orm.core_auth.User, "where").mockReturnValue({
        include: () => ({ first: async () => userMock }),
      } as any);
      const prodSpy = spyOn(db.orm.products.Product, "where").mockReturnValue({
        first: async () => prodMock,
      } as any);
      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          executedSql.push(sql.trim());
          // Simulasikan stok sudah habis oleh transaksi lain
          if (sql.includes("UPDATE products.products") || sql.includes("UPDATE store.non_hni_products")) {
            return { rowCount: 0, rows: [] };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);

      restores.push(() => {
        userSpy.mockRestore();
        prodSpy.mockRestore();
        poolSpy.mockRestore();
      });

      await expect(
        checkoutService.processCheckout("u1", {
          items: [{ productId: "p1", qty: 2 }],
          shippingType: "PICKUP",
          paymentMethod: "CASH_STORE",
        } as any)
      ).rejects.toMatchObject({ statusCode: 400 });

      expect(executedSql).toContain("BEGIN");
      expect(executedSql).toContain("ROLLBACK");
      expect(executedSql).not.toContain("COMMIT");
      expect(released).toBe(true);
    });
  });

  describe("2.2 Cron & Worker Expire Orders (qty, voucher restore, atomic)", () => {
    it("skenario positif: membatalkan order PENDING_PAYMENT kedaluwarsa, mengembalikan stok (qty) dan kuota voucher", async () => {
      const executedSql: string[] = [];
      let released = false;

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          executedSql.push(sql.trim());
          if (sql.includes("FROM orders.orders")) {
            return {
              rows: [{ id: "ord-exp-1", orderNumber: "ORD-EXP-1", userId: "u1", voucherCode: "PROMO10" }],
            };
          }
          if (sql.includes("FROM orders.order_items")) {
            return {
              rows: [{ productId: "p1", sku: "HNI-01", qty: 3, productName: "Madu HNI" }],
            };
          }
          if (sql.includes("UPDATE products.products")) {
            return { rowCount: 1, rows: [{ id: "p1" }] };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);
      const notifSpy = spyOn(notificationsService, "createNotification").mockResolvedValue({} as any);

      restores.push(() => {
        poolSpy.mockRestore();
        notifSpy.mockRestore();
      });

      const res = await expirePendingPayments();
      expect(res.cancelled).toBe(1);
      expect(res.restoredItems).toBe(3);
      expect(executedSql.some((s) => s.includes("SELECT \"productId\", sku, qty"))).toBe(true);
      expect(executedSql.some((s) => s.includes("UPDATE promotions.vouchers"))).toBe(true);
      expect(executedSql).toContain("COMMIT");
      expect(released).toBe(true);
    });

    it("skenario negatif: kegagalan SQL saat restore stok memicu ROLLBACK tanpa menaikkan cancelledCount", async () => {
      const executedSql: string[] = [];
      let released = false;

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          executedSql.push(sql.trim());
          if (sql.includes("FROM orders.orders")) {
            return {
              rows: [{ id: "ord-exp-2", orderNumber: "ORD-EXP-2", userId: "u1", voucherCode: null }],
            };
          }
          if (sql.includes("FROM orders.order_items")) {
            return {
              rows: [{ productId: "p1", sku: "HNI-01", qty: 2, productName: "Madu HNI" }],
            };
          }
          if (sql.includes("UPDATE products.products")) {
            throw new Error("DB lock timeout");
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);

      restores.push(() => {
        poolSpy.mockRestore();
      });

      const res = await cancelExpiredOrders();
      expect(res.totalScanned).toBe(1);
      expect(res.cancelledCount).toBe(0);
      expect(executedSql).toContain("ROLLBACK");
      expect(executedSql).not.toContain("COMMIT");
      expect(released).toBe(true);
    });
  });

  describe("2.3 Aturan CASH_STORE Khusus PICKUP", () => {
    it("skenario negatif: menolak (400) CASH_STORE jika shippingType adalah DELIVERY", async () => {
      await expect(
        checkoutService.processCheckout("u1", {
          items: [{ productId: "p1", qty: 1 }],
          shippingType: "DELIVERY",
          paymentMethod: "CASH_STORE",
        } as any)
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("skenario positif: mengizinkan CASH_STORE jika shippingType adalah PICKUP", async () => {
      const userMock = { id: "u1", fullName: "Budi", userType: "CUSTOMER", hniProfile: null };
      const prodMock = {
        id: "p1",
        sku: "HNI-01",
        name: "Madu HNI",
        category: "HERBAL",
        normalPrice: 100000,
        agentPrice: 80000,
        tpPoints: 10,
        stock: 10,
        isActive: true,
        allowAgentPrice: true,
      };

      const userSpy = spyOn(db.orm.core_auth.User, "where").mockReturnValue({
        include: () => ({ first: async () => userMock }),
      } as any);
      const prodSpy = spyOn(db.orm.products.Product, "where").mockReturnValue({
        first: async () => prodMock,
      } as any);
      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          if (sql.includes("UPDATE products.products")) return { rowCount: 1, rows: [{ id: "p1" }] };
          if (sql.includes("INSERT INTO orders.orders")) {
            return { rows: [{ id: "ord-cash-1", orderNumber: "ORD/20261202/BC3-2222", slug: "ord-cash-1" }] };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {},
      } as any);
      const deliverySpy = spyOn(storeService, "getDeliveryMethods").mockResolvedValue([] as any);
      const notifSpy = spyOn(notificationsService, "createNotification").mockResolvedValue({} as any);
      const receiptSpy = spyOn(checkoutService, "getOrderReceipt").mockResolvedValue({ orderId: "ord-cash-1" } as any);

      restores.push(() => {
        userSpy.mockRestore();
        prodSpy.mockRestore();
        poolSpy.mockRestore();
        deliverySpy.mockRestore();
        notifSpy.mockRestore();
        receiptSpy.mockRestore();
      });

      const res: any = await checkoutService.processCheckout("u1", {
        items: [{ productId: "p1", qty: 1 }],
        shippingType: "PICKUP",
        paymentMethod: "CASH_STORE",
      } as any);

      expect(res.orderId).toBe("ord-cash-1");
    });
  });
});
