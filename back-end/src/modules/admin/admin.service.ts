import { pool } from "@/prisma/db";
import { env } from "@/config/env";
import { AppError } from "@/utils/AppError";
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { ensureSchemaColumns } from "@/utils/schemaGuard";
import { ensureRbacSeeded } from "@/utils/rbacSeeder";
import { encryptSecret, decryptSecret } from "@/utils/secretCrypto";
import { ensureWaLogsTable } from "@/services/whatsapp.service";
import {
  listSystemErrors,
  setSystemErrorResolved,
  clearSystemErrors,
  logSystemError,
} from "@/utils/errorLog";

let adminTablesEnsured = false;
const configCache = new Map<string, { value: string; expiresAt: number }>();

const DEFAULT_SYSTEM_CONFIGS: Array<{
  key: string;
  category: string;
  label: string;
  value: string;
  isSecret: boolean;
  description: string;
}> = [
  {
    key: "BITESHIP_API_KEY",
    category: "SHIPPING",
    label: "Biteship API Key",
    value: env.BITESHIP_API_KEY || "",
    isSecret: true,
    description: "API key Biteship untuk cek ongkir, buat resi, dan tracking kurir.",
  },
  {
    key: "STORE_ORIGIN_POSTAL_CODE",
    category: "SHIPPING",
    label: "Kode Pos Asal Toko (Origin)",
    value: env.STORE_ORIGIN_POSTAL_CODE || "26111",
    isSecret: false,
    description: "Kode pos gudang BC HNI 3 Bukittinggi untuk kalkulasi tarif Biteship.",
  },
  {
    key: "BITESHIP_ALLOWED_COURIERS",
    category: "SHIPPING",
    label: "Kurir Biteship Aktif",
    value: "sicepat,gosend",
    isSecret: false,
    description: "Daftar kode kurir Biteship yang ditampilkan saat checkout (pisahkan dengan koma).",
  },
  {
    key: "BITESHIP_WEBHOOK_SECRET",
    category: "SHIPPING",
    label: "Biteship Webhook Secret",
    value: "",
    isSecret: true,
    description: "Token/signature opsional untuk memverifikasi webhook Biteship.",
  },
  {
    key: "WA_PROVIDER",
    category: "NOTIFICATION",
    label: "Provider WhatsApp Gateway",
    value: "MOCK",
    isSecret: false,
    description: "Mode pengiriman WA: MOCK (gratis/log), FONNTE, atau META_CLOUD.",
  },
  {
    key: "WA_TRANSACTIONAL_TOKEN",
    category: "NOTIFICATION",
    label: "Token WA Transaksional (Nomor A)",
    value: "",
    isSecret: true,
    description: "API token Fonnte / Meta Cloud API khusus notifikasi transaksi.",
  },
  {
    key: "WA_MARKETING_TOKEN",
    category: "NOTIFICATION",
    label: "Token WA Marketing & Restock (Nomor B)",
    value: "",
    isSecret: true,
    description: "API token Fonnte / Meta Cloud API terpisah untuk pengingat restock & promo.",
  },
  {
    key: "WA_MARKETING_COOLDOWN_DAYS",
    category: "NOTIFICATION",
    label: "Cooldown WA Marketing (Hari)",
    value: "14",
    isSecret: false,
    description: "Jeda minimal antar pesan pengingat/promo per pelanggan (7-14 hari).",
  },
  {
    key: "OWNER_WA_PHONE",
    category: "NOTIFICATION",
    label: "Nomor WhatsApp Owner",
    value: "",
    isSecret: false,
    description: "Nomor WhatsApp owner penerima notifikasi order lunas & approval profil.",
  },
  {
    key: "TEST_WA_PHONE",
    category: "NOTIFICATION",
    label: "Nomor WhatsApp Testing (Dev)",
    value: "",
    isSecret: false,
    description: "Jika NODE_ENV != production, seluruh pesan WA dialihkan ke nomor ini.",
  },
  {
    key: "XENDIT_SECRET_KEY",
    category: "PAYMENT",
    label: "Xendit Secret Key",
    value: env.XENDIT_SECRET_KEY || "",
    isSecret: true,
    description: "Kunci rahasia API Xendit untuk pembuatan VA, QRIS, dan Invoice.",
  },
  {
    key: "XENDIT_WEBHOOK_TOKEN",
    category: "PAYMENT",
    label: "Xendit Webhook Callback Token",
    value: env.XENDIT_WEBHOOK_TOKEN || "",
    isSecret: true,
    description: "Token verifikasi webhook callback Xendit.",
  },
  {
    key: "URL_HSIS_API",
    category: "HSIS",
    label: "HSIS API Base URL",
    value: env.URL_HSIS_API || "https://hsis.hni.net/api/v1/",
    isSecret: false,
    description: "Endpoint utama integrasi HSIS HNI.",
  },
  {
    key: "SMTP_HOST",
    category: "NOTIFICATION",
    label: "SMTP Host",
    value: env.SMTP_HOST || "smtp.gmail.com",
    isSecret: false,
    description: "Host server email SMTP untuk notifikasi dan verifikasi.",
  },
  {
    key: "SMTP_PORT",
    category: "NOTIFICATION",
    label: "SMTP Port",
    value: String(env.SMTP_PORT || 587),
    isSecret: false,
    description: "Port koneksi server SMTP.",
  },
  {
    key: "SMTP_USER",
    category: "NOTIFICATION",
    label: "SMTP Username",
    value: env.SMTP_USER || "",
    isSecret: false,
    description: "Email pengirim SMTP.",
  },
  {
    key: "SMTP_PASS",
    category: "NOTIFICATION",
    label: "SMTP Password",
    value: env.SMTP_PASS || "",
    isSecret: true,
    description: "Password atau App Password akun SMTP.",
  },
  {
    key: "SMTP_FROM",
    category: "NOTIFICATION",
    label: "SMTP From Address",
    value: env.SMTP_FROM || "",
    isSecret: false,
    description: "Alamat email pengirim default (From header) untuk email keluar.",
  },
  {
    key: "token_HNI",
    category: "HSIS",
    label: "Token Default HSIS HNI",
    value: env.token_HNI || "",
    isSecret: true,
    description: "Token otorisasi default integrasi HSIS HNI.",
  },
  {
    key: "GOOGLE_OAUTH_ENABLED",
    category: "AUTH",
    label: "Login Google (OAuth)",
    value: String(env.GOOGLE_OAUTH_ENABLED ?? false),
    isSecret: false,
    description: "Aktifkan atau nonaktifkan tombol & alur Login dengan Google (true/false).",
  },
  {
    key: "GOOGLE_CLIENT_ID",
    category: "AUTH",
    label: "Google OAuth Client ID",
    value: env.GOOGLE_CLIENT_ID || "",
    isSecret: false,
    description: "Google OAuth Client ID untuk autentikasi Google.",
  },
  {
    key: "GOOGLE_CLIENT_SECRET",
    category: "AUTH",
    label: "Google OAuth Client Secret",
    value: env.GOOGLE_CLIENT_SECRET || "",
    isSecret: true,
    description: "Google OAuth Client Secret untuk verifikasi server.",
  },
  {
    key: "REQUIRE_EMAIL_VERIFICATION",
    category: "AUTH",
    label: "Wajib Verifikasi Email",
    value: String(env.REQUIRE_EMAIL_VERIFICATION ?? true),
    isSecret: false,
    description: "Wajibkan verifikasi email saat pendaftaran akun baru (true/false).",
  },
  {
    key: "JWT_EXPIRES_IN",
    category: "AUTH",
    label: "Masa Berlaku Token JWT",
    value: env.JWT_EXPIRES_IN || "7d",
    isSecret: false,
    description: "Durasi masa berlaku token sesi login JWT (misal: 7d, 24h).",
  },
  {
    key: "AUDIT_LOG_ENABLED",
    category: "SYSTEM",
    label: "Pencatatan Audit Log",
    value: "true",
    isSecret: false,
    description: "Aktifkan pencatatan Audit Log aktivitas admin, kasir, dan sistem (true/false).",
  },
  {
    key: "ENABLE_DEV_QA",
    category: "SYSTEM",
    label: "Panel QA & Bug Reporter",
    value: String(env.ENABLE_DEV_QA ?? false),
    isSecret: false,
    description: "Aktifkan panel QA / Bug Reporter pengembang (true/false).",
  },
  {
    key: "FRONTEND_URL",
    category: "SYSTEM",
    label: "Frontend URL",
    value: env.FRONTEND_URL || "http://localhost:3000",
    isSecret: false,
    description: "URL utama storefront/frontend untuk redirect OAuth & link email.",
  },
  {
    key: "BACKEND_URL",
    category: "SYSTEM",
    label: "Backend URL",
    value: env.BACKEND_URL || "http://localhost:5000",
    isSecret: false,
    description: "URL dasar backend API server.",
  },
  {
    key: "CORS_ORIGINS",
    category: "SYSTEM",
    label: "CORS Allowed Origins",
    value: env.CORS_ORIGINS || "http://localhost:3000",
    isSecret: false,
    description: "Daftar origin CORS yang diizinkan (pisahkan dengan koma).",
  },
];

