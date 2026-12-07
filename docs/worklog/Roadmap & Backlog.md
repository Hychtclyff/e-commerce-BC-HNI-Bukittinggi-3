# Roadmap & Backlog — Tijarah

## Selesai (Terverifikasi)
- [x] Sinkronisasi kolom `core_auth.users` & `core_auth.hni_profiles` (`totalPointsTP`, dll) di `schemaGuard.ts`
- [x] Implementasi script `schema:audit` (`back-end/src/scripts/schema-audit.ts`) — 52 tabel & 639 kolom sinkron
- [x] Implementasi Transactional Outbox (`store.outbox_events`, `outbox.service.ts`, `cron/processOutbox.ts`)
- [x] Refactor side-effect checkout (email resi & WA owner) ke outbox + validasi `dueDate` di `simulateMockPayment`

## Sedang / Selanjutnya
- [ ] Perbaiki test `increments Voucher.usedCount and blocks reuse after markVoucherUsed` di `back-end/src/modules/vouchers/voucher.test.ts` (kuota voucher test habis)
- [ ] Daftarkan scheduler/cron untuk memanggil `runOutboxWorker()` secara periodik di runtime produksi
- [ ] Evaluasi BullMQ + Redis **hanya jika** muncul kebutuhan flash sale / timeout pembayaran presisi < 15 menit pada worker non-serverless
