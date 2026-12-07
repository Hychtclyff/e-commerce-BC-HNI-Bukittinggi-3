import Fastify, { FastifyInstance } from 'fastify';
import { env } from './config/env';
import dbPlugin from './plugins/db';
import { envToLogger } from './config/pino';
import sensible from '@fastify/sensible';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import { corsOptions } from './config/cors';
import { rateLimitOptions } from './config/rate-limit';
import path from 'path';
import pointOfView from '@fastify/view';
import ejs from 'ejs';


import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import fastifySwagger from '@fastify/swagger';
import { apiRoutes } from './routes';
import { webhookRoutes } from './modules/shipping/biteship.routes';
import { getLanguageFromRequest, t } from './i18n';
import { recordRoute } from './routes/meta.routes';
import { ensureSchemaColumns } from './utils/schemaGuard';
import { logSystemError } from './utils/errorLog';

export function buildApp(options?: { skipDb?: boolean }): FastifyInstance {
  const environment = process.env.NODE_ENV || 'production';
  const app = Fastify({
    logger: envToLogger[environment],
    pluginTimeout: 60000,
  });

  // Hook untuk mencatat semua endpoint yang didaftarkan ke Fastify
  app.addHook('onRoute', (routeOptions) => {
    const methods = Array.isArray(routeOptions.method) ? routeOptions.method : [routeOptions.method];
    for (const m of methods) {
      if (m !== 'HEAD' && m !== 'OPTIONS') {
        recordRoute({
          method: m,
          path: routeOptions.url,
          prefix: routeOptions.prefix,
        });
      }
    }
  });

  // Setup Zod Validation
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // OpenAPI / Swagger schema generator (Contract Single Source of Truth)
  app.register(fastifySwagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Tijarah API',
        version: '1.0.0',
      },
    },
    transform: jsonSchemaTransform,
  });

  // Register Database Plugin (dapat dilewati saat emit OpenAPI offline)
  if (!options?.skipDb) {
    app.register(dbPlugin);
  }
  app.register(sensible);

  // Register Security & Core Plugins
  app.register(helmet);
  app.register(cors, corsOptions);
  app.register(rateLimit, rateLimitOptions);
  app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10 MB max (PDF up to 10MB, images checked in mediaService)
      files: 1,
    },
  });

  // Register View Engine
  app.register(pointOfView, {
    engine: {
      ejs: ejs,
    },
    root: path.join(__dirname, 'views'),
  });

  // Home Route using EJS
  app.get('/', async (request, reply) => {
    return reply.view('index.ejs', {
      title: 'Tijarah API',
      heading: '🚀 Tijarah API Berjalan!',
      message: 'Server backend ini dirender menggunakan template EJS.'
    });
  });

  // Health check route
  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'Tijarah-3 Backend API',
      timestamp: new Date().toISOString(),
      environment: env.NODE_ENV,
    };
  });

  // Custom Global Error Handler untuk i18n Zod Validation Error
  app.setErrorHandler((error: any, request, reply) => {
    const lang = getLanguageFromRequest(request);

    // Fastify Validation Error (Zod)
    if (error.validation || error.name === 'ZodError') {
      const issues = error.issues || error.validation || [];
      const formattedErrors = Array.isArray(issues)
        ? issues.map((issue: any) => {
            const rawMsg = issue.message || issue.params?.issue?.message;
            return {
              field: Array.isArray(issue.path) ? issue.path.join('.') : issue.instancePath || 'unknown',
              message: t(rawMsg, {}, lang),
            };
          })
        : [];

      const firstMsg = formattedErrors[0]?.message || t('common.bad_request', {}, lang);

      return reply.code(400).send({
        status: 'error',
        message: firstMsg,
        errors: formattedErrors,
      });
    }

    const statusCode = Number(error?.statusCode || error?.status || 500);
    if (statusCode >= 500 || error?.isOperational === false) {
      const reqUser = (request as any).user;
      void logSystemError({
        level: statusCode >= 500 ? 'ERROR' : 'WARN',
        source: 'FASTIFY_API',
        method: request.method,
        path: request.url,
        statusCode,
        message: error?.message || 'Internal Server Error',
        stack: error?.stack || null,
        userId: reqUser?.id || reqUser?.userId || null,
        userEmail: reqUser?.email || null,
      });
    }

    return reply.send(error);
  });

  // Register Global API Routes
  app.register(apiRoutes, { prefix: '/api/v1' });
  app.register(webhookRoutes, { prefix: '/api/webhooks' });

  app.addHook('onReady', async () => {
    if (process.env.SKIP_SCHEMA_GUARD_ON_BOOT !== 'true') {
      void ensureSchemaColumns();
    }
  });

  return app;
}

const app = buildApp();
export default app;
