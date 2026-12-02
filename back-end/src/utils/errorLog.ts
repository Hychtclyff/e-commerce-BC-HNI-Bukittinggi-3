import crypto from "crypto";
import { pool } from "@/prisma/db";

let errorLogTableEnsured = false;

export interface ErrorLogInput {
  level?: "ERROR" | "WARN" | "FATAL";
  source: string;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  message: string;
  stack?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  metadata?: Record<string, any> | null;
}

export async function ensureErrorLogTable(): Promise<void> {
  if (errorLogTableEnsured) return;
  await pool.query(`CREATE SCHEMA IF NOT EXISTS store`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS store.error_logs (
      id VARCHAR(64) PRIMARY KEY,
      level VARCHAR(16) NOT NULL DEFAULT 'ERROR',
      source VARCHAR(80) NOT NULL DEFAULT 'API',
      method VARCHAR(16),
      path TEXT,
      status_code INTEGER,
      message TEXT NOT NULL,
      stack TEXT,
      user_id VARCHAR(120),
      user_email VARCHAR(160),
      metadata JSONB,
      resolved BOOLEAN NOT NULL DEFAULT false,
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_error_logs_created_at
    ON store.error_logs (created_at DESC)
  `).catch(() => {});
  errorLogTableEnsured = true;
}

/**
 * Records backend/system runtime errors into store.error_logs for Admin Panel inspection.
 * Never throws so request handling or crash reporting is never interrupted.
 */
export async function logSystemError(input: ErrorLogInput): Promise<void> {
  try {
    await ensureErrorLogTable();
    const id = `ERR-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    await pool.query(
      `INSERT INTO store.error_logs
         (id, level, source, method, path, status_code, message, stack, user_id, user_email, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        id,
        input.level || "ERROR",
        input.source || "API",
        input.method || null,
        input.path || null,
        input.statusCode ?? null,
        String(input.message || "Unknown error").slice(0, 2000),
        input.stack ? String(input.stack).slice(0, 8000) : null,
        input.userId || null,
        input.userEmail || null,
        input.metadata ? JSON.stringify(input.metadata) : null,
      ]
    );
  } catch (err: any) {
    console.warn("[errorLog] Failed to write error log:", err?.message);
  }
}

export async function listSystemErrors(opts?: {
  status?: "all" | "open" | "resolved";
  search?: string;
  limit?: number;
}) {
  await ensureErrorLogTable();
  const limit = Math.min(Math.max(Number(opts?.limit ?? 100) || 100, 1), 300);
  const conditions: string[] = [];
  const params: any[] = [];

  if (opts?.status === "open") {
    conditions.push(`resolved = false`);
  } else if (opts?.status === "resolved") {
    conditions.push(`resolved = true`);
  }

  if (opts?.search && opts.search.trim()) {
    params.push(`%${opts.search.trim()}%`);
    const idx = params.length;
    conditions.push(`(message ILIKE $${idx} OR path ILIKE $${idx} OR source ILIKE $${idx})`);
  }

  params.push(limit);
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const res = await pool.query(
    `SELECT id, level, source, method, path, status_code AS "statusCode",
            message, stack, user_id AS "userId", user_email AS "userEmail",
            metadata, resolved, resolved_at AS "resolvedAt", created_at AS "createdAt"
     FROM store.error_logs
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${params.length}`,
    params
  );

  return res.rows;
}

export async function setSystemErrorResolved(id: string, resolved: boolean) {
  await ensureErrorLogTable();
  const res = await pool.query(
    `UPDATE store.error_logs
     SET resolved = $2, resolved_at = CASE WHEN $2 THEN NOW() ELSE NULL END
     WHERE id = $1
     RETURNING id, resolved, resolved_at AS "resolvedAt"`,
    [id, resolved]
  );
  return res.rows[0] || null;
}

export async function clearSystemErrors(onlyResolved = true) {
  await ensureErrorLogTable();
  const res = onlyResolved
    ? await pool.query(`DELETE FROM store.error_logs WHERE resolved = true`)
    : await pool.query(`DELETE FROM store.error_logs`);
  return { deletedCount: res.rowCount ?? 0 };
}
