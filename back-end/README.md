# Tijarah Back-end

REST API dan layanan sinkronisasi untuk **Tijarah BC HNI Bukittinggi 3**, dibangun dengan **Bun**, **Fastify 5**, **PostgreSQL**, dan **Prisma ORM**.

## Tech Stack

- **Runtime & Framework:** Bun, Fastify 5 (`fastify-type-provider-zod`), TypeScript
- **Database & ORM:** PostgreSQL (`pg` pool) & Prisma ORM (`src/prisma/contract.prisma`)
- **Auth & Security:** JWT (`jsonwebtoken`), Supabase Auth, RBAC Guard (`src/utils/authGuard.ts`: `requireAuth`, `requireStoreStaff`, `requireAdminOrOwner`)
- **Integrasi Eksternal:** Xendit (VA, QRIS, E-Wallet, Webhook), Biteship (Ongkir & Tracking), Supabase Storage (Media), HSIS (Stok, Poin TP, Penjualan)

## Struktur Modul (`src/modules/`)

- `auth`, `profile`, `addresses`, `notifications` — Autentikasi, profil & ID HNI, alamat pengiriman, notifikasi
- `products`, `khasit`, `news`, `media` — Katalog HNI/Non-HNI, khasiat herba, berita, aset media
- `checkout`, `orders`, `payments`, `shipping`, `delivery` — Kalkulasi & proses checkout, siklus order & retur, Xendit/COD/Manual Transfer, Biteship, scan kurir
- `vouchers`, `credit` — Mesin kupon/voucher multi-syarat & plafon Kasbon B2B
- `store`, `admin`, `report`, `dev-qa` — Operasional ERP Toko, POS Kasir, sinkronisasi HSIS, panel Admin/Owner

## Perintah yang Tersedia

Jalankan dari direktori `back-end/`:

```bash
bun install            # Instalasi dependensi
bun run dev            # Menjalankan server development (bun --watch src/index.ts)
bun run build          # Kompilasi TypeScript (tsc -> dist/)
bun run start          # Menjalankan build produksi (bun dist/index.js)
bun x tsc --noEmit     # Typecheck TypeScript
bun test               # Menjalankan unit & integration test

# Database & Skema
bun run contract:emit  # Emit artefak kontrak dari src/prisma/contract.prisma
bun run db:push        # Emit contract & update skema database
bun run db:migrate     # Terapkan migrasi database
bun run db:sync        # Sinkronisasi database
bun run schema:audit   # Audit kesesuaian skema database
bun run seed           # Seed data awal (--reset untuk reset)

# Dokumentasi & Utilitas
bun run routes         # Daftar seluruh route yang terdaftar
bun run openapi:emit   # Generate openapi.json
```

## Catatan Arsitektur

- **Keamanan:** Semua endpoint privat dilindungi `requireAuth` / `requireStoreStaff` / `requireAdminOrOwner` serta pengecekan kepemilikan (`assertSelfOrStaff`, `assertOrderOwnerOrStaff`).
- **Stok & Transaksi:** Mutasi stok checkout dan POS menggunakan transaksi SQL atomik (`FOR UPDATE`) serta helper terpusat `src/utils/stockSync.ts` untuk menjaga konsistensi `stock`, `physical_stock`, dan `store.non_hni_products`.
- **Outbox Pattern:** `src/services/outbox.service.ts` menangani pengiriman email resi, notifikasi WhatsApp owner, dan antrean sinkronisasi HSIS dengan *dedupe key* dan *exponential backoff*.
