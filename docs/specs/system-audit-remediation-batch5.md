# Spec: Batch 5 — System Audit Remediation (Performance, Outbox, Audit Trail, Policy & Loading States)

## 1. Goal
Menutup seluruh temuan pada audit 6 area dan audit state loading di `back-end/` dan `front-end/`:
1. **DB Performance:** Menambahkan `@@index` pada `Product` & `Order` di `contract.prisma` dan dukungan pagination `page`/`limit` pada `products.service.ts`.
2. **HSIS Outbox & Atomicity:** Menambahkan handler `HSIS_SYNC_ORDER` pada `outbox.service.ts` dan transaksi DB per-faktur pada `hsisSync.service.ts#syncHsisSales`.
3. **Audit Trail & Policy Alignment:** Menambahkan `logStoreActivity` pada mutasi pembayaran/stok di `payment.service.ts` & `store.service.ts`; menyelaraskan `orderReturn.service.ts` (batas 3x24 jam) dan `privacy/page.tsx` (disclose Biteship, WhatsApp, HNI HSIS).
4. **Frontend UI/UX & Loading States:** Memperbaiki stuck loading (`useProfile.ts`, `scan/[token]/page.tsx`), empty-state saat loading (`AddressesPanel`, `KasbonPanel`, `EsignaturePanel`, `RestockPanel`, `AdminErrorLogsTab`, `AdminAuditTab`), proteksi double-submit pada tombol mutasi (`PurchasingPanel`, `ReturnsPanel`, `NewsPanel`, `AdminPanelView`, `AdminSubscriptionsTab`, `AdminWaLogsTab`, `MediaLibraryPanel`, `QuickStockOutPanel`, `ContactsPanel`, `StoreSettingsPanel`, `VouchersPanel`), perbaikan `catalogSection.tsx` (foto produk, tier harga, stok habis), serta sanitasi error 5xx di `CheckoutContext.tsx`.

## 2. Out of Scope
- Migrasi modul `report` dan `store-modern` yang masih berupa placeholder UI.
- Perubahan skema kolom DB yang memerlukan migrasi data destruktif.

## 3. Task Checklist
- [x] **Backend DB & Outbox:**
  - [x] `contract.prisma`: tambah index `Product` (`name`, `[isActive, stock, createdAt]`) dan `Order` (`createdAt`, `[userId, orderStatus]`).
  - [x] `outbox.service.ts`: tambah event `HSIS_SYNC_ORDER` + helper `enqueueHsisOrderSync`.
  - [x] `hsisSync.service.ts`: bungkus penulisan per faktur `syncHsisSales` dalam `BEGIN`/`COMMIT` transaksi DB.
- [x] **Backend Audit Trail, Return Policy & Pagination:**
  - [x] `payment.service.ts`: tambah `logStoreActivity` di `confirmManualTransfer`, `confirmCod`, `syncOrderPaymentWithXendit`.
  - [x] `store.service.ts`: tambah `logStoreActivity` di `confirmDelivered`, `createPosOrder`.
  - [x] `orderReturn.service.ts`: cek batas waktu `3x24 jam` dan izinkan status `SHIPPED`/`DELIVERED`/`COMPLETED` sesuai halaman `/returns`.
  - [x] `products.service.ts` & `products.schema.ts`: pagination `page`/`limit`.
- [x] **Frontend Loading States & UX:**
  - [x] Stuck loading: `useProfile.ts`, `app/scan/[token]/page.tsx`.
  - [x] Empty vs loading: `AddressesPanel.tsx`, `KasbonPanel.tsx`, `EsignaturePanel.tsx`, `RestockPanel.tsx`.
  - [x] Mutation loading/disabled: `ReturnsPanel.tsx`, `NewsPanel.tsx`, `AdminPanelView.tsx`, `AdminErrorLogsTab.tsx`, `AdminWaLogsTab.tsx`.
  - [x] UI/UX & Policy: `catalogSection.tsx`, `CheckoutContext.tsx`, `privacy/page.tsx`.
- [x] **Verification:** `tsc --noEmit` di `back-end/` & `front-end/` (exit 0) + `bun test` (`14/14` BE, `11/11` FE).
