---
description: Aturan arsitektur, konvensi kode, dan verifikasi khusus Back-End Tijarah (Bun + Fastify + Prisma 8 + PostgreSQL)
globs: ["back-end/**"]
---

# Backend Rules (Tijarah)

- **Struktur & Penamaan (`docs/CODING_CONVENTION.md`):**
  - Kelompokkan fitur di `back-end/src/modules/<kebab-case>/` dengan pola `<module>.routes.ts`, `<module>.controller.ts`, `<module>.service.ts`, `<module>.schema.ts`, dan `<module>.type.ts`.
  - Gunakan penamaan `{module}Controller`, `{module}Service`, `{module}Schema`, fungsi `camelCase`, konstanta `UPPER_SNAKE_CASE`, dan tipe `PascalCase`.
- **Pemisahan Tanggung Jawab & Ukuran File:**
  - `routes` & `controller` hanya menangani validasi Zod, RBAC guard (`requireAuth`, `requireStoreStaff`, `requireAdminOrOwner`), dan format response JSON standar.
  - Seluruh logika bisnis dan query database berada di `service`.
  - Jaga ukuran file tetap ringkas (< 400 baris). Jika service mulai membesar (> 400–500 baris), pecah ke sub-service/helper per domain (mis. `*.helper.ts`, `*.mapper.ts`) dan selalu baca file besar secara parsial per rentang baris.
- **Integritas DB & Transaksi ACID (`.agents/rules/tijarah-architecture.md`):**
  - Mutasi kritis (checkout, stok, voucher, kasbon B2B) wajib berjalan dalam 1 transaksi `pool.connect()` (`BEGIN ... COMMIT` / `ROLLBACK`), update stok atomik (`WHERE stock >= $1`), dan `SELECT ... FOR UPDATE` untuk `CreditProfile`.
  - Dilarang `Order.all()` atau query N+1; gunakan SQL `LIMIT`/`OFFSET`, `COUNT(*) FILTER`, dan `WHERE id = ANY($1)`.
  - Dilarang runtime DDL (`CREATE TABLE`/`ALTER TABLE`) di request handler. Perubahan skema wajib masuk `src/prisma/contract.prisma` + `src/utils/schemaGuard.ts` dan lolos `bun run schema:audit`.
- **Side-Effect Asinkron (Transactional Outbox):**
  - Pengiriman email resi, notifikasi WhatsApp, dan side-effect eksternal lambat wajib di-enqueue melalui `enqueueOutboxEvent()` (`src/services/outbox.service.ts`) dan dipicu dengan `dispatchOutboxInBackground()`.
- **Kontrak & Pengujian:**
  - Perbarui `docs/contracts/<nama-fitur>.md` setiap ada perubahan endpoint/payload.
  - Setiap perubahan logika bisnis wajib disertai/diverifikasi dengan `bun test` (skenario positif & negatif) serta `bun x tsc --noEmit`.
