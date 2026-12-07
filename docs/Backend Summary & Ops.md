# Backend Summary & Ops (`back-end/`)

Ringkasan konteks teknis **Tijarah Back-End** berdasarkan kondisi kode terbaru. Untuk detail historis lebih lengkap lihat juga [[BACKEND_ARCHITECTURE]].

## Tech Stack Utama
- **Runtime & Framework:** Bun + Fastify `^5.12.4` + TypeScript `^5.6.3`
- **Database & ORM:** PostgreSQL + Prisma 8 (`@prisma/orm-postgres` `^8.0.0-rc.11`, `prisma` `^8.0.0-rc.15`) + `pg` `^8.23.1`
- **Validasi & Auth:** `zod` `^4.6.5`, `fastify-type-provider-zod`, `@fastify/jwt`, `bcrypt`, `@supabase/supabase-js`
- **Integrasi Eksternal:** Xendit (`src/config/xendit.ts`), WhatsApp (`src/services/whatsapp.service.ts`), Email/Nodemailer (`src/services/email.service.ts`), Biteship shipping

## Struktur Direktori (`back-end/src/`)
- `modules/` — 19 modul bisnis:
  - `addresses`, `admin`, `auth`, `checkout`, `credit`, `delivery`, `dev-qa`, `khasit`, `media`, `news`, `notifications`, `orders`, `payments`, `products`, `profile`, `report`, `shipping`, `store`, `vouchers`
- `prisma/` — `contract.prisma` (989 baris), `contract.json`, `contract.d.ts`, `db.ts`, `seed.ts`
- `services/` — `email.service.ts`, `whatsapp.service.ts`, `outbox.service.ts`
- `cron/` — `expireOrders.ts`, `restockReminder.ts`, `processOutbox.ts`
- `utils/` — `schemaGuard.ts`, `AppError.ts`, dll.
- `scripts/` — `db-sync.ts`, `schema-audit.ts`, `list-routes.ts`, `test-all-modules.ts`, `hsis_auto_login.py`
- Entry points: `index.ts` (server), `app.ts` (Fastify app), `vercel.ts` (serverless adapter)

## Sinkronisasi Skema Database
- **Kontrak Prisma:** `back-end/src/prisma/contract.prisma` -> emit ke `contract.json` (`bun run contract:emit`).
- **Audit Otomatis:** `bun run schema:audit` (`src/scripts/schema-audit.ts`) membandingkan 52 tabel & 639 kolom di `contract.json` terhadap `information_schema.columns` PostgreSQL.
- **Guard Non-Destruktif:** `src/utils/schemaGuard.ts` (`ensureSchemaColumns()`) memastikan kolom tambahan dan tabel operasional (`store.outbox_events`) tersedia idempoten di DB lama tanpa drop/alter destruktif.

## Transactional Outbox & Payment Safety
- **Tabel:** `store.outbox_events` (status `PENDING | PROCESSING | DONE | FAILED`, `dedupe_key` unik, retry dengan *exponential backoff*).
- **Alur Checkout (`src/modules/checkout/checkout.service.ts`):**
  - `processCheckout()` menulis `ORDER_RECEIPT_EMAIL` ke outbox **di dalam transaksi DB** sebelum `COMMIT`, lalu memicu `dispatchOutboxInBackground()` agar HTTP response tidak terblokir SMTP/WA.
  - `simulateMockPayment()` memvalidasi status `CANCELLED` / `EXPIRED` serta `dueDate < NOW()` sebelum menandai `PAID`, lalu mengirim email resi & notifikasi WA owner (`WHATSAPP_OWNER_ORDER_PAID`) via outbox.
- **Cron Workers:**
  - `expireOrders.ts` -> membatalkan order lewat `dueDate` (default 3 jam) & mengembalikan stok secara atomik.
  - `processOutbox.ts` -> `runOutboxWorker()` memproses ulang job outbox yang tertunda/gagal.

## Commands Penting (`back-end/`)
- `bun run dev` — jalankan server watch mode
- `bun x tsc --noEmit` — type-check seluruh back-end
- `bun run schema:audit` — cek kesesuaian kontrak DB vs PostgreSQL
- `bun test src/services/outbox.service.test.ts src/modules/checkout/checkout.e2e.test.ts src/modules/checkout/shippingRates.test.ts src/modules/store/hsisSync.test.ts` — jalankan test modul kritis

---
Kembali ke [[00 - Index]] | Lihat juga [[Frontend Architecture]], [[PAYMENT_GATEWAY]], [[worklog/Roadmap & Backlog]]
