// @ts-ignore - bun:test types provided by bun runtime
import { describe, expect, it, afterAll } from 'bun:test';
import crypto from 'crypto';
import { pool } from '@/prisma/db';
import {
  enqueueOutboxEvent,
  processPendingOutboxEvents,
} from './outbox.service';

describe('Transactional Outbox Service', () => {
  const createdIds: string[] = [];
  const testPrefix = `test-outbox-${crypto.randomUUID().slice(0, 8)}`;

  afterAll(async () => {
    if (createdIds.length > 0) {
      await pool.query(
        `DELETE FROM store.outbox_events WHERE id = ANY($1::text[])`,
        [createdIds]
      );
    }
  });

  it('enqueues idempotently by dedupeKey and ignores duplicates', async () => {
    const dedupeKey = `${testPrefix}:dedupe`;
    const firstId = await enqueueOutboxEvent({
      eventType: 'TEST_NOOP_EVENT',
      payload: { orderId: 'ord-1' },
      dedupeKey,
    });
    expect(firstId).toBeTruthy();
    if (firstId) createdIds.push(firstId);

    const secondId = await enqueueOutboxEvent({
      eventType: 'TEST_NOOP_EVENT',
      payload: { orderId: 'ord-1' },
      dedupeKey,
    });
    expect(secondId).toBeNull();
  });

  it('schedules retry with backoff on error and marks FAILED once max_attempts reached', async () => {
    const dedupeKey = `${testPrefix}:retry`;
    const id = await enqueueOutboxEvent({
      eventType: 'UNSUPPORTED_TEST_EVENT',
      payload: { sample: true },
      dedupeKey,
      maxAttempts: 1,
    });
    expect(id).toBeTruthy();
    if (id) createdIds.push(id);

    const res = await processPendingOutboxEvents(10);
    expect(res.picked).toBeGreaterThanOrEqual(1);
    expect(res.failed).toBeGreaterThanOrEqual(1);

    const rowRes = await pool.query<{
      status: string;
      attempts: number;
      last_error: string | null;
    }>(
      `SELECT status, attempts, last_error FROM store.outbox_events WHERE id = $1`,
      [id]
    );
    expect(rowRes.rows[0]?.status).toBe('FAILED');
    expect(rowRes.rows[0]?.attempts).toBe(1);
    expect(rowRes.rows[0]?.last_error).toContain('Unsupported outbox event_type');
  });
});
