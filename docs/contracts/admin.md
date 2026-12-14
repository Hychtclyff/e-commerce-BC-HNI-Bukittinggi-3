# API Contract: Admin Panel (`/api/v1/admin`)

Semua endpoint di bawah ini (kecuali `/public-assets` & `/public-flags`) membutuhkan `requireAdminOrOwner`.

## 1. Error Logs
- `GET /admin/error-logs?status=all|open|resolved&category=ALL|SERVER|DATABASE|FRONTEND|EXTERNAL|CRON&search=&limit=150`
  - **200:** `{ status: "success", data: SystemErrorLogItem[] }` (masing-masing item memiliki `category`).
- `POST /admin/error-logs/bulk-delete`
  - **Request:** `{ ids: string[] }`
  - **200:** `{ status: "success", data: { deletedCount: number } }`
  - **400:** `{ status: "error", message: string }`
- `POST /admin/error-logs/client`
  - **Request:** `{ message: string, stack?: string, path?: string, metadata?: Record<string, any> }`
  - **201:** `{ status: "success", data: { recorded: true } }`

## 2. Server Health
- `GET /admin/health`
  - **200:** `{ status: "success", data: ServerHealthStatus }` (mencakup `database.latencyMs`, `memory`, `outbox: { pending, processing, failed }`, `openErrorsCount`, `workers`, `integrations`).

## 3. Audit Trail
- `GET /admin/audit-logs?limit=100&module=ALL&search=`
  - **200:** `{ status: "success", data: AuditLogItem[] }` (mencakup `method`, `path`, `beforeData`, `afterData`, `payload`, `summary`, `metadata`).

## 4. WhatsApp Logs & Test
- `GET /admin/wa-logs?limit=50&status=ALL|SENT|MOCK|FAILED`
- `POST /admin/wa-logs/test`
  - **Request:** `{ phone: string, message?: string, channel?: "TRANSACTIONAL" | "MARKETING" }`
  - **200:** `{ status: "success", data: SendWaResult }`
