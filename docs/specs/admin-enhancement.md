# Spec: Admin Panel Enhancement (`admin-enhancement`)

## 1. Goal
Meningkatkan kapabilitas observabilitas, audit, dan operasional pada **Admin Panel** (`/admin`), mencakup:
1. **Hapus Panel Users dari Admin Panel UI:** Tab & panel `users` dihapus dari `AdminPanelView.tsx` karena manajemen pengguna/staf sudah ditangani di ERP Store.
2. **Error Logs Enhancement:**
   - Seleksi checkbox per baris + **Select All** + **Bulk Delete** (`POST /admin/error-logs/bulk-delete`).
   - **Panel Kategorisasi Error** (*Server/API*, *Database*, *Front-End*, *External/Payment/Shipping*, *System/Cron*) dengan ringkasan jumlah per kategori dan filter kategori.
   - Endpoint opsional pelaporan error client (`POST /admin/error-logs/client` atau `POST /meta/client-error` terautentikasi/ter-rate-limit) agar error Front-End juga dapat masuk ke `store.error_logs` dengan kategori `FRONTEND`.
3. **Server Health Improver:**
   - Memperkaya `GET /admin/health` dan panel Health dengan metrik real-time: DB ping latency (ms), penggunaan memori Node/Bun (RSS, Heap Used/Total), uptime, status antrean Outbox (`PENDING`, `FAILED`), status cron worker (`expireOrders`, `printQueue`, `processOutbox`), serta kesiapan konfigurasi layanan eksternal (Supabase, Xendit, Biteship, WhatsApp, SMTP).
4. **Audit Trail (Before/After, Method, Path, Payload):**
   - Menambahkan kolom `method`, `path`, `before_data` (JSONB), `after_data` (JSONB), dan `payload` (JSONB dengan redaksi field sensitif seperti `password`, `token`, `secret`) pada `store.audit_logs` via `schemaGuard.ts` + `auditLog.ts`.
   - Memperbarui `GET /admin/audit-logs` dan panel Audit Trail di FE agar menampilkan badge HTTP Method + Path, ringkasan aksi, serta panel/modal **Before vs After Diff & Request Payload**.
5. **WhatsApp Logs & Diagnostik:**
   - Memastikan `whatsappService` mencatat log ke `store.wa_logs` termasuk saat `OWNER_WA_PHONE` kosong di production (status `SKIPPED`/`FAILED` dengan `errorReason` yang jelas, bukan silent return `null`).
   - Menambahkan tombol **Test Kirim WA** (`POST /admin/wa-logs/test`) di panel `WA Logs` agar admin dapat langsung menguji konfigurasi `WA_PROVIDER` & melihat hasilnya tercatat di `store.wa_logs`.

## 2. Out of Scope
- Penghapusan endpoint `/admin/users` di backend (tetap dipertahankan untuk kompatibilitas API bila ada caller lain; hanya tab UI di `AdminPanelView.tsx` yang dihilangkan).
- Pembuatan dashboard grafik historis eksternal (Prometheus/Grafana).

## 3. API Contract

### A. `POST /admin/error-logs/bulk-delete`
- **Auth:** `requireAdminOrOwner`
- **Request Body (Zod):** `{ ids: string[] }` (min 1, max 200)
- **Response 200:** `{ status: "success", data: { deletedCount: number } }`
- **Response 400:** `{ status: "error", message: "..." }`

### B. `GET /admin/error-logs` (Enhanced)
- **Query:** `status?: "all" | "open" | "resolved"`, `category?: "ALL" | "SERVER" | "DATABASE" | "FRONTEND" | "EXTERNAL" | "CRON"`, `search?: string`, `limit?: number`
- **Response 200:** `{ status: "success", data: SystemErrorLogItem[], meta: { countsByCategory: Record<string, number> } }`

### C. `POST /admin/error-logs/client`
- **Auth:** Public / optional auth (rate-limited)
- **Request Body (Zod):** `{ message: string, stack?: string, path?: string, metadata?: Record<string, unknown> }`
- **Response 201:** `{ status: "success", data: { id: string } }`

### D. `GET /admin/health` (Enhanced)
- **Response 200:**
  ```json
  {
    "status": "success",
    "data": {
      "status": "ok" | "degraded",
      "uptimeSeconds": 1234,
      "timestamp": "2026-12-14T...",
      "database": { "connected": true, "latencyMs": 4 },
      "memory": { "rssMb": 120, "heapUsedMb": 64, "heapTotalMb": 96 },
      "outbox": { "pending": 0, "processing": 0, "failed": 0 },
      "workers": { "expireOrders": true, "printQueue": true, "processOutbox": true },
      "integrations": { "xendit": true, "biteship": true, "whatsapp": "MOCK", "smtp": true }
    }
  }
  ```

### E. `GET /admin/audit-logs` & `logStoreActivity()`
- **Skema tambahan `store.audit_logs`:** `method VARCHAR(10)`, `path TEXT`, `before_data JSONB`, `after_data JSONB`, `payload JSONB`.
- **Response 200:** Daftar log dengan field `id`, `actorId`, `actorEmail`, `actorRole`, `action`, `module`, `entityId`, `method`, `path`, `beforeData`, `afterData`, `payload`, `summary`, `metadata`, `createdAt`.

### F. `POST /admin/wa-logs/test`
- **Auth:** `requireAdminOrOwner`
- **Request Body (Zod):** `{ phone: string, message?: string, channel?: "TRANSACTIONAL" | "MARKETING" }`
- **Response 200:** `{ status: "success", data: SendWaResult }`

## 4. Task Checklist
- [x] Update `schemaGuard.ts` untuk kolom `store.audit_logs` (`method`, `path`, `before_data`, `after_data`, `payload`) dan verifikasi `store.wa_logs`.
- [x] Update `auditLog.ts` (redaksi field sensitif + support `method`, `path`, `beforeData`, `afterData`, `payload`) dan tambahkan perekaman before/after pada mutasi sensitif di `admin.controller.ts`.
- [x] Update `errorLog.ts` & `admin.service.ts` / `admin.controller.ts` / `admin.routes.ts` untuk kategorisasi error (`SERVER`, `DATABASE`, `FRONTEND`, `EXTERNAL`, `CRON`), `bulkDeleteErrorLogs`, `logClientError`, `getHealth` detail, dan `testWaNotification`.
- [x] Perbaiki `whatsapp.service.ts` agar alasan skip/error (`OWNER_WA_PHONE` kosong di production, dll.) tetap tercatat ke `store.wa_logs` dan tidak silent.
- [x] Update `front-end/modules/admin/` (`AdminPanelView.tsx`, `admin.api.ts`, serta ekstrak `AdminErrorLogsTab`, `AdminHealthTab`, `AdminAuditTab`, `AdminWaLogsTab`): hapus tab Users, tambah Error Category Panel + Bulk Delete, improve Server Health, tambah Before/After & Payload viewer di Audit Trail, tambah Test Kirim WA di WA Logs.
- [x] Verifikasi `bun x tsc --noEmit` (BE & FE), `bun test`, dan perbarui `docs/contracts/admin.md`.
