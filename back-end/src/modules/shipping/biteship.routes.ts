import { FastifyInstance } from "fastify";
import { biteshipController } from "./biteship.controller";
import { requireStoreStaff } from "@/utils/authGuard";

export async function shippingRoutes(route: FastifyInstance) {
  // GET /api/v1/shipping/couriers
  route.get("/couriers", biteshipController.getCouriers);

  // POST /api/v1/shipping/rates
  route.post("/rates", biteshipController.getRates);

  // GET /api/v1/shipping/orders/:id/tracking
  route.get("/orders/:id/tracking", biteshipController.getOrderTracking);

  route.register(async (staffRoute) => {
    staffRoute.addHook("preHandler", requireStoreStaff);
    staffRoute.get("/orders", biteshipController.listOrders);
    staffRoute.post("/orders/:id/mock-status", biteshipController.simulateStatus);
  });
}

export async function webhookRoutes(route: FastifyInstance) {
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
