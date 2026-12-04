// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, beforeEach, afterEach } from "bun:test";
import axios from "axios";
import { db, pool } from "@/prisma/db";
import { adminService } from "@/modules/admin/admin.service";
import { whatsappService } from "@/services/whatsapp.service";
import { runRestockReminders, sendSeasonalBroadcast } from "@/cron/restockReminder";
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

describe("BRD Fase 3: Retention, Restock Cron, Broadcast & Opt-In Unit Tests", () => {
  beforeEach(() => {
    const waLogSpy = spyOn(db.orm.store.WaLog, "create").mockResolvedValue({ id: "WA-TEST" } as any);
    restores.push(() => waLogSpy.mockRestore());
  });

  it("skenario positif & negatif: sendMarketing memakai WA_MARKETING_TOKEN (Nomor B) terpisah dan non-blocking saat error", async () => {
    const cfgSpy = spyOn(adminService, "getConfigValue").mockImplementation(async (key: string, fb = "") => {
      if (key === "WA_PROVIDER") return "FONNTE";
      if (key === "WA_MARKETING_TOKEN") return "marketing-token-B";
      if (key === "WA_TRANSACTIONAL_TOKEN") return "tx-token-A";
      if (key === "TEST_WA_PHONE") return "";
      return fb;
    });
    let usedHeader = "";
    const axiosSpy = spyOn(axios, "post").mockImplementation(async (_url: any, _body: any, opts: any) => {
      usedHeader = opts?.headers?.Authorization || "";
      return { data: { status: true } } as any;
    });
    restores.push(() => {
      cfgSpy.mockRestore();
      axiosSpy.mockRestore();
    });

    const okRes = await whatsappService.sendMarketing("08123456789", "Promo Madu", { skipDelay: true });
    expect(okRes.ok).toBe(true);
    expect(usedHeader).toBe("marketing-token-B");

    axiosSpy.mockRejectedValueOnce(new Error("Marketing gateway down"));
    const failRes = await whatsappService.sendMarketing("08123456789", "Promo Madu", { skipDelay: true });
    expect(failRes.ok).toBe(false);
  });

  it("skenario positif & negatif: runRestockReminders mengirim pengingat + update cooldown, serta skip jika tidak ada kandidat", async () => {
    const cfgSpy = spyOn(adminService, "getConfigValue").mockImplementation(async (key: string, fb = "") => {
      if (key === "WA_MARKETING_COOLDOWN_DAYS") return "14";
      if (key === "WA_PROVIDER") return "MOCK";
      return fb;
    });
    const queries: string[] = [];
    const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
      const text = String(sql);
      queries.push(text);
      if (text.includes("FROM orders.orders o")) {
        return {
          rows: [
            {
              userId: "u1",
              fullName: "Budi",
              phoneNumber: "08123456789",
              productId: "p-sabun",
              productName: "Sabun Propolis HNI",
              restockCycleDays: 30,
            },
          ],
        } as any;
      }
      return { rowCount: 1, rows: [] } as any;
    });
    restores.push(() => {
      cfgSpy.mockRestore();
      poolSpy.mockRestore();
    });

    const res = await runRestockReminders({ skipDelay: true });
    expect(res.scanned).toBe(1);
    expect(res.sentCount).toBe(1);
    expect(res.cooldownDays).toBe(14);
    expect(queries.some((q) => q.includes("last_marketing_wa_at = NOW()"))).toBe(true);

    // Negatif: tidak ada kandidat yang lolos filter opt-in / cooldown
    poolSpy.mockResolvedValueOnce({ rows: [] } as any);
    const emptyRes = await runRestockReminders({ skipDelay: true });
    expect(emptyRes.scanned).toBe(0);
    expect(emptyRes.sentCount).toBe(0);
  });

  it("skenario positif: sendSeasonalBroadcast mengirim promo ke user opt-in & update last_marketing_wa_at", async () => {
    const cfgSpy = spyOn(adminService, "getConfigValue").mockImplementation(async (key: string, fb = "") => {
      if (key === "WA_MARKETING_COOLDOWN_DAYS") return "3"; // harus di-clamp minimal 7 hari (FR-16)
      if (key === "WA_PROVIDER") return "MOCK";
      return fb;
    });
    const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
      if (String(sql).includes("FROM core_auth.users")) {
        return { rows: [{ id: "u2", fullName: "Siti", phoneNumber: "08555666777" }] } as any;
      }
      return { rowCount: 1, rows: [] } as any;
    });
    restores.push(() => {
      cfgSpy.mockRestore();
      poolSpy.mockRestore();
    });

    const res = await sendSeasonalBroadcast({
      title: "Promo Musim Hujan",
      message: "Jaga daya tahan tubuh dengan Madu Pahit & Sari Kurma.",
      skipDelay: true,
    });
    expect(res.targeted).toBe(1);
    expect(res.sentCount).toBe(1);
    expect(res.cooldownDays).toBe(7);
  });

  it("skenario positif & negatif: updateMarketingPreferences menyimpan opt-in/opt-out dan menolak user tidak ditemukan (404)", async () => {
    const poolSpy = spyOn(pool, "query").mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ waMarketingOptIn: false }],
    } as any);
    restores.push(() => poolSpy.mockRestore());

    const ok = await profileService.updateMarketingPreferences("u1", false);
    expect(ok.waMarketingOptIn).toBe(false);

    poolSpy.mockResolvedValueOnce({ rowCount: 0, rows: [] } as any);
    await expect(profileService.updateMarketingPreferences("u-missing", true)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
