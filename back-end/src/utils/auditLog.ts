import crypto from 'crypto';
import { pool } from '@/prisma/db';
import { adminService } from '@/modules/admin/admin.service';

export interface AuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  module: string;
  entityId?: string | null;
  method?: string | null;
  path?: string | null;
  beforeData?: Record<string, any> | null;
  afterData?: Record<string, any> | null;
  payload?: Record<string, any> | null;
  summary: string;
  metadata?: Record<string, any> | null;
}

const SENSITIVE_KEY_PATTERN = /(password|token|secret|apiKey|privateKey|authorization|cookie|pin)/i;

export function redactSensitiveData(value: any): any {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redactSensitiveData(item));
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY_PATTERN.test(k) ? '[REDACTED]' : redactSensitiveData(v);
    }
    return out;
  }
  return value;
}

/**
 * Records an ERP or security-sensitive action into store.audit_logs
 * with optional HTTP method, path, before/after snapshots, and redacted payload.
 */
export async function logStoreActivity(input: AuditLogInput): Promise<void> {
  try {
    const enabled = await adminService.getConfigValue('AUDIT_LOG_ENABLED', 'true');
    if (enabled.toLowerCase() === 'false') {
      return;
    }

    const id = `AUD-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const safeBefore = input.beforeData ? JSON.stringify(redactSensitiveData(input.beforeData)) : null;
    const safeAfter = input.afterData ? JSON.stringify(redactSensitiveData(input.afterData)) : null;
    const safePayload = input.payload ? JSON.stringify(redactSensitiveData(input.payload)) : null;
    const safeMeta = input.metadata ? JSON.stringify(redactSensitiveData(input.metadata)) : null;

    await pool.query(
      `INSERT INTO store.audit_logs
         (id, actor_id, actor_email, actor_role, action, module, entity_id, method, path, before_data, after_data, payload, summary, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13, $14::jsonb)`,
      [
        id,
        input.actorId || null,
        input.actorEmail || null,
        input.actorRole || null,
        input.action,
        input.module,
        input.entityId || null,
        input.method ? String(input.method).toUpperCase().slice(0, 10) : null,
        input.path || null,
        safeBefore,
        safeAfter,
        safePayload,
        input.summary,
        safeMeta,
      ]
    );
  } catch (err: any) {
    console.warn('[auditLog] Failed to write audit log:', err?.message);
  }
}
