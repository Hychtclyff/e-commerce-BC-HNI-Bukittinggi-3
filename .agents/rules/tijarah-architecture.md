# Tijarah System Architecture Rules & Phased Improvement Specification

> Dokumen ini adalah **Single Source of Truth** untuk aturan arsitektur, keamanan, integritas data, alur bisnis, dan rencana perbaikan bertahap ekosistem **Tijarah** (Frontend Next.js di Vercel + Backend Fastify/PostgreSQL di Render).
> Setiap perubahan kode wajib mematuhi aturan di bawah ini.

---

## 1. Deployment & Runtime Constraints (Vercel + Render)
1. **Cloud-First Backend (Render Linux Container):**
   - Backend berjalan di container Linux tanpa GUI browser. Fitur yang memanggil browser lokal (seperti `captureHsisTokenInteractive` di `back-end/src/modules/store/hsis/hsisBrowserAuth.ts`) **tidak boleh** menjadi dependensi utama di production.
   - Pembaruan token HSIS di production wajib melalui Admin Panel (`PUT /api/v1/admin/configs`) atau helper client-side yang mengirim token secara aman.
2. **Fail-Closed Environment:**
   - Di `NODE_ENV=production`, seluruh mode mockup/simulasi (`dev-qa`, `QRIS_MOCKUP`, `BANK_TRANSFER_MOCKUP`, VA/QRIS fallback lokal) **wajib ditolak**.

---

## 2. Aturan Pembayaran & Pengembalian Dana (Payment & Refund)
1. **Kanal Pembayaran Resmi:**
   - **Online:** 100% melalui **Xendit** (`ONLINE_XENDIT`, `QRIS`, `VA_*`, `EWALLET_*`).
   - **Kredit B2B:** `B2B_CREDIT` (Kasbon Tempo H+14 untuk agen terverifikasi dengan status `ACTIVE` dan saldo cukup).
   - **Toko Langsung:** `CASH_STORE` hanya valid jika `shippingType === 'PICKUP'`.
   - Jika API Xendit gagal saat checkout, sistem **wajib fail-fast (HTTP 503)** dan dilarang membuat nomor VA atau string QRIS fallback lokal.
2. **Keamanan Webhook:**
   - `POST /api/v1/payments/webhook` (Xendit) **wajib fail-closed**: tolak request jika `XENDIT_WEBHOOK_TOKEN` belum diset atau header `x-callback-token` kosong/tidak cocok (`401 Unauthorized`).
3. **Aturan Pengembalian Dana (Refund & Auto-Expire):**
   - **Sebelum Bayar (`PENDING_PAYMENT`):** Batas waktu auto-expire diselaraskan dengan expiry invoice Xendit (1–3 jam). Saat expired, batalkan order, kembalikan `physicalStock` (`orders.order_items.qty`, bukan `quantity`) dan kuota voucher secara atomik. Tidak ada refund uang.
   - **Sudah Bayar Sebelum Kirim (`PAID` / `PROCESSING` sebelum resi Biteship dibuat):**
     - `B2B_CREDIT`: Refund instan 100% ke limit `CreditProfile` + catat `CreditLedgerEntry`.
     - `Xendit`: Opsi **Saldo Kredit / Voucher Toko (100%)** atau **Transfer Manual** (dipotong biaya admin jika pembatalan berasal dari pembeli) dengan bukti transfer wajib dari `ADMIN`/`OWNER`.
   - **Setelah Dikirim (`SHIPPED` / `DELIVERED`):** Wajib melalui alur retur (`orderReturn.service.ts`). Dana/limit baru dikembalikan setelah `GUDANG` memverifikasi penerimaan barang fisik.

---

