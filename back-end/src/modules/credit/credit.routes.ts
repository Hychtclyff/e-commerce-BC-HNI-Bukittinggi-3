import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
    getCreditAccountSchema,
    getCreditLedgerSchema,
    applyCreditSchema,
    getApplicationsSchema,
    approveApplicationSchema,
    rejectApplicationSchema,
} from './credit.schema';
import { creditController } from './credit.controller';
import { requireAuth, requireStoreStaff } from '@/utils/authGuard';

export async function creditRoutes(route: FastifyInstance) {
    const server = route.withTypeProvider<ZodTypeProvider>();

    // --- CLIENT / USER ENDPOINTS ---
    server.register(async (authed) => {
        authed.addHook('preHandler', requireAuth);

        authed.get(
            '/account',
            getCreditAccountSchema,
            creditController.getCreditAccount
        );

        authed.get(
            '/account/:userId',
            getCreditAccountSchema,
            creditController.getCreditAccount
        );

        authed.post(
            '/apply',
            applyCreditSchema,
            creditController.applyCredit
        );

        authed.get(
            '/ledger',
            getCreditLedgerSchema,
            creditController.getCreditLedger
        );

        authed.get(
            '/ledger/:userId',
            getCreditLedgerSchema,
            creditController.getCreditLedger
        );
    });

    // --- ADMIN BACK-OFFICE ENDPOINTS ---
    server.register(async (staff) => {
        staff.addHook('preHandler', requireStoreStaff);

        staff.get(
            '/admin/applications',
            getApplicationsSchema,
            creditController.getApplications
        );

        staff.patch(
            '/admin/applications/:id/approve',
            approveApplicationSchema,
            creditController.approveApplication
        );

        staff.patch(
            '/admin/applications/:id/reject',
            rejectApplicationSchema,
            creditController.rejectApplication
        );
    });
}
