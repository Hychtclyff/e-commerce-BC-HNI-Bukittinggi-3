import { FastifyInstance } from "fastify";
import { biteshipController } from "./biteship.controller";
import { requireAuth, requireStoreStaff } from "@/utils/authGuard";

export async function shippingRoutes(route: FastifyInstance) {
  // GET /api/v1/shipping/couriers
  route.get("/couriers", biteshipController.getCouriers);

  // POST /api/v1/shipping/rates
  route.post("/rates", biteshipController.getRates);

  // GET /api/v1/shipping/orders/:id/tracking (wajib autentikasi + cek pemilik/staf)
  route.register(async (authedRoute) => {
    authedRoute.addHook("preHandler", requireAuth);
    authedRoute.get("/orders/:id/tracking", biteshipController.getOrderTracking);
  });

  route.register(async (staffRoute) => {
    staffRoute.addHook("preHandler", requireStoreStaff);
    staffRoute.get("/orders", biteshipController.listOrders);
    staffRoute.post("/orders/:id/mock-status", biteshipController.simulateStatus);
  });
}

export async function webhookRoutes(route: FastifyInstance) {
  // Izinkan POST dengan Content-Type: application/json dan body kosong (ping registrasi Biteship)
  route.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (_req, body, done) => {
      const raw = typeof body === "string" ? body.trim() : "";
      if (!raw) {
        done(null, {});
        return;
      }
      try {
        done(null, JSON.parse(raw));
      } catch (err: any) {
        done(err, undefined);
      }
    }
  );

  // POST /api/v1/webhooks/biteship (Open endpoint for Biteship status updates)
  route.post("/biteship", biteshipController.webhook);
}

export async function orderShipRoutes(route: FastifyInstance) {
  route.register(async (staffRoute) => {
    staffRoute.addHook("preHandler", requireStoreStaff);
    // POST /api/v1/orders/:id/ship
    staffRoute.post("/:id/ship", biteshipController.shipOrder);
  });
}
