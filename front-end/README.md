# Tijarah Front-end

Aplikasi web customer & dashboard operasional toko untuk **Tijarah BC HNI Bukittinggi 3**, dibangun dengan **Next.js 16 (App Router)**, **React 19**, dan **TypeScript**.

## Tech Stack

- **Framework:** Next.js 16 (`next dev --turbo`), React 19, TypeScript
- **UI & Styling:** HeroUI v3 (`@heroui/react`), Tailwind CSS v4, Lucide Icons, Framer Motion
- **State & Data Fetching:** TanStack React Query v5, Zustand, Axios (`@/lib/axios/client`)
- **Form & Validasi:** React Hook Form + Zod
- **i18n:** `next-intl` (dukungan Bahasa Indonesia `id` & Inggris `en`)

## Struktur Modul (`modules/`)

- `Beranda` — Landing page, katalog publik, artikel berita, tentang toko
- `shop` — Keranjang belanja, katalog interaktif, dan ringkasan pesanan
- `checkout` — Alur checkout multi-step (pengiriman/pickup, pembayaran, status/resi)
- `vouchers` — Daftar voucher, klaim kode promo, dan validasi kelayakan kupon
- `profile` — Profil pengguna, keanggotaan HNI, alamat, riwayat pesanan, retur, & Kasbon B2B
- `store` — Dashboard ERP Toko (POS Kasir, Inventori, Order Fulfillment, Kasbon, Retur, HSIS Sync, E-Signature)
- `admin` — Panel Super Admin / Owner (aset, konfigurasi terpusat, log error, WA logs, audit logs)
- `auth`, `notifications`, `media`, `news`, `khasit`, `report`

## Perintah yang Tersedia

Jalankan dari direktori `front-end/`:

```bash
bun install          # Instalasi dependensi
bun run dev          # Menjalankan dev server (Next.js Turbopack)
bun run build        # Build produksi Next.js
bun run start        # Menjalankan hasil build produksi
bun x tsc --noEmit   # Typecheck TypeScript
bun test             # Menjalankan unit test (utils/*.test.ts, dll.)
bun run lint         # Menjalankan ESLint
bun run check:api    # Verifikasi endpoint FE terhadap server BE (localhost:5000)
bun run api:types    # Generate tipe TypeScript dari ../back-end/openapi.json
```
