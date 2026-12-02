// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import { db, pool } from "@/prisma/db";
import { voucherService } from "@/modules/vouchers/voucher.service";
import { paymentService } from "@/modules/payments/payment.service";
import { paymentEvents } from "@/modules/payments/paymentEvents";
import { notificationsService } from "@/modules/notifications/notifications.service";
import { creditService } from "@/modules/credit/credit.service";
import { withHsisSyncLock } from "@/modules/store/hsisSync.service";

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

describe("Fase 6: Race Condition Hardening Unit Tests", () => {
  describe("6.1 voucherService.markVoucherUsed (Atomic Quota)", () => {
    it("skenario positif: menambah used_count secara atomik dan mencatat UserVoucher", async () => {
      let capturedSql = "";
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        capturedSql = String(sql);
        return { rowCount: 1, rows: [{ id: "v-1" }] } as any;
      });
      const uvWhereSpy = spyOn(db.orm.promotions.UserVoucher, "where").mockReturnValue({
        first: async () => null,
      } as any);
      const uvCreateSpy = spyOn(db.orm.promotions.UserVoucher, "create").mockResolvedValue({ id: "uv-1" } as any);

      restores.push(() => {
        poolSpy.mockRestore();
        uvWhereSpy.mockRestore();
        uvCreateSpy.mockRestore();
      });

      await voucherService.markVoucherUsed("u1", "v-1");
      expect(capturedSql).toContain("used_count = used_count + 1");
      expect(capturedSql).toContain("used_count < quota");
      expect(uvCreateSpy).toHaveBeenCalledTimes(1);
    });

    it("skenario negatif: melempar 400 jika kuota voucher habis secara konkuren (rowCount = 0)", async () => {
      const poolSpy = spyOn(pool, "query").mockResolvedValue({ rowCount: 0, rows: [] } as any);
      const uvCreateSpy = spyOn(db.orm.promotions.UserVoucher, "create").mockResolvedValue({} as any);

      restores.push(() => {
        poolSpy.mockRestore();
        uvCreateSpy.mockRestore();
      });

      await expect(voucherService.markVoucherUsed("u1", "v-1")).rejects.toMatchObject({ statusCode: 400 });
      expect(uvCreateSpy).not.toHaveBeenCalled();
    });
  });

  describe("6.2 paymentService.handleXenditWebhook (Atomic Idempotency)", () => {
    it("skenario positif: webhook PAID pertama memproses update order, receipt, dan notifikasi", async () => {
      const orderMock = {
        id: "ord-1",
        orderNumber: "ORD-1",
        slug: "ord-1",
        userId: "u1",
        paymentStatus: "UNPAID",
        orderStatus: "PENDING_PAYMENT",
      };
      const orderSpy = spyOn(db.orm.orders.Order, "where").mockReturnValue({
        first: async () => orderMock,
      } as any);
      const poolSpy = spyOn(pool, "query").mockResolvedValue({ rowCount: 1, rows: [{ id: "ord-1" }] } as any);
      const emitSpy = spyOn(paymentEvents, "emitOrderUpdated").mockImplementation(() => true as any);
      const receiptSpy = spyOn(paymentService, "generateReceipt").mockResolvedValue({} as any);
      const notifSpy = spyOn(notificationsService, "createNotification").mockResolvedValue({} as any);

      restores.push(() => {
        orderSpy.mockRestore();
        poolSpy.mockRestore();
        emitSpy.mockRestore();
        receiptSpy.mockRestore();
        notifSpy.mockRestore();
      });

      const res = await paymentService.handleXenditWebhook({ external_id: "ORD-1", status: "PAID" });
      expect(res.success).toBe(true);
      expect(res.paymentStatus).toBe("PAID");
      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(receiptSpy).toHaveBeenCalledTimes(1);
      expect(notifSpy).toHaveBeenCalledTimes(1);
    });

    it("skenario negatif/konkuren: webhook PAID duplikat (rowCount = 0) langsung return idempotent tanpa efek samping ganda", async () => {
      const orderMock = {
        id: "ord-1",
        orderNumber: "ORD-1",
        slug: "ord-1",
        userId: "u1",
        paymentStatus: "UNPAID",
        orderStatus: "PENDING_PAYMENT",
      };
      const orderSpy = spyOn(db.orm.orders.Order, "where").mockReturnValue({
        first: async () => orderMock,
      } as any);
      const poolSpy = spyOn(pool, "query").mockResolvedValue({ rowCount: 0, rows: [] } as any);
      const emitSpy = spyOn(paymentEvents, "emitOrderUpdated").mockImplementation(() => true as any);
      const receiptSpy = spyOn(paymentService, "generateReceipt").mockResolvedValue({} as any);
      const notifSpy = spyOn(notificationsService, "createNotification").mockResolvedValue({} as any);

      restores.push(() => {
        orderSpy.mockRestore();
        poolSpy.mockRestore();
        emitSpy.mockRestore();
        receiptSpy.mockRestore();
        notifSpy.mockRestore();
      });

      const res = await paymentService.handleXenditWebhook({ external_id: "ORD-1", status: "PAID" });
      expect(res.success).toBe(true);
      expect(res.message).toContain("Idempotent");
      expect(emitSpy).not.toHaveBeenCalled();
      expect(receiptSpy).not.toHaveBeenCalled();
      expect(notifSpy).not.toHaveBeenCalled();
    });
  });

  describe("6.3 creditService.approveApplication (Atomic Claim & FOR UPDATE)", () => {
    it("skenario positif: klaim aplikasi PENDING_APPROVAL dan hitung currentBalance = approvedLimit - usedBalance", async () => {
      const executedSql: string[] = [];
      let updatedBalanceParam: number | undefined;
      let released = false;

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string, params?: any[]) => {
          const text = String(sql).trim();
          executedSql.push(text);
          if (text.includes("FROM b2b_credit.b2b_credit_applications")) {
            return { rows: [{ id: "app-1", creditProfileId: "cp-1", status: "PENDING_APPROVAL" }] };
          }
          if (text.includes("UPDATE b2b_credit.b2b_credit_applications")) {
            return { rowCount: 1, rows: [{ id: "app-1", creditProfileId: "cp-1" }] };
          }
          if (text.includes("FOR UPDATE")) {
            return { rows: [{ id: "cp-1", usedBalance: 500000 }] };
          }
          if (text.includes("UPDATE b2b_credit.b2b_credit_profiles")) {
            updatedBalanceParam = params?.[2];
            return { rows: [{ id: "cp-1", status: "ACTIVE", currentBalance: updatedBalanceParam }] };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);

      restores.push(() => poolSpy.mockRestore());

      const res = await creditService.approveApplication("app-1", { approvedLimit: 2000000 }, "owner-1");
      expect(res.status).toBe("ACTIVE");
      expect(updatedBalanceParam).toBe(1500000);
      expect(executedSql).toContain("BEGIN");
      expect(executedSql).toContain("COMMIT");
      expect(released).toBe(true);
    });

    it("skenario negatif: double-approval (rowCount = 0) melempar 409 dan memicu ROLLBACK", async () => {
      const executedSql: string[] = [];
      let released = false;

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          const text = String(sql).trim();
          executedSql.push(text);
          if (text.includes("FROM b2b_credit.b2b_credit_applications")) {
            return { rows: [{ id: "app-1", creditProfileId: "cp-1", status: "APPROVED" }] };
          }
          if (text.includes("UPDATE b2b_credit.b2b_credit_applications")) {
            return { rowCount: 0, rows: [] };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);

      restores.push(() => poolSpy.mockRestore());

      await expect(
        creditService.approveApplication("app-1", { approvedLimit: 2000000 }, "owner-2")
      ).rejects.toMatchObject({ statusCode: 409 });

      expect(executedSql).toContain("ROLLBACK");
      expect(executedSql).not.toContain("COMMIT");
      expect(released).toBe(true);
    });
  });

  describe("6.4 withHsisSyncLock (PostgreSQL Advisory Lock)", () => {
    it("skenario positif: mengakuisisi pg_try_advisory_lock, menjalankan tugas, lalu pg_advisory_unlock", async () => {
      const executedSql: string[] = [];
      let released = false;

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          const text = String(sql).trim();
          executedSql.push(text);
          if (text.includes("pg_try_advisory_lock")) return { rows: [{ acquired: true }] };
          return { rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);
      restores.push(() => poolSpy.mockRestore());

      const out = await withHsisSyncLock(async () => "synced-ok");
      expect(out).toBe("synced-ok");
      expect(executedSql.some((s) => s.includes("pg_try_advisory_lock"))).toBe(true);
      expect(executedSql.some((s) => s.includes("pg_advisory_unlock"))).toBe(true);
      expect(released).toBe(true);
    });

    it("skenario negatif: menolak (409) jika advisory lock sedang dipegang worker lain", async () => {
      const executedSql: string[] = [];
      let released = false;

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          const text = String(sql).trim();
          executedSql.push(text);
          if (text.includes("pg_try_advisory_lock")) return { rows: [{ acquired: false }] };
          return { rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);
      restores.push(() => poolSpy.mockRestore());

      await expect(withHsisSyncLock(async () => "should-not-run")).rejects.toMatchObject({ statusCode: 409 });
      expect(executedSql.some((s) => s.includes("pg_advisory_unlock"))).toBe(false);
      expect(released).toBe(true);
    });
  });
});
