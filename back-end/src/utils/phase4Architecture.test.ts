// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import { db, pool } from "@/prisma/db";
import { stockMovementService } from "@/modules/store/stockMovement.service";
import { encryptSecret, decryptSecret, isEncryptedSecret } from "@/utils/secretCrypto";
import { adminService } from "@/modules/admin/admin.service";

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

describe("Fase 4: Dual-Stock Ledger & Secret Encryption Unit Tests", () => {
  describe("4.1 stockMovementService (Quick Stock-Out & Fraction Breakdown)", () => {
    it("skenario positif: mencatat UNPOSTED_DEBT secara atomik (BEGIN -> UPDATE stock >= qty -> PENDING_HSIS -> COMMIT)", async () => {
      const executedSql: string[] = [];
      let released = false;

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          const text = String(sql).trim();
          executedSql.push(text);
          if (text.includes("UPDATE products.products")) {
            return { rowCount: 1, rows: [{ id: "p1", name: "Madu HNI", defaultBreakdownQty: 0 }] };
          }
          if (text.includes("INSERT INTO store.stock_movements")) {
            return {
              rows: [
                {
                  id: "MOV-1",
                  productId: "p1",
                  productName: "Madu HNI",
                  movementType: "UNPOSTED_DEBT",
                  qty: 2,
                  hsisSyncStatus: "PENDING_HSIS",
                },
              ],
            };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);
      const auditPoolSpy = spyOn(pool, "query").mockResolvedValue({ rows: [] } as any);

      restores.push(() => {
        poolSpy.mockRestore();
        auditPoolSpy.mockRestore();
      });

      const res = await stockMovementService.recordMovement(
        { id: "staff-1", email: "gudang@tijarah.co", staffRole: "GUDANG" },
        {
          productId: "p1",
          movementType: "UNPOSTED_DEBT",
          qty: 2,
          recipientOrDebtorName: "Pak Ahmad",
          notes: "Ambil dulu, input HSIS sore",
        }
      );

      expect(res.hsisSyncStatus).toBe("PENDING_HSIS");
      expect(executedSql[0]).toBe("BEGIN");
      expect(executedSql.some((s) => s.includes("stock = stock - $1") && s.includes("stock >= $1"))).toBe(true);
      expect(executedSql[executedSql.length - 1]).toBe("COMMIT");
      expect(released).toBe(true);
    });

    it("skenario positif: FRACTION_BREAKDOWN mengurangi stok induk dan menambah stok eceran (qty * breakdownQty)", async () => {
      const queries: Array<{ sql: string; params: any[] }> = [];

      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string, params?: any[]) => {
          const text = String(sql).trim();
          queries.push({ sql: text, params: params || [] });
          if (text.includes("UPDATE products.products") && text.includes("stock = stock - $1")) {
            return { rowCount: 1, rows: [{ id: "sevel-pouch", name: "Kopi Sevel Pouch", defaultBreakdownQty: 20 }] };
          }
          if (text.includes("UPDATE products.products") && text.includes("stock = stock + $1")) {
            return { rowCount: 1, rows: [{ id: "sevel-sachet" }] };
          }
          if (text.includes("INSERT INTO store.stock_movements")) {
            return {
              rows: [
                {
                  id: "MOV-2",
                  productId: "sevel-pouch",
                  movementType: "FRACTION_BREAKDOWN",
                  qty: 2,
                  targetProductId: "sevel-sachet",
                  addedChildQty: 40,
                  hsisSyncStatus: "NOT_APPLICABLE",
                },
              ],
            };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {},
      } as any);
      const auditPoolSpy = spyOn(pool, "query").mockResolvedValue({ rows: [] } as any);

      restores.push(() => {
        poolSpy.mockRestore();
        auditPoolSpy.mockRestore();
      });

      const res = await stockMovementService.recordMovement(
        { id: "owner-1", email: "owner@tijarah.co", staffRole: "OWNER" },
        {
          productId: "sevel-pouch",
          movementType: "FRACTION_BREAKDOWN",
          qty: 2,
          targetProductId: "sevel-sachet",
          breakdownQty: 20,
        }
      );

      expect(res.addedChildQty).toBe(40);
      const childAddQuery = queries.find((q) => q.sql.includes("stock = stock + $1"));
      expect(childAddQuery?.params).toEqual([40, "sevel-sachet"]);
    });

    it("skenario negatif: menolak qty <= 0 dan memicu ROLLBACK jika stok fisik tidak mencukupi", async () => {
      await expect(
        stockMovementService.recordMovement(
          { id: "staff-1" },
          { productId: "p1", movementType: "PERSONAL_USE", qty: 0 }
        )
      ).rejects.toMatchObject({ statusCode: 400 });

      const executedSql: string[] = [];
      let released = false;
      const poolSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          executedSql.push(String(sql).trim());
          return { rowCount: 0, rows: [] };
        },
        release: () => {
          released = true;
        },
      } as any);
      restores.push(() => poolSpy.mockRestore());

      await expect(
        stockMovementService.recordMovement(
          { id: "staff-1" },
          { productId: "p1", movementType: "PERSONAL_USE", qty: 99 }
        )
      ).rejects.toMatchObject({ statusCode: 400 });

      expect(executedSql).toContain("BEGIN");
      expect(executedSql).toContain("ROLLBACK");
      expect(executedSql).not.toContain("COMMIT");
      expect(released).toBe(true);
    });
  });

  describe("4.3 Secret Encryption (AES-256-GCM) & Admin Config", () => {
    it("skenario positif: encryptSecret menghasilkan ciphertext enc:v1 dan decryptSecret mengembalikan nilai asli", async () => {
      const secret = "xnd_development_super_secret_key_12345";
      const encrypted = encryptSecret(secret);

      expect(isEncryptedSecret(encrypted)).toBe(true);
      expect(encrypted).not.toContain(secret);
      expect(decryptSecret(encrypted)).toBe(secret);

      // Backward compatibility: plaintext lama tetap terbaca
      expect(decryptSecret("legacy-plaintext-token")).toBe("legacy-plaintext-token");

      // Simulasi adminService.getConfigValue mendekripsi secret dari DB secara transparan
      const cfgSpy = spyOn(db.orm.store.SystemConfig, "where").mockReturnValue({
        first: async () => ({ value: encrypted, isSecret: true }),
      } as any);
      const assetSpy = spyOn(db.orm.store.SystemAsset, "where").mockReturnValue({
        first: async () => ({ id: "asset-dummy" }),
      } as any);
      restores.push(() => {
        cfgSpy.mockRestore();
        assetSpy.mockRestore();
      });

      const resolved = await adminService.getConfigValue("XENDIT_SECRET_KEY_TEST_UNIQUE");
      expect(resolved).toBe(secret);
    });

    it("skenario negatif: menolak ciphertext yang dimodifikasi (tampered) atau format korup", () => {
      const encrypted = encryptSecret("biteship_live_key_abc");
      const tampered = encrypted.slice(0, -4) + "AAAA";

      expect(() => decryptSecret(tampered)).toThrow();
      expect(() => decryptSecret("enc:v1:invalidformat")).toThrow();
    });
  });
});
