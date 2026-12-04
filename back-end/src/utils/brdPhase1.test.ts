// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import axios from "axios";
import { db, pool } from "@/prisma/db";
import { whatsappService } from "@/services/whatsapp.service";
import { adminService } from "@/modules/admin/admin.service";
import { biteshipController } from "@/modules/shipping/biteship.controller";
import { biteshipService } from "@/modules/shipping/biteship.service";
import { profileService } from "@/modules/profile/profile.service";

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

describe("BRD Fase 1: WhatsApp Adapter, Berat Produk & Biteship Security Unit Tests", () => {
  describe("whatsappService (MOCK, FONNTE, Dev Redirect & Non-Blocking)", () => {
    it("skenario positif: mode MOCK mengalihkan ke TEST_WA_PHONE di non-production tanpa hit HTTP", async () => {
      const cfgSpy = spyOn(adminService, "getConfigValue").mockImplementation(async (key: string, fb = "") => {
        if (key === "WA_PROVIDER") return "MOCK";
        if (key === "TEST_WA_PHONE") return "08111222333";
        return fb;
      });
      const axiosSpy = spyOn(axios, "post");
      const waLogSpy = spyOn(db.orm.store.WaLog, "create").mockResolvedValue({ id: "WA-MOCK" } as any);
      restores.push(() => {
        cfgSpy.mockRestore();
        axiosSpy.mockRestore();
        waLogSpy.mockRestore();
      });

      const res = await whatsappService.sendTransactional("08999999999", "Halo tes order", { skipDelay: true });
      expect(res.ok).toBe(true);
      expect(res.provider).toBe("MOCK");
      expect(res.redirectedToTest).toBe(true);
      expect(res.targetPhone).toBe("628111222333");
      expect(axiosSpy).not.toHaveBeenCalled();
    });

    it("skenario positif & negatif: persistWaLog menyimpan ke store.wa_logs dan non-blocking jika DB error", async () => {
      const cfgSpy = spyOn(adminService, "getConfigValue").mockImplementation(async (key: string, fb = "") => {
        if (key === "WA_PROVIDER") return "MOCK";
        return fb;
      });
      const waLogCreateSpy = spyOn(db.orm.store.WaLog, "create").mockRejectedValue(
        new Error("wa_logs table missing")
      );
      const waLogOrderBySpy = spyOn(db.orm.store.WaLog, "orderBy").mockReturnValue({
        limit: () => ({
          all: async () => [
            { id: "WA-1", status: "MOCK", provider: "MOCK", targetPhone: "628123456789", message: "Tes" },
          ],
        }),
      } as any);
      const waLogWhereSpy = spyOn(db.orm.store.WaLog, "where").mockReturnValue({
        orderBy: () => ({
          limit: () => ({
            all: async () => [
              { id: "WA-1", status: "MOCK", provider: "MOCK", targetPhone: "628123456789", message: "Tes" },
            ],
          }),
        }),
      } as any);
      restores.push(() => {
        cfgSpy.mockRestore();
        waLogCreateSpy.mockRestore();
        waLogOrderBySpy.mockRestore();
        waLogWhereSpy.mockRestore();
      });

      const res = await whatsappService.sendTransactional("08123456789", "Tes non-blocking log", { skipDelay: true });
      expect(res.ok).toBe(true);

      const logs = await adminService.listWaLogs({ limit: 999 });
      expect(logs.length).toBe(1);
    });

    it("skenario positif & negatif: mode FONNTE mengirim POST ke api.fonnte.com dan non-blocking saat error", async () => {
      const cfgSpy = spyOn(adminService, "getConfigValue").mockImplementation(async (key: string, fb = "") => {
        if (key === "WA_PROVIDER") return "FONNTE";
        if (key === "WA_TRANSACTIONAL_TOKEN") return "fonnte-token-123";
        if (key === "TEST_WA_PHONE") return "";
        return fb;
      });
      const axiosSpy = spyOn(axios, "post").mockResolvedValueOnce({ data: { status: true } } as any);
      const waLogSpy = spyOn(db.orm.store.WaLog, "create").mockResolvedValue({ id: "WA-FONNTE" } as any);
      restores.push(() => {
        cfgSpy.mockRestore();
        axiosSpy.mockRestore();
        waLogSpy.mockRestore();
      });

      const okRes = await whatsappService.sendTransactional("081234567890", "Order Lunas", { skipDelay: true });
      expect(okRes.ok).toBe(true);
      expect(okRes.provider).toBe("FONNTE");
      expect(axiosSpy).toHaveBeenCalledTimes(1);

      // Negatif: Fonnte timeout tidak melempar exception (NFR-02)
      axiosSpy.mockRejectedValueOnce(new Error("Fonnte timeout"));
      const failRes = await whatsappService.sendTransactional("081234567890", "Order Lunas", { skipDelay: true });
      expect(failRes.ok).toBe(false);
      expect(failRes.skippedReason).toContain("Fonnte timeout");
    });
  });

  describe("Biteship Webhook Signature (NFR-04) & Rates Weight/Courier (FR-01, FR-03, FR-04)", () => {
    it("skenario negatif & positif: webhook Biteship menolak signature salah (401) dan menerima signature valid (200)", async () => {
      const cfgSpy = spyOn(adminService, "getConfigValue").mockResolvedValue("bs-secret-999");
      const svcSpy = spyOn(biteshipService, "handleWebhook").mockResolvedValue({ ok: true } as any);
      restores.push(() => {
        cfgSpy.mockRestore();
        svcSpy.mockRestore();
      });

      const makeReply = () => {
        const state: any = { statusCode: 200, body: null };
        const reply: any = {
          code(c: number) {
            state.statusCode = c;
            return reply;
          },
          status(c: number) {
            state.statusCode = c;
            return reply;
          },
          send(b: any) {
            state.body = b;
            return reply;
          },
        };
        return { reply, state };
      };

      const bad = makeReply();
      await biteshipController.webhook({ headers: { "x-biteship-signature": "wrong" }, body: {} } as any, bad.reply);
      expect(bad.state.statusCode).toBe(401);
      expect(svcSpy).not.toHaveBeenCalled();

      const good = makeReply();
      await biteshipController.webhook({ headers: { "x-biteship-signature": "bs-secret-999" }, body: {} } as any, good.reply);
      expect(good.state.statusCode).toBe(200);
      expect(svcSpy).toHaveBeenCalledTimes(1);
    });

    it("skenario positif: getRates membaca weight_grams produk dan default kurir sicepat,gosend", async () => {
      const cfgSpy = spyOn(adminService, "getConfigValue").mockImplementation(async (key: string, fb = "") => {
        if (key === "BITESHIP_API_KEY") return "bs-live-key";
        if (key === "STORE_ORIGIN_POSTAL_CODE") return "26111";
        if (key === "BITESHIP_ALLOWED_COURIERS") return "sicepat,gosend";
        return fb;
      });
      const prodSpy = spyOn(db.orm.products.Product, "where").mockReturnValue({
        select: () => ({
          first: async () => ({
            name: "Madu Pahit",
            normalPrice: 120000,
            agentPrice: 100000,
            weightGrams: 500,
          }),
        }),
      } as any);
      let capturedReqBody: any = null;
      const axiosSpy = spyOn(axios, "post").mockImplementation(async (_url: any, body: any) => {
        capturedReqBody = body;
        return { data: { pricing: [] } } as any;
      });
      restores.push(() => {
        cfgSpy.mockRestore();
        prodSpy.mockRestore();
        axiosSpy.mockRestore();
      });

      const res = await biteshipService.getRates({
        destinationPostalCode: "25111",
        items: [{ productId: "p-madu", qty: 3 }],
      });

      expect(res.totalWeightGrams).toBe(1500);
      expect(capturedReqBody.couriers).toBe("sicepat,gosend");
    });
  });

  describe("FR-11 Anti-Spam Notifikasi Approval Profil HNI", () => {
    it("skenario positif & negatif: mengirim WA 1x saat pending_wa_notified=false dan skip jika sudah true", async () => {
      const userSpy = spyOn(db.orm.core_auth.User, "where").mockReturnValue({
        first: async () => ({ id: "u1", fullName: "Aldhani", email: "aldhani@test.co", phoneNumber: "08123" }),
      } as any);
      const hniWhereSpy = spyOn(db.orm.core_auth.HNIProfile, "where").mockReturnValue({
        first: async () => ({ id: "hp-1", userId: "u1" }),
        update: async () => ({ id: "hp-1", userId: "u1", isVerified: false }),
      } as any);
      const waSpy = spyOn(whatsappService, "notifyOwnerProfilePending").mockResolvedValue({ ok: true } as any);

      let notifiedFlag = false;
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        const text = String(sql);
        if (text.includes("SELECT COALESCE(pending_wa_notified")) {
          return { rows: [{ pendingWaNotified: notifiedFlag }] } as any;
        }
        return { rows: [] } as any;
      });

      restores.push(() => {
        userSpy.mockRestore();
        hniWhereSpy.mockRestore();
        waSpy.mockRestore();
        poolSpy.mockRestore();
      });

      // 1st submit -> kirim WA
      await profileService.saveHniProfile("u1", {
        hniMemberId: "0123456",
        hniMemberName: "Aldhani",
        isVerified: false,
      } as any);
      expect(waSpy).toHaveBeenCalledTimes(1);

      // 2nd submit while still pending -> tidak kirim ulang
      notifiedFlag = true;
      await profileService.saveHniProfile("u1", {
        hniMemberId: "0123456",
        hniMemberName: "Aldhani Edited",
        isVerified: false,
      } as any);
      expect(waSpy).toHaveBeenCalledTimes(1);
    });
  });
});
