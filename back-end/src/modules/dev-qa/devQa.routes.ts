import { FastifyInstance } from 'fastify';
import { devQaController } from './devQa.controller';
import { requireStoreStaff } from '@/utils/authGuard';
import { env } from '@/config/env';
import { responseUtil } from '@/utils/response';
import { AppError } from '@/utils/AppError';

export async function devQaRoutes(route: FastifyInstance) {
  route.addHook('preHandler', async (req, reply) => {
    if (env.NODE_ENV === 'production') {
      if (!env.ENABLE_DEV_QA) {
        return responseUtil.appError(
          reply,
          new AppError('Dev QA tracker tidak aktif di environment production.', 403),
        );
      }
      // Di production/staging, wajib autentikasi staff/owner toko agar tidak terbuka untuk publik
      return requireStoreStaff(req, reply);
    }
  });

  route.get('/schemas', devQaController.getSchemas);
  route.post('/schemas', devQaController.createSchema);
  route.put('/schemas/:id', devQaController.updateSchema);
  route.delete('/schemas/:id', devQaController.deleteSchema);

  route.get('/bugs', devQaController.getBugs);
  route.post('/bugs', devQaController.createBug);
  route.patch('/bugs/batch', devQaController.batchUpdateBugs);
  route.patch('/bugs/:id', devQaController.updateBug);
  route.delete('/bugs/:id', devQaController.deleteBug);

  route.get('/recordings', devQaController.getRecordings);
  route.post('/recordings', devQaController.createRecording);
  route.delete('/recordings/:id', devQaController.deleteRecording);
}
