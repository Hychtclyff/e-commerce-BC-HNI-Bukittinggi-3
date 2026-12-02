import { FastifyRequest, FastifyReply } from "fastify";
import { adminService } from "./admin.service";
import { responseUtil } from "@/utils/response";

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
    const data = await adminService.upsertConfigs(items);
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
    return responseUtil.success({ reply, data, message: "Akses & jabatan pengguna berhasil diperbarui" });
  },
};
