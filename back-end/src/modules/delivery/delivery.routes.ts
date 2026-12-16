import { FastifyInstance } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import { deliveryController } from "./delivery.controller";
import { deliveryScanGetSchema, deliveryScanPostSchema } from "./delivery.schema";
import { requireStoreStaff } from "@/utils/authGuard";

export async function deliveryRoutes(route: FastifyInstance) {
    const server = route.withTypeProvider<ZodTypeProvider>();
    server.addHook("preHandler", requireStoreStaff);

    server.get("/scan/:token", deliveryScanGetSchema, deliveryController.getScanData);
    server.post("/scan/:token", deliveryScanPostSchema, deliveryController.submitScanEvent);
}
