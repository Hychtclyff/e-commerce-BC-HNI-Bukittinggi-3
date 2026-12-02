import axios from "axios";
import crypto from "crypto";
import { pool } from "@/prisma/db";
import { env } from "@/config/env";
import { adminService } from "@/modules/admin/admin.service";

export type WaProvider = "MOCK" | "FONNTE" | "META_CLOUD";

export interface SendWaResult {
  ok: boolean;
  provider: WaProvider;
  targetPhone: string;
  redirectedToTest: boolean;
  skippedReason?: string;
}

function normalizeWaPhone(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let waLogsTableEnsured = false;

export async function ensureWaLogsTable() {
  if (waLogsTableEnsured) return;
  try {
    await pool.query(`CREATE SCHEMA IF NOT EXISTS store`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS store.wa_logs (
        id VARCHAR(64) PRIMARY KEY,
        channel VARCHAR(40) NOT NULL DEFAULT 'TRANSACTIONAL',
        provider VARCHAR(30) NOT NULL DEFAULT 'MOCK',
        target_phone VARCHAR(40) NOT NULL,
        redirected_to_test BOOLEAN NOT NULL DEFAULT false,
        status VARCHAR(30) NOT NULL DEFAULT 'SENT',
        message TEXT NOT NULL,
        error_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    waLogsTableEnsured = true;
  } catch {
    // ignore in unit tests with mocked pool
  }
}

async function persistWaLog(entry: {
  channel: "TRANSACTIONAL" | "MARKETING";
  provider: WaProvider;
  targetPhone: string;
  redirectedToTest: boolean;
  status: "SENT" | "MOCK" | "FAILED";
  message: string;
  errorReason?: string;
}) {
  try {
    await ensureWaLogsTable();
    const id = `WA-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    await pool.query(
      `INSERT INTO store.wa_logs
         (id, channel, provider, target_phone, redirected_to_test, status, message, error_reason, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
      [
        id,
        entry.channel,
        entry.provider,
        entry.targetPhone || "-",
        entry.redirectedToTest,
        entry.status,
        entry.message,
        entry.errorReason || null,
      ]
    );
  } catch {
    // non-blocking: jangan pernah gagalkan proses utama
  }
}

export const whatsappService = {
  async sendWithToken(
    rawPhone: string,
    message: string,
    tokenConfigKey: "WA_TRANSACTIONAL_TOKEN" | "WA_MARKETING_TOKEN",
    minDelayMs: number,
    maxDelayMs: number,
    options?: { skipDelay?: boolean }
  ): Promise<SendWaResult> {
    const providerRaw = await adminService.getConfigValue("WA_PROVIDER", "MOCK");
    const provider = (["MOCK", "FONNTE", "META_CLOUD"].includes(providerRaw.toUpperCase())
      ? providerRaw.toUpperCase()
      : "MOCK") as WaProvider;

    const testPhone = await adminService.getConfigValue("TEST_WA_PHONE", "");
    const isNonProd = env.NODE_ENV !== "production";
    const redirectedToTest = Boolean(isNonProd && testPhone.trim());
    const effectiveRaw = redirectedToTest ? testPhone : rawPhone;
    const targetPhone = normalizeWaPhone(effectiveRaw);

    const channel: "TRANSACTIONAL" | "MARKETING" =
      tokenConfigKey === "WA_MARKETING_TOKEN" ? "MARKETING" : "TRANSACTIONAL";

    if (!targetPhone) {
      return {
        ok: false,
        provider,
        targetPhone: "",
        redirectedToTest,
        skippedReason: "Nomor WhatsApp tujuan kosong.",
      };
    }

    try {
      if (!options?.skipDelay && env.NODE_ENV === "production" && provider !== "MOCK" && maxDelayMs > 0) {
        const delayMs = minDelayMs + Math.floor(Math.random() * Math.max(1, maxDelayMs - minDelayMs));
        await sleep(delayMs);
      }

      if (provider === "MOCK") {
        console.info(`[WA_MOCK_LOG] (${tokenConfigKey}) -> ${targetPhone}${redirectedToTest ? " (DEV_REDIRECT)" : ""}: ${message}`);
        void persistWaLog({ channel, provider: "MOCK", targetPhone, redirectedToTest, status: "MOCK", message });
        return { ok: true, provider: "MOCK", targetPhone, redirectedToTest };
      }

      const token = await adminService.getConfigValue(tokenConfigKey, "");
      if (!token) {
        console.info(`[WA_FALLBACK_MOCK] ${tokenConfigKey} belum diisi -> ${targetPhone}: ${message}`);
        const reason = `${tokenConfigKey} belum dikonfigurasi, dicatat sebagai MOCK.`;
        void persistWaLog({ channel, provider: "MOCK", targetPhone, redirectedToTest, status: "MOCK", message, errorReason: reason });
        return {
          ok: true,
          provider: "MOCK",
          targetPhone,
          redirectedToTest,
          skippedReason: reason,
        };
      }

      if (provider === "FONNTE") {
        await axios.post(
          "https://api.fonnte.com/send",
          { target: targetPhone, message },
          { headers: { Authorization: token }, timeout: 10_000 }
        );
        void persistWaLog({ channel, provider: "FONNTE", targetPhone, redirectedToTest, status: "SENT", message });
        return { ok: true, provider: "FONNTE", targetPhone, redirectedToTest };
      }

      const metaPhoneId = await adminService.getConfigValue("WA_META_PHONE_NUMBER_ID", "");
      if (!metaPhoneId) {
        const reason = "WA_META_PHONE_NUMBER_ID belum dikonfigurasi.";
        void persistWaLog({ channel, provider: "META_CLOUD", targetPhone, redirectedToTest, status: "FAILED", message, errorReason: reason });
        return {
          ok: false,
          provider: "META_CLOUD",
          targetPhone,
          redirectedToTest,
          skippedReason: reason,
        };
      }

      await axios.post(
        `https://graph.facebook.com/v20.0/${metaPhoneId}/messages`,
        {
          messaging_product: "whatsapp",
          to: targetPhone,
          type: "text",
          text: { body: message },
        },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 10_000 }
      );
      void persistWaLog({ channel, provider: "META_CLOUD", targetPhone, redirectedToTest, status: "SENT", message });
      return { ok: true, provider: "META_CLOUD", targetPhone, redirectedToTest };
    } catch (err: any) {
      const reason = err?.message || "WA gateway error";
      console.warn(`[whatsappService] Gagal kirim WA ke ${targetPhone}:`, reason);
      void persistWaLog({ channel, provider, targetPhone, redirectedToTest, status: "FAILED", message, errorReason: reason });
      return {
        ok: false,
        provider,
        targetPhone,
        redirectedToTest,
        skippedReason: reason,
      };
    }
  },

  /**
   * Mengirim pesan WhatsApp transaksional satu arah (Nomor A, delay 2-5 detik di prod).
   */
  async sendTransactional(
    rawPhone: string,
    message: string,
    options?: { skipDelay?: boolean }
  ): Promise<SendWaResult> {
    return this.sendWithToken(rawPhone, message, "WA_TRANSACTIONAL_TOKEN", 2000, 5000, options);
  },

  /**
   * Mengirim pesan WhatsApp pengingat/promo terjadwal (Nomor B, delay 30-60 detik di prod).
   */
  async sendMarketing(
    rawPhone: string,
    message: string,
    options?: { skipDelay?: boolean }
  ): Promise<SendWaResult> {
    return this.sendWithToken(rawPhone, message, "WA_MARKETING_TOKEN", 30_000, 60_000, options);
  },

  /** FR-10: Notifikasi Order Masuk (PAID) ke Owner */
  async notifyOwnerOrderPaid(params: {
    orderNumber: string;
    customerName: string;
    courier: string;
    totalAmount: number;
    itemsSummary?: string;
  }) {
    const ownerPhone = await adminService.getConfigValue("OWNER_WA_PHONE", "");
    if (!ownerPhone && env.NODE_ENV === "production") return null;

    const msg =
      `[TIJARAH BC3] Order Baru LUNAS #${params.orderNumber}\n` +
      `Pembeli: ${params.customerName}\n` +
      `Kurir: ${params.courier}\n` +
      `Total: Rp ${Number(params.totalAmount || 0).toLocaleString("id-ID")}\n` +
      (params.itemsSummary ? `Item: ${params.itemsSummary}\n` : "") +
      `Segera siapkan barang & sinkronkan ke HSIS.`;

    return this.sendTransactional(ownerPhone || "0800000000", msg);
  },

  /** FR-11: Notifikasi Approval Profil HNI ke Owner */
  async notifyOwnerProfilePending(params: {
    userName: string;
    hniMemberId: string;
    phone?: string | null;
  }) {
    const ownerPhone = await adminService.getConfigValue("OWNER_WA_PHONE", "");
    if (!ownerPhone && env.NODE_ENV === "production") return null;

    const approvalLink = `${env.FRONTEND_URL}/id/store?tab=agents`;
    const msg =
      `[TIJARAH BC3] Pengajuan Verifikasi Agen HNI\n` +
      `Nama: ${params.userName}\n` +
      `ID HNI: ${params.hniMemberId}\n` +
      (params.phone ? `No HP: ${params.phone}\n` : "") +
      `Tinjau & Setujui: ${approvalLink}`;

    return this.sendTransactional(ownerPhone || "0800000000", msg);
  },

  /** FR-12: Notifikasi Transaksi Selesai ke Customer */
  async notifyCustomerOrderCompleted(params: {
    customerPhone?: string | null;
    customerName: string;
    orderNumber: string;
    slug?: string | null;
  }) {
    if (!params.customerPhone) return null;
    const receiptLink = `${env.FRONTEND_URL}/id/orders/${params.slug || params.orderNumber}`;
    const msg =
      `Assalamu'alaikum ${params.customerName},\n` +
      `Pesanan #${params.orderNumber} di BC HNI 3 Bukittinggi telah sampai/selesai.\n` +
      `Lihat struk digital: ${receiptLink}\n` +
      `Terima kasih telah berbelanja di TIJARAH-3.`;

    return this.sendTransactional(params.customerPhone, msg);
  },
};