## 3. Matriks RBAC & Kontrol Akses (`/admin` vs `/store`)
1. **Pemisahan Zona:**
   - **`/admin` & `/api/v1/admin/*` (kecuali `/public-assets`, `/public-flags`):** **Hanya `OWNER` dan `ADMIN`** (`requireAdminOrOwner`). Meliputi: API keys & secrets, aset/logo publik, manajemen user/role/position, status & eksekusi migrasi, cache, dan system error logs.
   - **`/store` & `/api/v1/store/*`:** Staf operasional toko (`OWNER`, `ADMIN`, `MANAGER`, `GUDANG`, `KASIR`) sesuai izin modul. `KASIR` dan `GUDANG` **dilarang keras** mengakses konfigurasi sistem, secret API, atau manajemen role user.
   - Field `position` pada `core_auth.users` adalah metadata jabatan organisasi; keputusan otorisasi tetap berdasar `userType` / `roles` / `permissions`.
2. **Proteksi Endpoint Realtime & Sync:**
   - `GET /api/v1/payments/stream` (semua order ERP) wajib `requireStoreStaff`.
   - `GET /api/v1/payments/stream/:orderKey` dan `GET /api/v1/payments/sync-status/:orderId` wajib `requireAuth`.

---

## 4. Integritas Database, Transaksi ACID & Anti-N+1
1. **Wajib Transaksi ACID pada Mutasi Kritis:**
   - Proses checkout (`processCheckout`), pemotongan/pengembalian saldo Kasbon (`CreditProfile`), dan pemotongan/pengembalian stok (`products.products` / `store.non_hni_products`) **wajib** berjalan dalam satu transaksi PostgreSQL (`BEGIN ... COMMIT` via `pool.connect()`).
   - Pemotongan stok wajib atomik di level SQL: `UPDATE products.products SET stock = stock - $1 WHERE id = $2 AND stock >= $1` (dilarang pola read-then-write di JS).
   - Pemotongan Kasbon wajib menggunakan `SELECT ... FOR UPDATE` pada `b2b_credit.b2b_credit_profiles`.
2. **Dilarang `Order.all()` & Query N+1:**
   - Dilarang memuat seluruh tabel ke memori JS untuk difilter/dipaginasi (anti-pattern di `orders.service.ts`, `hsisSync.service.ts`, `store.service.ts`).
   - Semua listing wajib memakai SQL `LIMIT`/`OFFSET`, `COUNT(*) FILTER (...)`, `JOIN` atau batch `WHERE id = ANY($1)`.
3. **Dilarang Runtime DDL di Request Handler:**
   - Dilarang memanggil `CREATE TABLE` atau `ALTER TABLE` di dalam endpoint/service request (seperti `ensureBiteshipOrderColumns()` atau `ensureAdminTables()`). Perubahan skema hanya melalui migrasi database.

---

## 5. Aturan Dual-Stock (`physicalStock` vs `pointStock`) & HSIS Sync
1. **Single Source of Truth:**
   - **HSIS** = Sumber kebenaran **Saldo Poin / Penjualan Resmi HNI** (`pointStock`).
   - **Tijarah** = Sumber kebenaran **Stok Fisik di Rak Toko BC3** (`physicalStock`).
2. **Transformasi Fitur Kasir (POS -> Pickup & Quick Stock-Out Counter):**
   - Penjualan member HNI langsung di toko diinput di HSIS dan disinkronkan ke Tijarah untuk memotong `physicalStock` (menghindari *double-entry*).
   - Counter Tijarah difokuskan pada: (a) pelunasan/serah terima order online `PICKUP` (`CASH_STORE`), dan (b) **Quick Stock-Out** untuk pergerakan fisik yang tidak langsung masuk HSIS:
     - `PERSONAL_USE` (pemakaian pribadi owner/staf)
     - `UNPOSTED_DEBT` (pengambilan hutang sebelum input HSIS)
     - `NON_AGENT_SALE` (penjualan non-agen/non-HNI)
     - `FRACTION_BREAKDOWN` (pecah kemasan eceran, mis. Kopi Sevel 1 pouch -> 20 sachet via `isSeparable` / `parentProductId`).
