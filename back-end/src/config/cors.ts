import { FastifyCorsOptions } from '@fastify/cors';
import { env } from './env';

function normalizeOrigin(url?: string): string {
    return (url || '').trim().replace(/\/+$/, '');
}

function buildDynamicVercelPreviewRegex(frontendUrl?: string): RegExp | null {
    try {
        const parsed = new URL(normalizeOrigin(frontendUrl));
        if (parsed.hostname.endsWith('.vercel.app')) {
            const projectSlug = parsed.hostname.replace(/\.vercel\.app$/i, '');
            if (projectSlug) {
                const escaped = projectSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                return new RegExp(`^https:\\/\\/${escaped}(-[a-z0-9-]+)?\\.vercel\\.app$`, 'i');
            }
        }
    } catch {
        // Ignore invalid URL
    }
    return null;
}

const allowedOriginsFromEnv = new Set(
    [
        normalizeOrigin(env.FRONTEND_URL),
        normalizeOrigin(env.BACKEND_URL),
        ...(env.CORS_ORIGINS || '').split(',').map((o) => normalizeOrigin(o)),
    ].filter(Boolean)
);

const vercelPreviewPattern = buildDynamicVercelPreviewRegex(env.FRONTEND_URL);

export const corsOptions: FastifyCorsOptions = {
    origin: (origin, cb) => {
        // Allow server-to-server, curl, healthchecks, and non-production local development
        if (!origin || env.NODE_ENV !== 'production') {
            return cb(null, true);
        }

        const normalized = normalizeOrigin(origin);
        if (
            allowedOriginsFromEnv.has(normalized) ||
            (vercelPreviewPattern && vercelPreviewPattern.test(normalized))
        ) {
            return cb(null, true);
        }

        return cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Accept',
        'Accept-Language',
        'Language',
        'x-user-id',
        'X-User-Id',
        'x-requested-with',
        'X-Requested-With',
    ],
};
