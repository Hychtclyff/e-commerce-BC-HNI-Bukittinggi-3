import { FastifyInstance } from "fastify";
import { adminController } from "./admin.controller";
import { requireAdminOrOwner } from "@/utils/authGuard";

export async function adminRoutes(route: FastifyInstance) {
  route.get("/public-assets", adminController.getPublicAssets);
  route.get("/public-flags", adminController.getPublicFlags);

  route.register(async (protectedRoute) => {
    protectedRoute.addHook("preHandler", requireAdminOrOwner);

    protectedRoute.get("/health", adminController.getHealth);
    protectedRoute.get("/configs", adminController.getConfigs);
    protectedRoute.put("/configs", adminController.updateConfigs);
    protectedRoute.get("/assets", adminController.getAssets);
    protectedRoute.post("/assets", adminController.upsertAsset);
    protectedRoute.delete("/assets/:id", adminController.deleteAsset);
    protectedRoute.get("/users", adminController.getUsers);
    protectedRoute.patch("/users/:id", adminController.updateUser);
    protectedRoute.get("/migrations/status", adminController.getMigrationStatus);
    protectedRoute.post("/migrations/run", adminController.runMigration);
    protectedRoute.post("/cache/clear", adminController.clearCache);
    protectedRoute.get("/error-logs", adminController.getErrorLogs);
    protectedRoute.post("/error-logs/bulk-delete", adminController.bulkDeleteErrorLogs);
    protectedRoute.post("/error-logs/client", adminController.reportClientError);
    protectedRoute.patch("/error-logs/:id/resolve", adminController.resolveErrorLog);
    protectedRoute.delete("/error-logs", adminController.clearErrorLogs);
    protectedRoute.get("/wa-logs", adminController.getWaLogs);
    protectedRoute.post("/wa-logs/test", adminController.testWaNotification);
    protectedRoute.delete("/wa-logs", adminController.clearWaLogs);
    protectedRoute.get("/audit-logs", adminController.getAuditLogs);
    protectedRoute.post("/marketing/restock-run", adminController.runRestockReminders);
    protectedRoute.post("/marketing/broadcast", adminController.sendSeasonalBroadcast);
    protectedRoute.get("/subscriptions", adminController.getSubscriptions);
    protectedRoute.post("/subscriptions", adminController.upsertSubscription);
    protectedRoute.put("/subscriptions/:id", adminController.upsertSubscription);
    protectedRoute.delete("/subscriptions/:id", adminController.deleteSubscription);
  });
}
