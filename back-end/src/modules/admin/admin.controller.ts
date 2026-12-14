import { FastifyRequest, FastifyReply } from "fastify";
import { adminService } from "./admin.service";
import { responseUtil } from "@/utils/response";
import { logStoreActivity } from "@/utils/auditLog";
import { logSystemError, type ErrorCategory } from "@/utils/errorLog";
import { whatsappService } from "@/services/whatsapp.service";
import { runRestockReminders, sendSeasonalBroadcast } from "@/cron/restockReminder";

export const adminController = {
  async getPublicAssets(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.getPublicAssets();
    return responseUtil.success({ reply, data, message: "Asset publik berhasil dimuat" });
  },

  async getPublicFlags(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.getPublicRuntimeFlags();
    return responseUtil.success({ reply, data, message: "Konfigurasi publik berhasil dimuat" });
  },

  async getHealth(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.getServerHealth();
    return responseUtil.success({ reply, data, message: "Status kesehatan server berhasil dimuat" });
  },

  async getConfigs(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.listConfigs();
    return responseUtil.success({ reply, data, message: "Konfigurasi sistem berhasil dimuat" });
  },

  async updateConfigs(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as { items?: any[] };
    const items = Array.isArray(body.items) ? body.items : [];
    const beforeConfigs = await adminService.listConfigs();
    const beforeMap = Object.fromEntries(
      beforeConfigs
        .filter((c) => items.some((it) => it.key === c.key))
        .map((c) => [c.key, c.value])
    );
    const data = await adminService.upsertConfigs(items);
    const afterMap = Object.fromEntries(items.map((it) => [it.key, it.value]));
    const actor = (req as any).storeUser || (req as any).user;
    void logStoreActivity({
      actorId: actor?.id || actor?.userId,
      actorEmail: actor?.email,
      actorRole: actor?.staffRole || actor?.userType,
      action: "ADMIN_UPDATE_CONFIGS",
      module: "SYSTEM_CONFIG",
      method: req.method,
      path: req.url,
      beforeData: beforeMap,
      afterData: afterMap,
      payload: body,
      summary: `Memperbarui ${items.length} konfigurasi sistem (${items.map((i) => i.key).join(", ")})`,
    });
    return responseUtil.success({ reply, data, message: "Konfigurasi sistem berhasil disimpan" });
  },

  async getAssets(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.listAssets();
    return responseUtil.success({ reply, data, message: "Daftar asset berhasil dimuat" });
  },

  async upsertAsset(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as any;
    const data = await adminService.upsertAsset(body);
    return responseUtil.success({ reply, data, message: "Asset berhasil disimpan" });
  },

  async deleteAsset(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as { id: string };
    const data = await adminService.deleteAsset(id);
    return responseUtil.success({ reply, data, message: "Asset berhasil dihapus" });
  },

  async getUsers(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.listUsers();
    return responseUtil.success({ reply, data, message: "Daftar pengguna berhasil dimuat" });
  },

  async updateUser(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as { id: string };
    const body = (req.body || {}) as any;
    const data = await adminService.updateUserAccess(id, body);
    const actor = (req as any).user;
    void logStoreActivity({
      actorId: actor?.id || actor?.userId,
      actorEmail: actor?.email,
      actorRole: actor?.userType,
      action: "ADMIN_UPDATE_USER",
      module: "ADMIN",
      entityId: id,
      summary: `Memperbarui akses user ${id}`,
      metadata: body,
    });
    return responseUtil.success({ reply, data, message: "Akses & jabatan pengguna berhasil diperbarui" });
  },

  async getMigrationStatus(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.getMigrationStatus();
    return responseUtil.success({ reply, data, message: "Status migrasi database berhasil dimuat" });
  },

  async runMigration(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as { mode?: "schema_guard" | "rbac_seed" | "db_sync" };
    const mode = body.mode || "schema_guard";
    const data = await adminService.runManualMigration(mode);
    const actor = (req as any).user;
    void logStoreActivity({
      actorId: actor?.id || actor?.userId,
      actorEmail: actor?.email,
      actorRole: actor?.userType,
      action: "ADMIN_RUN_MIGRATION",
      module: "ADMIN",
      entityId: mode,
      summary: `Menjalankan migrasi manual (${mode}): ${data.success ? "SUKSES" : "GAGAL"}`,
      metadata: { mode, durationMs: data.durationMs, success: data.success },
    });
    return responseUtil.success({
      reply,
      data,
      message: data.success ? `Migrasi ${mode} selesai dijalankan` : `Migrasi ${mode} selesai dengan error`,
    });
  },

  async clearCache(req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.clearRuntimeCaches();
    const actor = (req as any).user;
    void logStoreActivity({
      actorId: actor?.id || actor?.userId,
      actorEmail: actor?.email,
      actorRole: actor?.userType,
      action: "ADMIN_CLEAR_CACHE",
      module: "ADMIN",
      summary: `Membersihkan cache konfigurasi runtime (${data.clearedConfigKeys} key)`,
    });
    return responseUtil.success({ reply, data, message: "Cache konfigurasi runtime berhasil dibersihkan" });
  },

  async getErrorLogs(req: FastifyRequest, reply: FastifyReply) {
    const q = (req.query || {}) as {
      status?: "all" | "open" | "resolved";
      category?: "ALL" | ErrorCategory;
      search?: string;
      limit?: string;
    };
    const data = await adminService.listErrorLogs({
      status: q.status || "all",
      category: q.category || "ALL",
      search: q.search,
      limit: q.limit ? Number(q.limit) : 150,
    });
    return responseUtil.success({ reply, data, message: "Log error sistem berhasil dimuat" });
  },

  async bulkDeleteErrorLogs(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as { ids?: string[] };
    const ids = Array.isArray(body.ids) ? body.ids : [];
    if (ids.length === 0) {
      return responseUtil.badRequest(reply, "Pilih minimal satu log error untuk dihapus.");
    }
    const data = await adminService.bulkDeleteErrorLogs(ids);
    return responseUtil.success({ reply, data, message: `${data.deletedCount} log error berhasil dihapus` });
  },

  async reportClientError(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as {
      message?: string;
      stack?: string;
      path?: string;
      metadata?: Record<string, any>;
    };
    if (!body.message || !String(body.message).trim()) {
      return responseUtil.badRequest(reply, "Pesan error wajib diisi.");
    }
    const reqUser = (req as any).user;
    await logSystemError({
      level: "ERROR",
      source: "FRONTEND_CLIENT",
      method: "CLIENT",
      path: body.path || null,
      statusCode: 500,
      message: String(body.message),
      stack: body.stack || null,
      userId: reqUser?.id || null,
      userEmail: reqUser?.email || null,
      metadata: body.metadata || null,
    });
    return responseUtil.created({ reply, data: { recorded: true }, message: "Error client berhasil dicatat" });
  },

  async testWaNotification(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as {
      phone?: string;
      message?: string;
      channel?: "TRANSACTIONAL" | "MARKETING";
    };
    if (!body.phone || !String(body.phone).trim()) {
      return responseUtil.badRequest(reply, "Nomor WhatsApp tujuan wajib diisi.");
    }
    const msg =
      body.message?.trim() ||
      `[TIJARAH BC3] Uji coba koneksi WhatsApp Admin (${new Date().toLocaleString("id-ID")}).`;
    const data =
      body.channel === "MARKETING"
        ? await whatsappService.sendMarketing(body.phone.trim(), msg, { skipDelay: true })
        : await whatsappService.sendTransactional(body.phone.trim(), msg, { skipDelay: true });
    return responseUtil.success({
      reply,
      data,
      message: data.ok
        ? `Pesan test diproses via ${data.provider} ke ${data.targetPhone}`
        : `Gagal kirim test WA: ${data.skippedReason || "Error"}`,
    });
  },

  async getAuditLogs(req: FastifyRequest, reply: FastifyReply) {
    const q = (req.query || {}) as { limit?: string; module?: string; search?: string };
    const data = await adminService.listAuditLogs({
      limit: q.limit ? Number(q.limit) : 100,
      module: q.module,
      search: q.search,
    });
    return responseUtil.success({ reply, data, message: "Audit trail sistem berhasil dimuat" });
  },

  async resolveErrorLog(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as { id: string };
    const body = (req.body || {}) as { resolved?: boolean };
    const data = await adminService.resolveErrorLog(id, body.resolved !== false);
    return responseUtil.success({ reply, data, message: "Status error log berhasil diperbarui" });
  },

  async clearErrorLogs(req: FastifyRequest, reply: FastifyReply) {
    const q = (req.query || {}) as { all?: string };
    const data = await adminService.clearErrorLogs(q.all !== "true");
    return responseUtil.success({ reply, data, message: "Log error berhasil dibersihkan" });
  },

  async getWaLogs(req: FastifyRequest, reply: FastifyReply) {
    const q = (req.query || {}) as { limit?: string; status?: string };
    const data = await adminService.listWaLogs({
      limit: q.limit ? Number(q.limit) : 50,
      status: q.status,
    });
    return responseUtil.success({ reply, data, message: "Log WhatsApp berhasil dimuat" });
  },

  async clearWaLogs(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.clearWaLogs();
    return responseUtil.success({ reply, data, message: "Log WhatsApp berhasil dibersihkan" });
  },

  async runRestockReminders(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as { limit?: number };
    const data = await runRestockReminders({ limit: body.limit });
    return responseUtil.success({
      reply,
      data,
      message: "Worker pengingat restock selesai dijalankan.",
    });
  },

  async sendSeasonalBroadcast(req: FastifyRequest, reply: FastifyReply) {
    const body = (req.body || {}) as { title?: string; message?: string; limit?: number };
    if (!body.title?.trim() || !body.message?.trim()) {
      return responseUtil.badRequest(reply, "Judul dan isi pesan promo wajib diisi.");
    }
    const data = await sendSeasonalBroadcast({
      title: body.title.trim(),
      message: body.message.trim(),
      limit: body.limit,
    });
    return responseUtil.success({
      reply,
      data,
      message: "Broadcast promo musiman selesai diproses.",
    });
  },

  async getSubscriptions(_req: FastifyRequest, reply: FastifyReply) {
    const data = await adminService.listSubscriptions();
    return responseUtil.success({
      reply,
      data,
      message: "Daftar layanan & langganan berbayar berhasil dimuat.",
    });
  },

  async upsertSubscription(req: FastifyRequest<{ Params: { id?: string } }>, reply: FastifyReply) {
    const body = (req.body || {}) as Record<string, any>;
    const data = await adminService.upsertSubscription({
      ...body,
      name: String(body.name || ""),
      id: req.params?.id || body.id,
    });
    return responseUtil.success({
      reply,
      data,
      message: `Layanan ${data.name} berhasil disimpan.`,
    });
  },

  async deleteSubscription(req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    await adminService.deleteSubscription(req.params.id);
    return responseUtil.success({
      reply,
      data: null,
      message: "Data layanan/langganan berhasil dihapus.",
    });
  },
};
