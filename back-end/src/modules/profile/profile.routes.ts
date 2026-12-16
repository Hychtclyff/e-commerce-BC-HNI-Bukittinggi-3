import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
    getProfileSchema,
    updateProfileSchema,
    updateHniProfileSchema,
    searchHNIProfileSchema,
    searchHniByIdSchema,
} from './profile.schema';
import { profileController } from './profile.controller';
import { requireAuth } from '@/utils/authGuard';

export async function profileRoutes(route: FastifyInstance) {
    const server = route.withTypeProvider<ZodTypeProvider>();

    // 1. Static search & wishlist routes first to prevent conflict with /:id
    server.register(async (authed) => {
        authed.addHook('preHandler', requireAuth);
        authed.get('/wishlist', profileController.getWishlist);
        authed.post('/wishlist/toggle', profileController.toggleWishlist);
        authed.get('/marketing-preferences', profileController.getMarketingPreferences);
        authed.put('/marketing-preferences', profileController.updateMarketingPreferences);
    });
    server.post(
        '/search-hni-by-id',
        searchHniByIdSchema,
        profileController.searchHniById
    );

    server.get(
        '/search-hni',
        searchHNIProfileSchema,
        profileController.searchHNIProfile
    );

    server.get(
        '/searchHniProfile',
        searchHNIProfileSchema,
        profileController.searchHNIProfile
    );

    // 2. Parameterized user profile routes (wajib autentikasi + ownership check di controller)
    server.register(async (authed) => {
        authed.addHook('preHandler', requireAuth);

        authed.get(
            '/:id',
            getProfileSchema,
            profileController.getProfile
        );

        authed.put(
            '/:id',
            updateProfileSchema,
            profileController.updateProfile
        );

        authed.post(
            '/:id/hni',
            updateHniProfileSchema,
            profileController.saveHniProfile
        );

        authed.put(
            '/:id/hni',
            updateHniProfileSchema,
            profileController.saveHniProfile
        );
    });
}
