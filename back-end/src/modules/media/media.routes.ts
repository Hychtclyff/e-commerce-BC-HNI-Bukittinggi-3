import { FastifyInstance } from 'fastify';
import { mediaController } from './media.controller';
import { requireAuth } from '@/utils/authGuard';

export async function mediaRoutes(route: FastifyInstance) {
  route.addHook('preHandler', requireAuth);
  route.post('/upload', mediaController.upload);
  route.get('/', mediaController.list);
  route.get('/:id/url', mediaController.getUrl);
  route.delete('/:id', mediaController.remove);
}
