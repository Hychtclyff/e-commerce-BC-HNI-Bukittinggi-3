import { FastifyInstance } from 'fastify';
import { newsController } from './news.controller';
import { requireStoreStaff } from '@/utils/authGuard';

export const newsRoutes = async (fastify: FastifyInstance) => {
  fastify.get('/', newsController.list);
  fastify.get('/:id', newsController.getById);

  fastify.register(async (staff) => {
    staff.addHook('preHandler', requireStoreStaff);
    staff.post('/', newsController.create);
    staff.put('/:id', newsController.update);
    staff.delete('/:id', newsController.remove);
  });
};