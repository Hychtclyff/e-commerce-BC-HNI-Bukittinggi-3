import { FastifyRequest, FastifyReply } from 'fastify';
import { voucherService } from './voucher.service';
import { responseUtil } from '@/utils/response';
import { AppError } from '@/utils/AppError';
import { getLanguageFromRequest, t } from '@/i18n';
import { GetVouchersParams, ValidateVoucherBody, ClaimVoucherBody } from './voucher.schema';
import { assertSelfOrStaff } from '@/utils/authGuard';

export const voucherController = {
    getVouchers: async (req: FastifyRequest<{ Params: GetVouchersParams }>, res: FastifyReply) => {
        const lang = getLanguageFromRequest(req);

        try {
            const requestedUserId = req.params.userId || (req.query as any)?.userId;
            const userId = (req as any).user?.id
                ? assertSelfOrStaff(req, requestedUserId)
                : undefined;
            const data = await voucherService.getUserVouchers(userId, lang);

            return responseUtil.success({
                reply: res,
                message: t('vouchers.get_vouchers_success', {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(res, error);
            }
            throw error;
        }
    },

    validateVoucher: async (req: FastifyRequest<{ Body: ValidateVoucherBody }>, res: FastifyReply) => {
        const lang = getLanguageFromRequest(req);
        try {
            const resolvedUserId = req.body.userId || (req as any).user?.id;
            const result = await voucherService.validateVoucher(
                req.body.code,
                req.body.subtotal,
                req.body.shippingCost || 0,
                lang,
                resolvedUserId,
                {
                    paymentMethod: req.body.paymentMethod,
                    shippingType: req.body.shippingType,
                    channel: req.body.channel || "ONLINE",
                    items: req.body.items,
                }
            );

            return responseUtil.success({
                reply: res,
                message: t('vouchers.get_vouchers_success', {}, lang),
                data: {
                    valid: true,
                    code: result.voucher.code,
                    title: result.voucher.title,
                    discountType: result.voucher.discountType,
                    discountAmount: result.discountAmount,
                    finalSubtotal: Math.max(0, req.body.subtotal - result.discountAmount),
                    minPurchase: result.voucher.minPurchase,
                    voucher: result.voucher,
                },
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(res, error);
            }
            throw error;
        }
    },

    claimVoucher: async (req: FastifyRequest<{ Body: ClaimVoucherBody }>, res: FastifyReply) => {
        const lang = getLanguageFromRequest(req);
        try {
            const resolvedUserId = assertSelfOrStaff(req, req.body.userId);
            const data = await voucherService.claimVoucher(req.body.code, resolvedUserId, lang);

            return responseUtil.success({
                reply: res,
                message: t('vouchers.get_vouchers_success', {}, lang),
                data,
            });
        } catch (error: any) {
            if (error instanceof AppError) {
                return responseUtil.appError(res, error);
            }
            throw error;
        }
    }
};
