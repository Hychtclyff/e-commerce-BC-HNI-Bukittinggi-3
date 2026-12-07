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