3. **Efisiensi HSIS Sync:**
   - Sync HSIS wajib menggunakan *checkpoint* tanggal/periode dan batch SQL (`WHERE invoice_id = ANY($1)`), serta distributed/DB lock (bukan hanya variabel in-memory).

---

## 6. Roadmap Perbaikan Bertahap (Specification Checklist)

### Fase 1: Security Hardening (WAJIB SELESAI PERTAMA)
- [x] **1.1** Perbaiki `payment.controller.ts` (`handleXenditWebhook`): fail-closed jika `XENDIT_WEBHOOK_TOKEN` kosong atau header `x-callback-token` tidak ada/salah.
- [x] **1.2** Tambahkan `requireAdminOrOwner` di `authGuard.ts` dan terapkan pada semua route sensitif di `admin.routes.ts` (serta `hasAdminAccess` di `front-end/lib/auth/erpAccess.ts` dan `admin/page.tsx`).
- [x] **1.3** Proteksi `/payments/stream`, `/payments/stream/:orderKey`, dan `/payments/sync-status/:orderId` di `payment.routes.ts` (termasuk dukungan `?token=` untuk `EventSource` di `authGuard.ts` & `useStoreErp.ts`).
- [x] **1.4** Hapus VA/QRIS dummy fallback dan tolak `QRIS_MOCKUP`/`BANK_TRANSFER_MOCKUP` di `checkout.service.ts` ketika Xendit gagal atau di mode production.
- [x] **1.5** Unit test Fase 1 (`bun test`) lulus 100% sebelum masuk ke Fase 2.

---

## 7. Aturan Wajib Pengujian (Testing Gate Per Fase)
1. **Unit Test Wajib per Fase:** Setiap fase perbaikan **wajib** disertai unit test (`bun test` di `back-end`) yang memverifikasi skenario positif, skenario negatif/penolakan, dan edge case.
2. **Dilarang Lanjut Fase Jika Test Gagal:** Tidak boleh berpindah ke fase berikutnya sebelum `tsc --noEmit` dan seluruh unit test fase berjalan lulus tanpa skipped assertions.

### Fase 2: Data Integrity & Cron Fix (Target Berikutnya)
- [x] **2.1** Bungkus `processCheckout` di `checkout.service.ts` dalam transaksi SQL (`pool.connect()`, `BEGIN`/`COMMIT`/`ROLLBACK`) dengan atomic stock update (`WHERE stock >= $1`) dan `FOR UPDATE` pada `CreditProfile`.
- [x] **2.2** Perbaiki `back-end/src/cron/expireOrders.ts`: gunakan kolom `qty` (bukan `quantity`), status `PENDING_PAYMENT`, batas waktu 1–3 jam, pengembalian voucher, dan transaksi atomik.
- [x] **2.3** Pastikan `CASH_STORE` hanya diizinkan saat `shippingType === 'PICKUP'`.
- [x] **2.4** Unit test Fase 2 (skenario positif & negatif via `bun test`) lulus 100% sebelum masuk ke Fase 3.

### Fase 3: Eliminasi N+1, Paginasi SQL & Performa
- [x] **3.1** Refactor `orders.service.ts` (`getUserOrders`, `getStatusCounts`) agar memakai SQL `LIMIT`/`OFFSET`, `COUNT(*) FILTER`, dan batch `OrderItem` (`WHERE "orderId" = ANY($1)`).
- [x] **3.2** Refactor `store.service.ts` (`getOrders`) agar mendukung paginasi server-side dan filter SQL.
- [x] **3.3** Refactor `hsisSync.service.ts` (`getPendingHsisOrders` & `getOfflineHsisOrders`) untuk menghilangkan `Order.all()` dan N+1 queries, gunakan batch query.
- [x] **3.4** Hapus pemanggilan `ensureBiteshipOrderColumns()` dari request path (`ordersService.getUserOrders`, `storeService.getOrders`).
- [x] **3.5** Unit test Fase 3 (skenario positif & negatif via `bun test`) lulus 100% sebelum masuk ke Fase 4.

