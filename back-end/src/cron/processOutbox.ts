import { processPendingOutboxEvents } from '../services/outbox.service';

/**
 * Worker Cron: Memproses antrean transactional outbox (email resi, notifikasi WA, dll).
 */
export async function runOutboxWorker() {
  try {
    return await processPendingOutboxEvents(25);
  } catch (err) {
    console.error('Error in runOutboxWorker:', err);
    return { picked: 0, succeeded: 0, failed: 0 };
  }
}

export function startOutboxCron(intervalMs = 60000): NodeJS.Timeout {
  console.log(`[processOutbox] Background worker aktif (interval: ${intervalMs / 1000}s)`);
  setTimeout(() => {
    void runOutboxWorker();
  }, 5000);
  return setInterval(() => {
    void runOutboxWorker();
  }, intervalMs);
}
