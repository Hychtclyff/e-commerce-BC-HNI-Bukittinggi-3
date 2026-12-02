import { pool } from "@/prisma/db";
import { env } from "@/config/env";
import { adminService } from "@/modules/admin/admin.service";
import { whatsappService } from "@/services/whatsapp.service";

export async function runRestockReminders(options?: { limit?: number; skipDelay?: boolean }) {
  const limit = Math.min(100, Math.max(1, Number(options?.limit || 50)));
  const cooldownRaw = await adminService.getConfigValue("WA_MARKETING_COOLDOWN_DAYS", "14");
  const cooldownDays = Math.max(7, Number(cooldownRaw) || 14);

  const candidatesRes = await pool.query(
    `SELECT DISTINCT ON (u.id)
        u.id AS "userId",
        u."fullName",
        u."phoneNumber",
        p.id AS "productId",
        p.name AS "productName",
        p.restock_cycle_days AS "restockCycleDays"
     FROM orders.orders o
     JOIN orders.order_items oi ON oi."orderId" = o.id
     JOIN products.products p ON p.id = oi."productId"
     JOIN core_auth.users u ON u.id = o."userId"
     WHERE o."orderStatus" = 'COMPLETED'
       AND p.restock_cycle_days IS NOT NULL
       AND p.restock_cycle_days > 0
       AND o."updatedAt" <= NOW() - (p.restock_cycle_days * INTERVAL '1 day')
       AND COALESCE(u.wa_marketing_opt_in, true) = true
       AND u."isActive" = true
       AND COALESCE(u."isDeleted", false) = false
       AND u."phoneNumber" IS NOT NULL
       AND (
         u.last_marketing_wa_at IS NULL
         OR u.last_marketing_wa_at <= NOW() - ($1::int * INTERVAL '1 day')
       )
       AND NOT EXISTS (
         SELECT 1
         FROM orders.orders o2
         JOIN orders.order_items oi2 ON oi2."orderId" = o2.id
         WHERE o2."userId" = u.id
           AND oi2."productId" = p.id
           AND o2."createdAt" > o."createdAt"
           AND o2."orderStatus" <> 'CANCELLED'
       )
     ORDER BY u.id, o."updatedAt" DESC
     LIMIT $2`,
    [cooldownDays, limit]
  );

  let sentCount = 0;
  for (const row of candidatesRes.rows || []) {
    const msg =
      `Assalamu'alaikum ${row.fullName || "Sahabat HNI"},\n` +
      `Sudah ${row.restockCycleDays} hari sejak pembelian ${row.productName} Anda di BC HNI 3 Bukittinggi.\n` +
      `Yuk cek stok & pesan ulang sebelum habis: ${env.FRONTEND_URL}/id/shop\n` +
      `(Anda dapat menonaktifkan pengingat ini di Pengaturan Profil.)`;

    const waRes = await whatsappService.sendMarketing(row.phoneNumber, msg, {
      skipDelay: options?.skipDelay,
    });
    if (waRes.ok) {
      await pool
        .query(`UPDATE core_auth.users SET last_marketing_wa_at = NOW() WHERE id = $1`, [row.userId])
        .catch(() => {});
      sentCount++;
    }
  }

  return {
    scanned: (candidatesRes.rows || []).length,
    sentCount,
    cooldownDays,
  };
}

export async function sendSeasonalBroadcast(params: {
  title: string;
  message: string;
  limit?: number;
  skipDelay?: boolean;
}) {
  const limit = Math.min(200, Math.max(1, Number(params.limit || 50)));
  const cooldownRaw = await adminService.getConfigValue("WA_MARKETING_COOLDOWN_DAYS", "14");
  const cooldownDays = Math.max(7, Number(cooldownRaw) || 14);

  const usersRes = await pool.query(
    `SELECT id, "fullName", "phoneNumber"
     FROM core_auth.users
     WHERE COALESCE(wa_marketing_opt_in, true) = true
       AND "isActive" = true
       AND COALESCE("isDeleted", false) = false
       AND "phoneNumber" IS NOT NULL
       AND (
         last_marketing_wa_at IS NULL
         OR last_marketing_wa_at <= NOW() - ($1::int * INTERVAL '1 day')
       )
     ORDER BY "createdAt" DESC
     LIMIT $2`,
    [cooldownDays, limit]
  );

  let sentCount = 0;
  for (const user of usersRes.rows || []) {
    const body =
      `*${params.title}*\n` +
      `Assalamu'alaikum ${user.fullName || "Sahabat HNI"},\n` +
      `${params.message}\n` +
      `Belanja sekarang: ${env.FRONTEND_URL}/id/shop`;

    const waRes = await whatsappService.sendMarketing(user.phoneNumber, body, {
      skipDelay: params.skipDelay,
    });
    if (waRes.ok) {
      await pool
        .query(`UPDATE core_auth.users SET last_marketing_wa_at = NOW() WHERE id = $1`, [user.id])
        .catch(() => {});
      sentCount++;
    }
  }

  return {
    targeted: (usersRes.rows || []).length,
    sentCount,
    cooldownDays,
  };
}
