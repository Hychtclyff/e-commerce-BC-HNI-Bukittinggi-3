import { FastifyInstance } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import { paymentController } from "./payment.controller";
import {
    syncPaymentStatusSchema,
    confirmTransferSchema,
    codConfirmSchema,
    getReceiptSchema,
} from "./payment.schema";
import { requireAuth, requireStoreStaff } from "@/utils/authGuard";

export async function paymentRoutes(route: FastifyInstance) {
    const server = route.withTypeProvider<ZodTypeProvider>();

    // Webhook Xendit (diverifikasi via x-callback-token di controller)
    server.post("/webhook", paymentController.handleXenditWebhook);

    // Authenticated customer/staff routes
    server.register(async (authed) => {
        authed.addHook("preHandler", requireAuth);
        authed.get("/sync-status/:orderId", syncPaymentStatusSchema, paymentController.syncPaymentStatus);
        authed.get("/stream/:orderKey", paymentController.streamOrderUpdates);
    });

    // Admin & Courier protected routes
    server.register(async (staff) => {
        staff.addHook("preHandler", requireStoreStaff);
        staff.post("/admin/confirm-transfer", confirmTransferSchema, paymentController.confirmManualTransfer);
        staff.post("/orders/:orderId/cod-confirm", codConfirmSchema, paymentController.confirmCod);
        // Real-time SSE stream for ERP (all orders)
        staff.get("/stream", paymentController.streamOrderUpdates);
    });

    // View Receipt HTML
    server.get("/receipt/:orderId", getReceiptSchema, paymentController.getReceiptHtml);
}
