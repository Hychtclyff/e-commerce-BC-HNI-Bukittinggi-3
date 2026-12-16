import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getVouchersSchema, validateVoucherSchema, claimVoucherSchema } from './voucher.schema';
import { voucherController } from './voucher.controller';
import { requireAuth } from '@/utils/authGuard';

export async function voucherRoutes(route: FastifyInstance) {
    const server = route.withTypeProvider<ZodTypeProvider>();

    server.get(
        '/',
        getVouchersSchema,
        voucherController.getVouchers
    );

    server.register(async (authed) => {
        authed.addHook('preHandler', requireAuth);
        authed.get(
            '/:userId',
            getVouchersSchema,
            voucherController.getVouchers
        );

        authed.post(
            '/claim',
            claimVoucherSchema,
            voucherController.claimVoucher
        );
    });

    server.post(
        '/validate',
        validateVoucherSchema,
        voucherController.validateVoucher
    );
}
