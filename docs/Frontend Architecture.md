# Frontend Architecture (`front-end/`)

Ringkasan konteks teknis aplikasi web **Tijarah Front-End** untuk referensi cepat di Obsidian.

## Tech Stack Utama
- **Framework:** Next.js `16.2.6` (App Router + Turbopack) & React `19.2.6`
- **UI & Styling:** `@heroui/react` `^3.2.7`, Tailwind CSS `4.1.11`, `tailwind-variants`, `lucide-react`, `framer-motion`, `sonner`
- **State & Data Fetching:** `@tanstack/react-query` `^5.103.1`, `zustand` `^5.0.15`, `axios` `^1.20.0`
- **Form & Validasi:** `react-hook-form`, `@hookform/resolvers`, `zod` `^4.6.5`
- **Lokalisasi (i18n):** `next-intl` `^4.14.2`, `intl-messageformat`
- **Fitur Khusus:** `@tiptap/react` (rich text editor), `leaflet` (peta), `@zxing/library` & `qrcode.react` (barcode/QR), `jspdf` & `html2canvas-pro` (export PDF/resi), `driver.js` (onboarding/tour)

## Struktur Direktori (`front-end/`)
- `app/`
  - `[lang]/(auth)/` — alur autentikasi (login/register/verifikasi)
  - `[lang]/(main)/` — halaman utama pelanggan (beranda, katalog, checkout, profil, order)
  - `[lang]/(store)/` — tampilan toko / operasional
  - `api/`, `common/`, `scan/` — route API Next.js, komponen umum, dan scanner
- `modules/` — domain fitur terpisah:
  - `admin`, `auth`, `Beranda`, `checkout`, `khasit`, `media`, `news`, `notifications`, `profile`, `report`, `shop`, `store`, `store-modern`, `vouchers`
- `lib/` — utilitas inti (`api`, `auth`, `axios`, `dev`, `i18n`, `utils`, `analytics.ts`)
- `components/`, `config/`, `dictionaries/`, `styles/`, `types/`, `utils/`, `scripts/`

## Scripts Penting (`front-end/package.json`)
- `npm run dev` / `bun dev` — `next dev --turbo`
- `npm run build` — `next build`
- `npm run lint` — `eslint --fix`
- `bun scripts/check-api.ts` (`check:api`) — cek konsistensi kontrak API dengan back-end

## Catatan Integrasi dengan Back-End
- Checkout & pembayaran mengandalkan API Fastify di `back-end/` (termasuk validasi `dueDate`, ongkir dinamis, voucher multi-kondisi, dan status real-time).
- Pastikan perubahan endpoint di `back-end/` selalu dicek dampaknya ke `front-end/lib/api` dan `front-end/modules/*`.

---
Kembali ke [[00 - Index]] | Lihat juga [[Backend Summary & Ops]], [[DESIGN_SYSTEM]]