### Fase 4: Arsitektur Lanjutan (Dual-Stock Ledger, POS & Secrets)
- [x] **4.1** Implementasi tabel & modul `store.stock_movements` (`PERSONAL_USE`, `UNPOSTED_DEBT`, `NON_AGENT_SALE`, `FRACTION_BREAKDOWN`).
- [x] **4.2** Tambahkan tab **Quick Stock-Out** (`QuickStockOutPanel`) pada `CashierPanel` sesuai alur HSIS-first.
- [x] **4.3** Enkripsi kolom secret di `store.system_configs` (AES-256-GCM via `secretCrypto.ts`) dan ekstraksi modul domain `stockMovement.service.ts` di luar monolit `store.service.ts`.
- [x] **4.4** Unit test Fase 4 (skenario positif & negatif via `bun test`) dan type-check `back-end` + `front-end` lulus 100%.

### Fase 5: Frontend Performance, Proxy Guard & POS Cleanup
- [x] **5.1** Upgrade `front-end/proxy.ts` untuk memproteksi rute `/[lang]/store` & `/[lang]/admin` di server/edge (redirect ke `/[lang]/login` jika tidak ada token sesi).
- [x] **5.2** Lazy-fetch per tab di `useStoreErp.ts` (kirim `activeTab`, hentikan 19 query paralel sekaligus saat boot `/store`).
- [x] **5.3** Lazy-load panel ERP di `StoreDashboard.tsx` & `DevBugTrackerDockLazy` via `next/dynamic` (tetap hidup di Vercel, tanpa membebani initial bundle).
- [x] **5.4** Hapus tab `Kasir Toko (POS)` lama di `CashierPanel.tsx` (fokuskan ke `Task Pickup Online`, `Quick Stock-Out`, dan `Riwayat`), hapus header `x-user-id` di `client.ts`, dan pertahankan `images: { unoptimized: true }` (Vercel Free Tier).
- [x] **5.5** Verifikasi `tsc --noEmit` & unit test Fase 5 (`proxy.test.ts`).

### Fase 6: Race Condition Hardening (Backend Concurrency)
- [x] **6.1** Perbaiki `voucherService.markVoucherUsed` agar atomik di SQL (`UPDATE promotions.vouchers SET used_count = used_count + 1 WHERE id = $1 AND (quota <= 0 OR used_count < quota)`).
- [x] **6.2** Perbaiki `paymentService.handleXenditWebhook` dengan atomic conditional update (`WHERE id = $1 AND COALESCE("paymentStatus", 'UNPAID') <> 'PAID'`) agar webhook retry konkuren 100% idempoten.
- [x] **6.3** Perbaiki `creditService.approveApplication` dengan `WHERE id = $1 AND status IN ('PENDING_APPROVAL', 'PENDING')` + `FOR UPDATE` pada `CreditProfile` untuk mencegah double-approval.
- [x] **6.4** Ganti `hsisSyncInFlight` in-memory lock di `hsisSync.service.ts` dengan PostgreSQL `pg_try_advisory_lock`.
- [x] **6.5** Unit test Fase 6 (skenario positif & negatif konkurensi via `bun test`) lulus 100%.

### Fase 7: Dekomposisi Monolit & Penguatan Sesi
- [x] **7.1** Pecah `store.service.ts` & `store.api.ts` per domain (`storeMetrics.service.ts`, `storeStockMovement.api.ts`) dengan facade backward-compatible.
- [x] **7.2** Tambahkan BFF `/api/auth/session` & `/api/auth/refresh` untuk menyimpan `refresh_token` di `HttpOnly` cookie (dan kecualikan `refreshToken` dari `localStorage` persist di `auth.store.ts`), serta verifikasi `ensureBiteshipOrderColumns` tidak lagi dipanggil di request path.
- [x] **7.3** Unit test Fase 7 (skenario positif & negatif via `bun test`) dan `tsc --noEmit` (`back-end` + `front-end`) lulus 100%.