const DEFAULT_SYSTEM_ASSETS: Array<{
  assetKey: string;
  category: "BRAND" | "COURIER" | "BANK" | "LANDING";
  label: string;
  imageUrl: string;
  altText: string;
}> = [
  {
    assetKey: "TIJARAH_LOGO",
    category: "BRAND",
    label: "Logo Utama Tijarah",
    imageUrl: "/og-default.png",
    altText: "Logo Tijarah BC HNI 3",
  },
  {
    assetKey: "COURIER_JNE",
    category: "COURIER",
    label: "Logo Kurir JNE",
    imageUrl: "",
    altText: "JNE Express",
  },
  {
    assetKey: "COURIER_JNT",
    category: "COURIER",
    label: "Logo Kurir J&T Express",
    imageUrl: "",
    altText: "J&T Express",
  },
  {
    assetKey: "COURIER_SICEPAT",
    category: "COURIER",
    label: "Logo Kurir SiCepat",
    imageUrl: "",
    altText: "SiCepat Ekspres",
  },
  {
    assetKey: "COURIER_POS",
    category: "COURIER",
    label: "Logo Kurir POS Indonesia",
    imageUrl: "",
    altText: "POS Indonesia",
  },
  {
    assetKey: "BANK_BCA",
    category: "BANK",
    label: "Logo Bank BCA",
    imageUrl: "",
    altText: "BCA",
  },
  {
    assetKey: "BANK_BSI",
    category: "BANK",
    label: "Logo Bank BSI",
    imageUrl: "",
    altText: "Bank Syariah Indonesia",
  },
  {
    assetKey: "BANK_BRI",
    category: "BANK",
    label: "Logo Bank BRI",
    imageUrl: "",
    altText: "BRI",
  },
  {
    assetKey: "BANK_MANDIRI",
    category: "BANK",
    label: "Logo Bank Mandiri",
    imageUrl: "",
    altText: "Bank Mandiri",
  },
  {
    assetKey: "BANK_QRIS",
    category: "BANK",
    label: "Logo QRIS",
    imageUrl: "",
    altText: "QRIS",
  },
];

