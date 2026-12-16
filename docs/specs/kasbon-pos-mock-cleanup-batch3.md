# Spec: Batch 3 — Kasbon B2B, Validasi Voucher POS & Pembersihan Mock Fallback

## 1. Goal
Memperbaiki integritas Kasbon B2B (`b2b_credit_profiles` + `KasbonPanel`), menerapkan validasi voucher server-side & client-side di POS Kasir (`createPosOrder` + `CashierPanel`), serta menghapus silent mock fallbacks di `front-end` yang menutupi error backend.

## 2. Out of Scope
- Modul `report` dan `store-modern` yang masih berupa placeholder/stub UI.
- Perubahan pada `shopApi.executeCheckout` (karena `CheckoutContext` sudah menggunakan `/checkout/process` sebagai jalur utama).

## 3. Technical Contract & Invariants
- **Kasbon B2B:**
  - `store.service.ts#approveOrder`: hanya mempertahankan `paymentStatus` saat ini jika sudah `ON_CREDIT` / `TEMPO_ACTIVE` / `PAID` / `UNPAID` (tidak memaksa `PAID` untuk order Kasbon).
  - `store.service.ts#rejectOrder`: memulihkan saldo ke `b2b_credit.CreditProfile` (`currentBalance`, `usedBalance`) + mencatat `CreditLedgerEntry`, bukan `users.credit_accounts`.
  - `store.service.ts#createPosOrder`: untuk metode `KASBON`/`B2B_CREDIT`, memverifikasi `b2b_credit.CreditProfile` aktif (`APPROVED`, tidak terkunci, `currentBalance >= totalAmount`), memotong `currentBalance`, menambah `usedBalance`, dan mencatat `CreditLedgerEntry` (`DISBURSEMENT`) dalam transaksi DB.
  - `credit.service.ts#applyCredit`: saat re-apply, `currentBalance = Math.max(0, requestedLimit - Number(creditAccount.usedBalance || 0))`.
  - `credit.service.ts#getApplications`: mendukung `status = "ALL"` untuk mengembalikan seluruh status pengajuan agar riwayat di `KasbonPanel` terisi.
  - `storeApi.approveCredit(id, approvedLimit?)`: mengirim `approvedLimit` sesuai `requestedLimit` dari `KasbonPanel`.
- **POS Cashier Voucher:**
  - `store.service.ts#createPosOrder`: jika `payload.voucherCode` dikirim, validasi via `voucherService.validateVoucher(..., { channel: "POS_CASHIER", paymentMethod, items })`, gunakan `discountAmount` hasil validasi server, dan catat pemakaian via `voucherService.markVoucherUsed()`.
  - `CashierPanel.tsx`: gunakan `getVoucherViolationReason(..., { channel: "POS_CASHIER", ... })` dan `calculateVoucherDiscount(...)` (termasuk `PERCENT`/`PERCENTAGE` & `maxDiscount`).
- **Mock Fallback Cleanup:**
  - `useKasbonCredit.ts`: hapus fake `PENDING_APPROVAL` return pada `applyCreditMutation` dan mock ledger/account fallback (lempar error agar UI menampilkan pesan error sebenarnya).
  - `profile/hooks/useVouchers.ts`: hapus fallback 3 voucher mock hardcoded.
  - `store.api.ts`: `syncOrderToHsis` & `bulkSyncOrdersToHsis` tidak lagi me-return `{ success: true }` pada blok `catch`.

## 4. Task Checklist
- [x] Backend `credit.service.ts` (`applyCredit` & `getApplications` `status=ALL`).
- [x] Backend `store.service.ts` (`approveOrder`, `rejectOrder`, `createPosOrder` Kasbon & Voucher validation).
- [x] Frontend Store (`store.api.ts`, `useStoreErp.ts`, `StoreDashboard.tsx`, `KasbonPanel.tsx`, `CashierPanel.tsx`).
- [x] Frontend Profile (`useKasbonCredit.ts`, `profile/hooks/useVouchers.ts`).
- [x] Verification: `bun x tsc --noEmit` di `back-end/` & `front-end/` (exit 0), `bun test` (`14/14` BE, `11/11` FE).
