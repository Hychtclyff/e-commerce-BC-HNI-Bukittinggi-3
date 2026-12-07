# Global Engineering Rules (Template untuk Semua Project Baru)

> Salin file ini ke `C:\Users\<username>\.gemini\config\GEMINI.md` agar otomatis berlaku di semua project baru pada mesin Anda.
> Aturan di dalam folder project masing-masing (`<project>/GEMINI.md`) akan menimpa/melengkapi aturan global ini jika ada penyesuaian spesifik.

## 1. Architecture First & Scope Guard
- **Plan Before Code:** Untuk fitur baru atau perubahan multi-file, DILARANG langsung menulis kode. Buat/baca file spesifikasi di `docs/specs/<nama-fitur>.md` terlebih dahulu berisi: *Goal*, *Out of Scope*, *API Contract*, dan *Task Checklist*.
- **Strict Scope:** Kerjakan HANYA yang tertulis di dalam spec aktif. Jika muncul ide atau permintaan baru di luar scope, ingatkan user dan tawarkan mencatatnya ke `BACKLOG.md` atau `docs/worklog/`.
- **Deterministic First:** Gunakan kode program standar (validasi skema, kalkulasi, query) untuk logika pasti; jangan serahkan logika deterministik ke LLM.

## 2. Context Engineering & Sinkronisasi FE–BE
- **Contract as Single Source of Truth:** Backend dan Frontend berkomunikasi melalui kontrak di `docs/contracts/<nama-fitur>.md` (atau shared types).
- **Backend Handover:** Setiap selesai membuat/mengubah endpoint di BE, wajib perbarui Request, Response (200 & Error), dan tipe data di file kontrak.
- **Frontend Isolation:** Saat mengerjakan FE, baca HANYA file kontrak dan komponen/modul UI terkait. Jangan membaca internal controller/service BE kecuali diminta eksplisit.
- **Targeted Reading (Hemat Token):** Dilarang membaca penuh file > 300 baris. Cari fungsi/simbol terkait lebih dulu, lalu baca hanya rentang baris yang dibutuhkan (~100–150 baris).
- **Modularisasi File Besar:** Hindari menambah kode ke file yang sudah > 400–500 baris; pecah ke helper, hook, atau sub-modul terpisah.
- **Session Hygiene:** Sebelum mengakhiri sesi, perbarui status checklist pada spec aktif agar sesi berikutnya bisa langsung lanjut tanpa bergantung pada riwayat chat lama.

## 3. Build the Harness (Verifikasi Mandiri)
- **Self-Verification Gate:** Tugas TIDAK dianggap selesai sebelum kode lulus pengecekan otomatis proyek (typecheck, lint, dan test yang relevan).
- **Auto-Fix Loop:** Jika verifikasi gagal, baca error-nya dan perbaiki kode hingga seluruh perintah verifikasi keluar dengan exit code `0`.
- **Schema Validation:** Pastikan seluruh input/output API dan form divalidasi dengan skema ketat (misal Zod), tanpa `any` liar.
