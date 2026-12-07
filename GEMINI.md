# Tijarah Engineering Rules

> Aturan perilaku utama agen untuk ekosistem **Tijarah** (`front-end/` Next.js + `back-end/` Bun/Fastify/PostgreSQL).
> Aturan domain & keamanan mendetail tetap merujuk pada `.agents/rules/tijarah-architecture.md` dan `docs/CODING_CONVENTION.md`.

## 1. Architecture First & Scope Guard
- **Plan Before Code:** Untuk fitur baru atau perubahan multi-file, DILARANG langsung menulis kode. Buat atau baca spesifikasi di `docs/specs/<nama-fitur>.md` terlebih dahulu berisi: *Goal*, *Out of Scope*, *API Contract*, dan *Task Checklist*.
- **Strict Scope:** Kerjakan HANYA yang tertulis di dalam spec aktif atau instruksi user saat ini. Jika muncul ide/permintaan baru di luar scope, jangan ubah kode—tawarkan untuk mencatatnya ke `docs/worklog/Roadmap & Backlog.md`.
- **Deterministic First:** Validasi input, kalkulasi harga/diskon/poin TP/ongkir, dan mutasi stok wajib deterministik di kode/SQL; jangan serahkan logika pasti ke LLM.

## 2. Context Engineering & Sinkronisasi FE–BE
- **Contract as Single Source of Truth:** Backend dan Frontend berkomunikasi melalui kontrak API di `docs/contracts/<nama-fitur>.md` (serta verifikasi `front-end/scripts/check-api.ts`).
- **Backend Handover:** Setiap selesai membuat atau mengubah endpoint di `back-end/`, wajib perbarui Request, Response (200 & Error), dan tipe payload di `docs/contracts/<nama-fitur>.md`.
- **Frontend Isolation:** Saat mengerjakan `front-end/`, baca HANYA file kontrak dan komponen/modul FE terkait. Jangan membaca file internal controller/service BE kecuali diminta eksplisit.
- **Targeted Reading (Hemat Token):** Dilarang membaca seluruh isi file > 300 baris. Wajib cari lokasi simbol/fungsi terlebih dahulu, lalu baca hanya rentang baris yang relevan (~100–150 baris per pembacaan).
- **Modularisasi File Besar:** Hindari menumpuk logika baru ke file yang sudah > 400–500 baris; ekstrak ke helper/sub-modul terpisah agar konteks tetap ringan.
- **Session Hygiene:** Sebelum mengakhiri sesi pekerjaan besar, perbarui checklist spec aktif atau catat ringkasan progres di `docs/worklog/daily/YYYY-MM-DD.md`.

## 3. Build the Harness (Verifikasi Mandiri)
- **Self-Verification Gate:** Tugas TIDAK dianggap selesai sebelum lulus pengecekan otomatis:
  - **Back-end (`back-end/`):** `bun x tsc --noEmit`, `bun run schema:audit` (bila menyentuh skema/DB), dan `bun test <file-test-terkait>`.
  - **Front-end (`front-end/`):** `bun run lint` (atau `npm run lint`), `bun run build`, dan `bun run check:api` (bila menyentuh integrasi API).
- **Auto-Fix Loop:** Jika verifikasi gagal, baca error-nya dan perbaiki kode hingga seluruh pengecekan keluar dengan status sukses (exit code `0`).
- **Schema Validation:** Gunakan `zod` untuk semua validasi input/output API dan form; dilarang memakai tipe `any` atau payload tanpa struktur jelas.
