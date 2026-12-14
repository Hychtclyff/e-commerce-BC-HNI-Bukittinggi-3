import crypto from "crypto";
import { all, and, or } from "@prisma/orm-postgres/orm-client";
import { db, pool } from "@/prisma/db";

export type ErrorCategory = "SERVER" | "DATABASE" | "FRONTEND" | "EXTERNAL" | "CRON";

export function classifyErrorCategory(
  source?: string | null,
  message?: string | null,
  stack?: string | null
): ErrorCategory {
  const s = String(source || "").toUpperCase();
  const m = String(message || "").toLowerCase();
  const st = String(stack || "").toLowerCase();

  if (s.includes("FRONTEND") || s.includes("CLIENT") || s.includes("BROWSER") || s.includes("NEXT")) {
    return "FRONTEND";
  }
  if (
    s.includes("DB") ||
    s.includes("SQL") ||
    s.includes("PRISMA") ||
    s.includes("MIGRATION") ||
    m.includes("econnrefused") ||
    m.includes("does not exist") ||
    m.includes("violates") ||
    m.includes("postgres") ||
    st.includes("pg-pool")
  ) {
    return "DATABASE";
  }
  if (
    s.includes("XENDIT") ||
    s.includes("BITESHIP") ||
    s.includes("HSIS") ||
    s.includes("WHATSAPP") ||
    s.includes("SMTP") ||
    s.includes("EMAIL")
  ) {
    return "EXTERNAL";
  }
  if (s.includes("CRON") || s.includes("OUTBOX") || s.includes("EXPIRE")) {
    return "CRON";
  }
  return "SERVER";
}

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

export async function ensureErrorLogTable(): Promise<void> {}

/**
 * Records backend/system runtime errors into store.error_logs for Admin Panel inspection.
 * Never throws so request handling or crash reporting is never interrupted.
 */
export async function logSystemError(input: ErrorLogInput): Promise<void> {
  try {
    const id = `ERR-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    await db.orm.store.ErrorLog.create({
      id,
      level: input.level || "ERROR",
      source: input.source || "API",
      method: input.method || null,
      path: input.path || null,
      statusCode: input.statusCode ?? null,
      message: String(input.message || "Unknown error").slice(0, 2000),
      stack: input.stack ? String(input.stack).slice(0, 8000) : null,
      userId: input.userId || null,
      userEmail: input.userEmail || null,
      metadata: input.metadata ?? null,
    });
  } catch (err: any) {
    console.warn("[errorLog] Failed to write error log:", err?.message);
  }
}

export async function listSystemErrors(opts?: {
  status?: "all" | "open" | "resolved";
  category?: "ALL" | ErrorCategory;
  search?: string;
  limit?: number;
}) {
  const limit = Math.min(Math.max(Number(opts?.limit ?? 150) || 150, 1), 300);
  const search = opts?.search?.trim();
  const statusFilter =
    opts?.status === "open" ? false : opts?.status === "resolved" ? true : undefined;

  const base = db.orm.store.ErrorLog.select(
    "id",
    "level",
    "source",
    "method",
    "path",
    "statusCode",
    "message",
    "stack",
    "userId",
    "userEmail",
    "metadata",
    "resolved",
    "resolvedAt",
    "createdAt"
  );

  const rows = statusFilter !== undefined || search
    ? await base
        .where((m) => {
          const statusExpr = statusFilter !== undefined ? m.resolved.eq(statusFilter) : null;
          const searchExpr = search
            ? or(
                m.message.ilike(`%${search}%`),
                m.path.ilike(`%${search}%`),
                m.source.ilike(`%${search}%`)
              )
            : null;
          if (statusExpr && searchExpr) return and(statusExpr, searchExpr);
          return (statusExpr ?? searchExpr)!;
        })
        .orderBy((m) => m.createdAt.desc())
        .limit(limit)
        .all()
    : await base.orderBy((m) => m.createdAt.desc()).limit(limit).all();

  const enriched = rows.map((r) => ({
    ...r,
    category: classifyErrorCategory(r.source, r.message, r.stack),
  }));

  const categoryFilter = opts?.category && opts.category !== "ALL" ? opts.category : null;
  if (categoryFilter) {
    return enriched.filter((r) => r.category === categoryFilter);
  }
  return enriched;
}

export async function bulkDeleteSystemErrors(ids: string[]) {
  const cleanIds = Array.from(new Set(ids.map((id) => String(id || "").trim()).filter(Boolean)));
  if (cleanIds.length === 0) return { deletedCount: 0 };
  const res = await pool.query(
    `DELETE FROM store.error_logs WHERE id = ANY($1::text[])`,
    [cleanIds]
  );
  return { deletedCount: Number(res.rowCount || 0) };
}

export async function setSystemErrorResolved(id: string, resolved: boolean) {
  return await db.orm.store.ErrorLog
    .where({ id })
    .select("id", "resolved", "resolvedAt")
    .update({
      resolved,
      resolvedAt: resolved ? new Date().toISOString() : null,
    });
}

export async function clearSystemErrors(onlyResolved = true) {
  const deletedCount = onlyResolved
    ? await db.orm.store.ErrorLog.where({ resolved: true }).deleteAndCount()
    : await db.orm.store.ErrorLog.where(all()).deleteAndCount();
  return { deletedCount };
}