export async function ensureAdminTables() {
  if (adminTablesEnsured) return;

  await pool.query(`CREATE SCHEMA IF NOT EXISTS store`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS store.system_configs (
      key VARCHAR(120) PRIMARY KEY,
      category VARCHAR(60) NOT NULL DEFAULT 'GENERAL',
      label VARCHAR(150) NOT NULL,
      value TEXT NOT NULL DEFAULT '',
      is_secret BOOLEAN NOT NULL DEFAULT false,
      description TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS store.system_assets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      asset_key VARCHAR(120) UNIQUE NOT NULL,
      category VARCHAR(40) NOT NULL DEFAULT 'BRAND',
      label VARCHAR(150) NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      alt_text VARCHAR(200),
      is_active BOOLEAN NOT NULL DEFAULT true,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    ALTER TABLE core_auth.users
      ADD COLUMN IF NOT EXISTS position VARCHAR(100)
  `).catch(() => {});

  for (const cfg of DEFAULT_SYSTEM_CONFIGS) {
    const storedVal = cfg.isSecret && cfg.value ? encryptSecret(cfg.value) : cfg.value;
    await pool.query(
      `INSERT INTO store.system_configs (key, category, label, value, is_secret, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (key) DO NOTHING`,
      [cfg.key, cfg.category, cfg.label, storedVal, cfg.isSecret, cfg.description]
    );
  }

  for (const asset of DEFAULT_SYSTEM_ASSETS) {
    await pool.query(
      `INSERT INTO store.system_assets (asset_key, category, label, image_url, alt_text)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (asset_key) DO NOTHING`,
      [asset.assetKey, asset.category, asset.label, asset.imageUrl, asset.altText]
    );
  }

  adminTablesEnsured = true;
}

function maskSecret(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export const adminService = {
  async getConfigValue(key: string, fallback = ""): Promise<string> {
    const cached = configCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value || fallback;
    }
    try {
      await ensureAdminTables();
      const res = await pool.query(
        `SELECT value, is_secret AS "isSecret" FROM store.system_configs WHERE key = $1 LIMIT 1`,
        [key]
      );
      const rawVal = String(res.rows[0]?.value || "").trim();
      const val = res.rows[0]?.isSecret && rawVal ? decryptSecret(rawVal).trim() : rawVal;
      configCache.set(key, { value: val, expiresAt: Date.now() + 30_000 });
      return val || fallback;
    } catch {
      return fallback;
    }
  },

  async listConfigs() {
    await ensureAdminTables();
    const res = await pool.query(
      `SELECT key, category, label, value, is_secret AS "isSecret", description, updated_at AS "updatedAt"
       FROM store.system_configs
       ORDER BY category ASC, key ASC`
    );
    return res.rows.map((r) => {
      let plainVal = String(r.value || "");
      if (r.isSecret && plainVal) {
        try {
          plainVal = decryptSecret(plainVal);
        } catch {
          plainVal = "";
        }
      }
      return {
        key: r.key,
        category: r.category,
        label: r.label,
        value: r.isSecret ? maskSecret(plainVal) : plainVal,
        hasValue: Boolean(plainVal.trim()),
        isSecret: Boolean(r.isSecret),
        description: r.description || "",
        updatedAt: r.updatedAt,
      };
    });
  },

  async upsertConfigs(items: Array<{ key: string; value: string; category?: string; label?: string; isSecret?: boolean; description?: string }>) {
    await ensureAdminTables();
    const secretKeySet = new Set(DEFAULT_SYSTEM_CONFIGS.filter((c) => c.isSecret).map((c) => c.key));
    for (const item of items) {
      const key = String(item.key || "").trim();
      if (!key) continue;
      // Do not overwrite secret with masked placeholder
      if (item.value && item.value.includes("••••")) {
        continue;
      }
      const isSecret = Boolean(item.isSecret) || secretKeySet.has(key);
      const rawValue = String(item.value ?? "");
      const storedValue = isSecret && rawValue ? encryptSecret(rawValue) : rawValue;
      await pool.query(
        `INSERT INTO store.system_configs (key, category, label, value, is_secret, description, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (key) DO UPDATE SET
           value = EXCLUDED.value,
           updated_at = NOW()`,
        [
          key,
          item.category || "GENERAL",
          item.label || key,
          storedValue,
          isSecret,
          item.description || null,
        ]
      );
      configCache.delete(key);
    }
    return this.listConfigs();
  },

  async getPublicAssets() {
    await ensureAdminTables();
    const res = await pool.query(
      `SELECT id, asset_key AS "assetKey", category, label, image_url AS "imageUrl", alt_text AS "altText", is_active AS "isActive", updated_at AS "updatedAt"
       FROM store.system_assets
       WHERE is_active = true
       ORDER BY category ASC, asset_key ASC`
    );
    return res.rows;
  },

  async getPublicRuntimeFlags() {
    const [googleVal, auditVal, emailVerifVal, devQaVal] = await Promise.all([
      this.getConfigValue("GOOGLE_OAUTH_ENABLED", String(env.GOOGLE_OAUTH_ENABLED ?? false)),
      this.getConfigValue("AUDIT_LOG_ENABLED", "true"),
      this.getConfigValue("REQUIRE_EMAIL_VERIFICATION", String(env.REQUIRE_EMAIL_VERIFICATION ?? true)),
      this.getConfigValue("ENABLE_DEV_QA", String(env.ENABLE_DEV_QA ?? false)),
    ]);
    return {
      googleOauthEnabled: googleVal.toLowerCase() === "true",
      auditLogEnabled: auditVal.toLowerCase() !== "false",
      requireEmailVerification: emailVerifVal.toLowerCase() === "true",
      enableDevQa: devQaVal.toLowerCase() === "true",
    };
  },

  async listAssets() {
    await ensureAdminTables();
    const res = await pool.query(
      `SELECT id, asset_key AS "assetKey", category, label, image_url AS "imageUrl", alt_text AS "altText", is_active AS "isActive", updated_at AS "updatedAt"
       FROM store.system_assets
       ORDER BY category ASC, asset_key ASC`
    );
    return res.rows;
  },

  async upsertAsset(payload: {
    assetKey: string;
    category: string;
    label: string;
    imageUrl: string;
    altText?: string;
    isActive?: boolean;
  }) {
    await ensureAdminTables();
    const assetKey = String(payload.assetKey || "").trim().toUpperCase().replace(/\s+/g, "_");
    if (!assetKey) {
      throw new AppError("Asset key wajib diisi.", 400);
    }
    const res = await pool.query(
      `INSERT INTO store.system_assets (asset_key, category, label, image_url, alt_text, is_active, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (asset_key) DO UPDATE SET
         category = EXCLUDED.category,
         label = EXCLUDED.label,
         image_url = EXCLUDED.image_url,
         alt_text = EXCLUDED.alt_text,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()
       RETURNING id, asset_key AS "assetKey", category, label, image_url AS "imageUrl", alt_text AS "altText", is_active AS "isActive", updated_at AS "updatedAt"`,
      [
        assetKey,
        payload.category || "BRAND",
        payload.label || assetKey,
        payload.imageUrl || "",
        payload.altText || payload.label || assetKey,
        payload.isActive ?? true,
      ]
    );
    return res.rows[0];
  },

  async deleteAsset(id: string) {
    await ensureAdminTables();
    await pool.query(`DELETE FROM store.system_assets WHERE id = $1`, [id]);
    return { deleted: true };
  },

  async getServerHealth() {
    await ensureAdminTables();
    const dbStart = Date.now();
    let dbOk = false;
    let dbLatencyMs = 0;
    try {
      await pool.query("SELECT 1");
      dbOk = true;
      dbLatencyMs = Date.now() - dbStart;
    } catch {
      dbOk = false;
    }

    const biteshipKey = await this.getConfigValue("BITESHIP_API_KEY", env.BITESHIP_API_KEY || "");
    const xenditKey = await this.getConfigValue("XENDIT_SECRET_KEY", env.XENDIT_SECRET_KEY || "");
    const hsisUrl = await this.getConfigValue("URL_HSIS_API", env.URL_HSIS_API || "");

    const mem = process.memoryUsage();
    return {
      status: dbOk ? "HEALTHY" : "DEGRADED",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      nodeEnv: env.NODE_ENV,
      database: {
        connected: dbOk,
        latencyMs: dbLatencyMs,
      },
      memory: {
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      },
      integrations: {
        biteshipConfigured: Boolean(biteshipKey),
        xenditConfigured: Boolean(xenditKey),
        hsisConfigured: Boolean(hsisUrl),
        originPostalCode: await this.getConfigValue("STORE_ORIGIN_POSTAL_CODE", env.STORE_ORIGIN_POSTAL_CODE || "26111"),
      },
    };
  },

  async listUsers() {
    await ensureAdminTables();
    const res = await pool.query(
      `SELECT u.id, u."fullName", u.email, u."phoneNumber", u."userType",
              u.position, u."isActive", u."createdAt"
       FROM core_auth.users u
       ORDER BY u."createdAt" DESC
       LIMIT 200`
    );
    return res.rows;
  },

  async updateUserAccess(
    userId: string,
    payload: { userType?: string; position?: string; isActive?: boolean }
  ) {
    await ensureAdminTables();
    const existing = await pool.query(
      `SELECT id, "userType", position, "isActive" FROM core_auth.users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    if (existing.rows.length === 0) {
      throw new AppError("Pengguna tidak ditemukan.", 404);
    }
    const cur = existing.rows[0];
    const nextType = payload.userType !== undefined ? payload.userType : cur.userType;
    const nextPos = payload.position !== undefined ? payload.position : cur.position;
    const nextActive = payload.isActive !== undefined ? payload.isActive : cur.isActive;

    const updated = await pool.query(
      `UPDATE core_auth.users
       SET "userType" = $2, position = $3, "isActive" = $4, "updatedAt" = NOW()
       WHERE id = $1
       RETURNING id, "fullName", email, "phoneNumber", "userType", position, "isActive", "createdAt"`,
      [userId, nextType, nextPos, nextActive]
    );
    return updated.rows[0];
  },

  async getMigrationStatus() {
    await ensureAdminTables();
    const migrationsDir = path.resolve(process.cwd(), "migrations/app");
    let migrationFolders: string[] = [];
    try {
      if (fs.existsSync(migrationsDir)) {
        migrationFolders = fs
          .readdirSync(migrationsDir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort()
          .reverse();
      }
    } catch {
      migrationFolders = [];
    }

    let markerInfo: { exists: boolean; updatedAt: string | null } = {
      exists: false,
      updatedAt: null,
    };
    try {
      const mRes = await pool.query(
        `SELECT updated_at FROM prisma_contract.marker ORDER BY updated_at DESC LIMIT 1`
      );
      if (mRes.rows.length > 0) {
        markerInfo = {
          exists: true,
          updatedAt: mRes.rows[0].updated_at || null,
        };
      }
    } catch {
      markerInfo = { exists: false, updatedAt: null };
    }

    const tableStats: Array<{ table: string; count: number }> = [];
    const tablesToCheck = [
      "core_auth.users",
      "products.products",
      "orders.orders",
      "store.agents",
      "store.system_configs",
      "store.audit_logs",
      "store.error_logs",
    ];
    for (const tbl of tablesToCheck) {
      try {
        const cRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${tbl}`);
        tableStats.push({ table: tbl, count: Number(cRes.rows[0]?.cnt ?? 0) });
      } catch {
        tableStats.push({ table: tbl, count: -1 });
      }
    }

    return {
      migrationFolders,
      marker: markerInfo,
      tableStats,
    };
  },

  async runManualMigration(mode: "schema_guard" | "rbac_seed" | "db_sync" = "schema_guard") {
    const startedAt = Date.now();
    try {
      if (mode === "schema_guard") {
        await ensureSchemaColumns();
        return {
          mode,
          success: true,
          durationMs: Date.now() - startedAt,
          output: "Schema Guard selesai dijalankan (tabel, kolom, trigger, dan index ERP terverifikasi idempoten).",
        };
      }

      if (mode === "rbac_seed") {
        await ensureRbacSeeded();
        return {
          mode,
          success: true,
          durationMs: Date.now() - startedAt,
          output: "RBAC Roles & Permissions seed berhasil disinkronkan.",
        };
      }

      if (mode === "db_sync") {
        const result = await new Promise<{ exitCode: number; stdout: string; stderr: string }>(
          (resolve) => {
            const child = spawn("bun", ["src/scripts/db-sync.ts"], {
              cwd: process.cwd(),
              env: { ...process.env },
              shell: process.platform === "win32",
            });
            let stdout = "";
            let stderr = "";
            const timer = setTimeout(() => {
              try {
                child.kill();
              } catch {}
              resolve({
                exitCode: 124,
                stdout,
                stderr: `${stderr}\nTimeout setelah 120 detik.`,
              });
            }, 120_000);

            child.stdout?.on("data", (d) => {
              stdout += d.toString();
            });
            child.stderr?.on("data", (d) => {
              stderr += d.toString();
            });
            child.on("close", (code) => {
              clearTimeout(timer);
              resolve({ exitCode: code ?? 1, stdout, stderr });
            });
            child.on("error", (err) => {
              clearTimeout(timer);
              resolve({ exitCode: 1, stdout, stderr: err.message });
            });
          }
        );

        const combined = [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join("\n");
        if (result.exitCode !== 0) {
          void logSystemError({
            level: "ERROR",
            source: "ADMIN_MIGRATION",
            message: `Manual db_sync gagal (exitCode=${result.exitCode})`,
            metadata: { output: combined.slice(0, 2000) },
          });
        }
        return {
          mode,
          success: result.exitCode === 0,
          exitCode: result.exitCode,
          durationMs: Date.now() - startedAt,
          output: combined || "db-sync selesai tanpa output tambahan.",
        };
      }

      throw new AppError("Mode migrasi tidak dikenali.", 400);
    } catch (err: any) {
      void logSystemError({
        level: "ERROR",
        source: "ADMIN_MIGRATION",
        message: err?.message || `Migrasi ${mode} gagal`,
        stack: err?.stack || null,
      });
      throw err;
    }
  },

  async clearRuntimeCaches() {
    const clearedKeys = configCache.size;
    configCache.clear();
    adminTablesEnsured = false;
    return {
      clearedConfigKeys: clearedKeys,
      timestamp: new Date().toISOString(),
    };
  },

  async listWaLogs(opts?: { limit?: number; status?: string }) {
    await ensureWaLogsTable();
    const limit = Math.min(200, Math.max(1, Number(opts?.limit || 50)));
    const conditions: string[] = [];
    const params: any[] = [];
    if (opts?.status && opts.status !== "ALL") {
      params.push(opts.status.toUpperCase());
      conditions.push(`status = $${params.length}`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    params.push(limit);

    const res = await pool.query(
      `SELECT id, channel, provider, target_phone AS "targetPhone",
              redirected_to_test AS "redirectedToTest", status, message,
              error_reason AS "errorReason", created_at AS "createdAt"
       FROM store.wa_logs
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params
    );
    return res.rows || [];
  },

  async clearWaLogs() {
    await ensureWaLogsTable();
    const res = await pool.query(`DELETE FROM store.wa_logs`);
    return { deleted: res.rowCount ?? 0 };
  },

  async listErrorLogs(opts?: { status?: "all" | "open" | "resolved"; search?: string; limit?: number }) {
    return listSystemErrors(opts);
  },

  async resolveErrorLog(id: string, resolved: boolean) {
    const updated = await setSystemErrorResolved(id, resolved);
    if (!updated) {
      throw new AppError("Log error tidak ditemukan.", 404);
    }
    return updated;
  },

  async clearErrorLogs(onlyResolved = true) {
    return clearSystemErrors(onlyResolved);
  },

  async ensureSubscriptionsTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS store.admin_service_subscriptions (
        id VARCHAR(64) PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        category VARCHAR(64) NOT NULL DEFAULT 'LIBRARY_OTHER',
        plan_name VARCHAR(120) NOT NULL DEFAULT 'Free Tier',
        billing_cycle VARCHAR(32) NOT NULL DEFAULT 'MONTHLY',
        currency VARCHAR(10) NOT NULL DEFAULT 'IDR',
        cost_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
        next_billing_date DATE,
        billing_url TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM store.admin_service_subscriptions`
    );
    if (Number(countRes.rows[0]?.cnt || 0) === 0) {
      const defaults = [
        {
          id: "sub-vercel",
          name: "Vercel",
          category: "HOSTING",
          planName: "Hobby (Free) / Pro ($20/bln)",
          billingCycle: "MONTHLY",
          currency: "USD",
          costAmount: 0,
          status: "FREE_TIER",
          billingUrl: "https://vercel.com/dashboard",
          notes: "Hosting Frontend Next.js & Edge CDN. Upgrade ke Pro jika bandwidth/team bertambah.",
        },
        {
          id: "sub-render",
          name: "Render",
          category: "HOSTING",
          planName: "Free / Starter ($7/bln)",
          billingCycle: "MONTHLY",
          currency: "USD",
          costAmount: 0,
          status: "FREE_TIER",
          billingUrl: "https://dashboard.render.com",
          notes: "Hosting Backend Fastify API. Upgrade ke Starter untuk menghindari cold start.",
        },
        {
          id: "sub-supabase",
          name: "Supabase",
          category: "DATABASE",
          planName: "Free Tier / Pro ($25/bln)",
          billingCycle: "MONTHLY",
          currency: "USD",
          costAmount: 0,
          status: "FREE_TIER",
          billingUrl: "https://supabase.com/dashboard",
          notes: "Database PostgreSQL & Storage media produk.",
        },
        {
          id: "sub-xendit",
          name: "Xendit",
          category: "PAYMENT_GATEWAY",
          planName: "Pay-as-you-go (Biaya per transaksi)",
          billingCycle: "PAY_PER_USE",
          currency: "IDR",
          costAmount: 0,
          status: "ACTIVE",
          billingUrl: "https://dashboard.xendit.co",
          notes: "Payment gateway QRIS, Virtual Account, & E-Wallet.",
        },
        {
          id: "sub-biteship",
          name: "Biteship",
          category: "SHIPPING",
          planName: "Pay-as-you-go (Saldo Ongkir & API)",
          billingCycle: "PAY_PER_USE",
          currency: "IDR",
          costAmount: 0,
          status: "ACTIVE",
          billingUrl: "https://dashboard.biteship.com",
          notes: "Integrasi cek ongkir, order kurir, dan pelacakan resi otomatis.",
        },
        {
          id: "sub-whatsapp",
          name: "WhatsApp Gateway (Fonnte)",
          category: "MESSAGING",
          planName: "Starter / Reguler",
          billingCycle: "MONTHLY",
          currency: "IDR",
          costAmount: 0,
          status: "ACTIVE",
          billingUrl: "https://md.fonnte.com",
          notes: "Notifikasi order status PAID, resi pengiriman, dan pengingat restock.",
        },
      ];
      for (const item of defaults) {
        await pool.query(
          `INSERT INTO store.admin_service_subscriptions
             (id, name, category, plan_name, billing_cycle, currency, cost_amount, status, billing_url, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO NOTHING`,
          [
            item.id,
            item.name,
            item.category,
            item.planName,
            item.billingCycle,
            item.currency,
            item.costAmount,
            item.status,
            item.billingUrl,
            item.notes,
          ]
        );
      }
    }
  },

  async listSubscriptions() {
    await this.ensureSubscriptionsTable();
    const res = await pool.query(`
      SELECT id, name, category,
             plan_name AS "planName",
             billing_cycle AS "billingCycle",
             currency,
             cost_amount::float AS "costAmount",
             status,
             TO_CHAR(next_billing_date, 'YYYY-MM-DD') AS "nextBillingDate",
             billing_url AS "billingUrl",
             notes,
             created_at AS "createdAt",
             updated_at AS "updatedAt"
      FROM store.admin_service_subscriptions
      ORDER BY created_at ASC
    `);
    return res.rows || [];
  },

  async upsertSubscription(payload: {
    id?: string;
    name: string;
    category?: string;
    planName?: string;
    billingCycle?: string;
    currency?: string;
    costAmount?: number;
    status?: string;
    nextBillingDate?: string | null;
    billingUrl?: string | null;
    notes?: string | null;
  }) {
    await this.ensureSubscriptionsTable();
    const name = String(payload.name || "").trim();
    if (!name) {
      throw new AppError("Nama layanan / library wajib diisi.", 400);
    }
    const id = payload.id?.trim() || `sub-${Date.now()}`;
    const res = await pool.query(
      `INSERT INTO store.admin_service_subscriptions
         (id, name, category, plan_name, billing_cycle, currency, cost_amount, status, next_billing_date, billing_url, notes, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10, $11, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         plan_name = EXCLUDED.plan_name,
         billing_cycle = EXCLUDED.billing_cycle,
         currency = EXCLUDED.currency,
         cost_amount = EXCLUDED.cost_amount,
         status = EXCLUDED.status,
         next_billing_date = EXCLUDED.next_billing_date,
         billing_url = EXCLUDED.billing_url,
         notes = EXCLUDED.notes,
         updated_at = NOW()
       RETURNING id, name, category,
                 plan_name AS "planName",
                 billing_cycle AS "billingCycle",
                 currency,
                 cost_amount::float AS "costAmount",
                 status,
                 TO_CHAR(next_billing_date, 'YYYY-MM-DD') AS "nextBillingDate",
                 billing_url AS "billingUrl",
                 notes`,
      [
        id,
        name,
        String(payload.category || "LIBRARY_OTHER").toUpperCase(),
        String(payload.planName || "Free Tier").trim(),
        String(payload.billingCycle || "MONTHLY").toUpperCase(),
        String(payload.currency || "IDR").toUpperCase(),
        Math.max(0, Number(payload.costAmount || 0)),
        String(payload.status || "ACTIVE").toUpperCase(),
        payload.nextBillingDate ? payload.nextBillingDate : null,
        payload.billingUrl || null,
        payload.notes || null,
      ]
    );
    return res.rows[0];
  },

  async deleteSubscription(id: string) {
    await this.ensureSubscriptionsTable();
    const res = await pool.query(
      `DELETE FROM store.admin_service_subscriptions WHERE id = $1`,
      [id]
    );
    if ((res.rowCount ?? 0) === 0) {
      throw new AppError("Data langganan tidak ditemukan.", 404);
    }
    return true;
  },
};
