import crypto from 'crypto';
import { pool } from '@/prisma/db';
import type { SupportedLanguage } from '@/i18n';

export interface SqlQueryExecutor {
  query<T = any>(
    sql: string,
    params?: readonly unknown[]
  ): Promise<{ rows: T[]; rowCount?: number | null }>;
}

export type OutboxEventType =
  | 'ORDER_RECEIPT_EMAIL'
  | 'WHATSAPP_OWNER_ORDER_PAID'
  | 'HSIS_SYNC_ORDER';

export interface EnqueueOutboxInput {
  eventType: OutboxEventType | string;
  payload: Record<string, unknown>;
  dedupeKey?: string;
  maxAttempts?: number;
}

export interface ProcessOutboxResult {
  picked: number;
  succeeded: number;
  failed: number;
}

/**
 * Menambahkan event ke tabel transactional outbox (`store.outbox_events`).
 * Dapat menerima `client` agar penulisan event atomik dengan transaksi DB utama.
 */
export async function enqueueOutboxEvent(
  input: EnqueueOutboxInput,
  client?: SqlQueryExecutor
): Promise<string | null> {
  const executor: SqlQueryExecutor = client || pool;
  const id = crypto.randomUUID();
  const maxAttempts = input.maxAttempts ?? 5;

  const query = input.dedupeKey
    ? `INSERT INTO store.outbox_events (id, event_type, dedupe_key, payload, max_attempts)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING id`
    : `INSERT INTO store.outbox_events (id, event_type, payload, max_attempts)
       VALUES ($1, $2, $3::jsonb, $4)
       RETURNING id`;

  const params = input.dedupeKey
    ? [id, input.eventType, input.dedupeKey, JSON.stringify(input.payload), maxAttempts]
    : [id, input.eventType, JSON.stringify(input.payload), maxAttempts];

  const res = await executor.query<{ id: string }>(query, params);
  return res.rows[0]?.id ?? null;
}

async function handleOutboxEvent(
  eventType: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (eventType === 'ORDER_RECEIPT_EMAIL') {
    const orderId = String(payload.orderId || '');
    const lang = (payload.lang as SupportedLanguage) || 'id';
    if (!orderId) return;
    const { paymentService } = await import('@/modules/payments/payment.service');
    await paymentService.generateReceipt(orderId, lang);
    return;
  }

  if (eventType === 'WHATSAPP_OWNER_ORDER_PAID') {
    const { whatsappService } = await import('./whatsapp.service');
    await whatsappService.notifyOwnerOrderPaid({
      orderNumber: String(payload.orderNumber || ''),
      customerName: String(payload.customerName || 'Pelanggan Tijarah'),
      courier: String(payload.courier || 'DELIVERY'),
      totalAmount: Number(payload.totalAmount || 0),
    });
    return;
  }

  if (eventType === 'HSIS_SYNC_ORDER') {
    const orderId = String(payload.orderId || '');
    if (!orderId) return;
    const { hsisSyncService } = await import('@/modules/store/hsisSync.service');
    await hsisSyncService.syncOrderLines(orderId);
    return;
  }

  throw new Error(`Unsupported outbox event_type: ${eventType}`);
}

export async function enqueueHsisOrderSync(
  orderId: string,
  executor: SqlQueryExecutor = pool
): Promise<string | null> {
  return enqueueOutboxEvent(
    {
      eventType: 'HSIS_SYNC_ORDER',
      dedupeKey: `hsis_sync:${orderId}`,
      payload: { orderId },
      maxAttempts: 5,
    },
    executor
  );
}

/**
 * Memproses batch event outbox berstatus PENDING secara aman (FOR UPDATE SKIP LOCKED).
 * Kegagalan sementara dijadwalkan ulang dengan exponential backoff.
 */
export async function processPendingOutboxEvents(limit = 20): Promise<ProcessOutboxResult> {
  const client = await pool.connect();
  let pickedRows: Array<{
    id: string;
    event_type: string;
    payload: Record<string, unknown>;
    attempts: number;
    max_attempts: number;
  }> = [];

  try {
    await client.query('BEGIN');
    const selectRes = await client.query<{
      id: string;
      event_type: string;
      payload: Record<string, unknown>;
      attempts: number;
      max_attempts: number;
    }>(
      `SELECT id, event_type, payload, attempts, max_attempts
       FROM store.outbox_events
       WHERE status = 'PENDING' AND next_run_at <= NOW()
       ORDER BY created_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit]
    );
    pickedRows = selectRes.rows;

    if (pickedRows.length > 0) {
      const ids = pickedRows.map((r) => r.id);
      await client.query(
        `UPDATE store.outbox_events
         SET status = 'PROCESSING', updated_at = NOW()
         WHERE id = ANY($1::text[])`,
        [ids]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  let succeeded = 0;
  let failed = 0;

  for (const row of pickedRows) {
    try {
      await handleOutboxEvent(row.event_type, row.payload || {});
      await pool.query(
        `UPDATE store.outbox_events
         SET status = 'DONE', processed_at = NOW(), updated_at = NOW(), last_error = NULL
         WHERE id = $1`,
        [row.id]
      );
      succeeded += 1;
    } catch (err: any) {
      const nextAttempts = Number(row.attempts || 0) + 1;
      const isExhausted = nextAttempts >= Number(row.max_attempts || 5);
      const delaySeconds = Math.min(3600, Math.pow(2, nextAttempts) * 15);
      const message = String(err?.message || err || 'Unknown outbox error').slice(0, 1000);

      await pool.query(
        `UPDATE store.outbox_events
         SET status = $2,
             attempts = $3,
             last_error = $4,
             next_run_at = NOW() + ($5 || ' seconds')::interval,
             updated_at = NOW()
         WHERE id = $1`,
        [row.id, isExhausted ? 'FAILED' : 'PENDING', nextAttempts, message, String(delaySeconds)]
      );
      failed += 1;
    }
  }

  return { picked: pickedRows.length, succeeded, failed };
}

/**
 * Memicu pemrosesan outbox di background tanpa memblokir response HTTP.
 */
export function dispatchOutboxInBackground(): void {
  void processPendingOutboxEvents(10).catch((err) => {
    console.warn('[outbox] Background dispatch warning:', err?.message || err);
  });
}
