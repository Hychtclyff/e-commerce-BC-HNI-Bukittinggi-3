import { FastifyRequest, FastifyReply } from "fastify";
import { biteshipService } from "./biteship.service";
import { adminService } from "../admin/admin.service";
import { responseUtil } from "@/utils/response";
import { AppError } from "@/utils/AppError";
import { assertOrderOwnerOrStaff } from "@/utils/authGuard";

export const biteshipController = {
  async getCouriers(_req: FastifyRequest, reply: FastifyReply) {
    try {
      const data = await biteshipService.getCouriers();
      return responseUtil.success({
        reply,
        message: "Daftar kurir Biteship berhasil diambil.",
        data,
      });
    } catch (error: any) {
      if (error instanceof AppError) return responseUtil.appError(reply, error);
      throw error;
    }
  },

  async getRates(req: FastifyRequest, reply: FastifyReply) {
    try {
      const data = await biteshipService.getRates((req.body as any) || {});
      return responseUtil.success({
        reply,
        message: "Tarif ongkir Biteship berhasil dihitung.",
        data,
      });
    } catch (error: any) {
      if (error instanceof AppError) return responseUtil.appError(reply, error);
      throw error;
    }
  },

  async shipOrder(
    req: FastifyRequest<{ Params: { id: string }; Body: any }>,
    reply: FastifyReply
  ) {
    try {
      const user = (req as any).user;
      const data = await biteshipService.createShipmentOrder(
        req.params.id,
        req.body || {},
        { userId: user?.id, fullName: user?.fullName || user?.email }
      );
      return responseUtil.success({
        reply,
        message: "Pengiriman & resi berhasil diproses.",
        data,
      });
    } catch (error: any) {
      if (error instanceof AppError) return responseUtil.appError(reply, error);
      throw error;
    }
  },

  async webhook(req: FastifyRequest, reply: FastifyReply) {
    try {
      const body = (req.body || {}) as Record<string, any>;
      const headerSig =
        (req.headers["x-biteship-signature"] as string) ||
        (req.headers["x-callback-token"] as string) ||
        "";

      // Ping registrasi webhook dari Biteship mengirim body kosong ({}) tanpa header signature
      if (Object.keys(body).length === 0 && !headerSig) {
        return reply.code(200).send({ status: "ok", message: "Biteship webhook ready" });
      }

      const secret = await adminService.getConfigValue("BITESHIP_WEBHOOK_SECRET", "");
      if (secret) {
        if (!headerSig || headerSig !== secret) {
          return responseUtil.unauthorized(reply, "Unauthorized: Invalid Biteship webhook signature");
        }
      }
      const data = await biteshipService.handleWebhook(body);
      return reply.code(200).send(data);
    } catch (error: any) {
      if (error instanceof AppError) return responseUtil.appError(reply, error);
      throw error;
    }
  },

  async getOrderTracking(
    req: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    try {
      await assertOrderOwnerOrStaff(req, req.params.id);
      const data = await biteshipService.getOrderTracking(req.params.id);
      return responseUtil.success({
        reply,
        message: "Riwayat pelacakan pengiriman berhasil diambil.",
        data,
      });
    } catch (error: any) {
      if (error instanceof AppError) return responseUtil.appError(reply, error);
      throw error;
    }
  },

  async listOrders(_req: FastifyRequest, reply: FastifyReply) {
    try {
      const data = await biteshipService.listBiteshipOrders();
      return responseUtil.success({
        reply,
        message: "Daftar order Biteship berhasil diambil.",
        data,
      });
    } catch (error: any) {
      if (error instanceof AppError) return responseUtil.appError(reply, error);
      throw error;
    }
  },

  async simulateStatus(
    req: FastifyRequest<{ Params: { id: string }; Body: { status?: string } }>,
    reply: FastifyReply
  ) {
    try {
      const data = await biteshipService.simulateStatusUpdate(
        req.params.id,
        req.body?.status
      );
      return responseUtil.success({
        reply,
        message: `Simulasi status Biteship (${data.biteshipStatus}) berhasil dijalankan.`,
        data,
      });
    } catch (error: any) {
      if (error instanceof AppError) return responseUtil.appError(reply, error);
      throw error;
    }
  },
};
