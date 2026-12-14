import app from './app';
import { env } from './config/env';
import { startExpiredOrdersCron } from './modules/orders/expireOrders';
import { startPrintQueueCron } from './modules/orders/printQueue';
import { startOutboxCron } from './cron/processOutbox';
import { logSystemError } from './utils/errorLog';

async function start() {
  try {
    const listenHost = env.NODE_ENV === 'production' && env.HOST === 'localhost' ? '0.0.0.0' : env.HOST;
    await app.listen({ port: env.PORT, host: listenHost });
    app.log.info(`Server is running at http://${listenHost}:${env.PORT}`);

    // Poin 11: Background worker auto-cancel order kedaluwarsa & pengembalian stok
    startExpiredOrdersCron(600000); // Tiap 10 menit
    // Antrian print otomatis untuk pesanan yang sedang dikemas
    startPrintQueueCron(60000); // Tiap 1 menit
    // Worker transactional outbox (retry email resi, notifikasi WA, dll.)
    startOutboxCron(60000); // Tiap 1 menit
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

// Graceful shutdown handling
const shutdown = async (signal: string) => {
  app.log.info(`Received ${signal}. Shutting down gracefully...`);
  try {
    await app.close();
    process.exit(0);
  } catch (err) {
    app.log.error(err, 'Error closing application');
    process.exit(1);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason: any) => {
  void logSystemError({
    level: 'FATAL',
    source: 'UNHANDLED_REJECTION',
    message: reason?.message || String(reason || 'Unhandled Rejection'),
    stack: reason?.stack || null,
  });
});
process.on('uncaughtException', (err: Error) => {
  void logSystemError({
    level: 'FATAL',
    source: 'UNCAUGHT_EXCEPTION',
    message: err?.message || 'Uncaught Exception',
    stack: err?.stack || null,
  });
});

start();
