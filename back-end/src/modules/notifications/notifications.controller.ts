import { FastifyRequest, FastifyReply } from "fastify";
import { notificationsService } from "./notifications.service";
import { responseUtil } from "@/utils/response";
import { AppError } from "@/utils/AppError";
import { getLanguageFromRequest, t } from "@/i18n";
import { GetNotificationsQuery } from "./notifications.schema";
import { assertSelfOrStaff } from "@/utils/authGuard";

async function getEffectiveUserId(req: FastifyRequest, queryUserId?: string): Promise<string> {
    return assertSelfOrStaff(req, queryUserId);
}

export const notificationsController = {
    async getNotifications(
        req: FastifyRequest<{ Querystring: GetNotificationsQuery }>,
        reply: FastifyReply
    ) {
        const lang = getLanguageFromRequest(req);
        const userId = await getEffectiveUserId(req, req.query.userId);

        try {
            const result = await notificationsService.getNotifications(userId, req.query, lang);

            return responseUtil.success({
                reply,
                message: t("notifications.get_notifications_success", {}, lang),
                data: result.data,
                meta: result.meta,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(reply, error);
            }
            throw error;
        }
    },

    async getUnreadCount(
        req: FastifyRequest<{ Querystring: { userId?: string } }>,
        reply: FastifyReply
    ) {
        const lang = getLanguageFromRequest(req);
        const userId = await getEffectiveUserId(req, req.query.userId);

        try {
            const data = await notificationsService.getUnreadCount(userId, lang);

            return responseUtil.success({
                reply,
                message: t("notifications.get_unread_count_success", {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(reply, error);
            }
            throw error;
        }
    },

    async markAsRead(
        req: FastifyRequest<{ Params: { id: string }; Querystring: { userId?: string } }>,
        reply: FastifyReply
    ) {
        const lang = getLanguageFromRequest(req);
        const userId = await getEffectiveUserId(req, req.query?.userId);

        try {
            const data = await notificationsService.markAsRead(req.params.id, userId, lang);

            return responseUtil.success({
                reply,
                message: t("notifications.mark_read_success", {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(reply, error);
            }
            throw error;
        }
    },

    async markAllAsRead(
        req: FastifyRequest<{ Querystring: { userId?: string } }>,
        reply: FastifyReply
    ) {
        const lang = getLanguageFromRequest(req);
        const userId = await getEffectiveUserId(req, req.query?.userId);

        try {
            const data = await notificationsService.markAllAsRead(userId, lang);

            return responseUtil.success({
                reply,
                message: t("notifications.mark_all_read_success", {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(reply, error);
            }
            throw error;
        }
    },

    async deleteNotification(
        req: FastifyRequest<{ Params: { id: string }; Querystring: { userId?: string } }>,
        reply: FastifyReply
    ) {
        const lang = getLanguageFromRequest(req);
        const userId = await getEffectiveUserId(req, req.query?.userId);

        try {
            const data = await notificationsService.deleteNotification(req.params.id, userId, lang);

            return responseUtil.success({
                reply,
                message: t("notifications.delete_success", {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(reply, error);
            }
            throw error;
        }
    },

    async bulkMarkAsRead(
        req: FastifyRequest<{ Body: { ids: string[] }; Querystring: { userId?: string } }>,
        reply: FastifyReply
    ) {
        const lang = getLanguageFromRequest(req);
        const userId = await getEffectiveUserId(req, req.query?.userId);

        try {
            const data = await notificationsService.bulkMarkAsRead(req.body.ids, userId, lang);

            return responseUtil.success({
                reply,
                message: t("notifications.mark_read_success", {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(reply, error);
            }
            throw error;
        }
    },

    async bulkDelete(
        req: FastifyRequest<{ Body: { ids: string[] }; Querystring: { userId?: string } }>,
        reply: FastifyReply
    ) {
        const lang = getLanguageFromRequest(req);
        const userId = await getEffectiveUserId(req, req.query?.userId);

        try {
            const data = await notificationsService.bulkDelete(req.body.ids, userId, lang);

            return responseUtil.success({
                reply,
                message: t("notifications.delete_success", {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(reply, error);
            }
            throw error;
        }
    },
};
