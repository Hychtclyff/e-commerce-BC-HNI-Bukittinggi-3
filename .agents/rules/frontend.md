---
description: Aturan UI, state, i18n, dan integrasi API khusus Front-End Tijarah (Next.js App Router + HeroUI + Tailwind v4)
globs: ["front-end/**"]
---

# Frontend Rules (Tijarah)

- **Struktur & Penamaan (`docs/CODING_CONVENTION.md`):**
  - Routing menggunakan App Router di `front-end/app/[lang]/(auth|main|store)/`.
  - Logika per domain diletakkan di `front-end/modules/<fitur>/`, komponen atomik dengan prefix `Tijarah{Component}.tsx` di `components/atom/`, dan komponen gabungan `{UpperCamelCase}.tsx` di `components/molecule/`.
- **Integrasi Kontrak API:**
  - Gunakan nama field dan struktur payload yang persis merujuk pada `docs/contracts/<nama-fitur>.md`. Dilarang menebak nama field API atau membaca internal service BE jika kontrak sudah tersedia.
  - Pisahkan pemanggilan API ke layer service/hooks (`lib/api` / `@tanstack/react-query`) terpisah dari komponen UI.
- **UI, State & Validasi:**
  - Gunakan stack standar proyek: `@heroui/react`, Tailwind CSS v4, `lucide-react`, `sonner` (notifikasi), `zustand` (client state), dan `react-hook-form` + `zod`.
  - Jaga komponen tetap ringkas (< 350–400 baris); pecah form/section kompleks ke sub-komponen atau custom hook agar mudah dirawat dan hemat konteks.
  - Pastikan setiap komponen pengambil data menangani state **loading**, **empty**, dan **error** secara eksplisit.
  - Gunakan `next-intl` (`dictionaries/`) untuk teks UI; hindari hardcode teks yang seharusnya terlokalisasi (`id`/`en`).
  - Jaga kualitas tampilan & aksesibilitas mobile-first sesuai aturan `antislop` yang aktif di workspace.
