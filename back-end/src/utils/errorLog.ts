import crypto from "crypto";
import { all, and, or } from "@prisma/orm-postgres/orm-client";
import { db } from "@/prisma/db";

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
  search?: string;
  limit?: number;
}) {
  const limit = Math.min(Math.max(Number(opts?.limit ?? 100) || 100, 1), 300);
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

  if (statusFilter !== undefined || search) {
    return await base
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
      .all();
  }

  return await base
    .orderBy((m) => m.createdAt.desc())
    .limit(limit)
    .all();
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
