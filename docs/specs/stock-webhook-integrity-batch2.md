# Spec: Batch 2 — Stock Consistency & Webhook / Order Lifecycle Integrity

## 1. Goal
Menjaga konsistensi stok (`stock`, `physical_stock`, dan `store.non_hni_products.stock`) serta kuota voucher/saldo pada seluruh alur transaksi: checkout, pembatalan/penolakan order, webhook Xendit (`EXPIRED`), webhook Biteship (`cancelled`/`rejected`/`returned`), retur barang, dan POS Cashier / inventori toko.

## 2. Out of Scope
- Perubahan UI/mock fallback frontend dan validasi voucher POS Cashier di sisi FE/BE (Batch 3).
- Perubahan skema kolom database.

## 3. Technical Contract & Invariants
- **Atomic Stock Restore Helper (`back-end/src/utils/stockSync.ts`):**
  - `restoreOrderItemsStock(orderId, executor?)`: mengembalikan `qty` ke `products.products` (`stock` dan `physical_stock`) serta `store.non_hni_products` (`stock`) secara atomik berdasarkan `orders.order_items`.
  - `restoreVoucherQuotaByCode(voucherCode, executor?)`: mengurangi `promotions.vouchers.used_count` (`GREATEST(0, used_count - 1)`) saat order dibatalkan/kedaluwarsa sebelum selesai.
- **Idempotency Guard pada Webhook & Cancel:**
  - Restorasi stok/voucher pada webhook Xendit (`EXPIRED`), webhook Biteship (`CANCELLED`), `cancelOrder`, dan `rejectOrder` hanya dijalankan **sekali** saat transisi dari status aktif ke `CANCELLED`/`REJECTED`.
- **Status Guards:**
  - `confirmManualTransfer` & `confirmCod` menolak order yang sudah `CANCELLED`, `EXPIRED`, atau `REJECTED`.
  - `shipOrder` menolak order `CANCELLED`, `REJECTED`, atau `COMPLETED`.
  - `rejectOrder` menolak order yang sudah `COMPLETED`, `CANCELLED`, atau `REJECTED`.

## 4. Task Checklist
- [x] Buat shared helper `back-end/src/utils/stockSync.ts` (`restoreOrderItemsStock`, `restoreVoucherQuotaByCode`).
- [x] `checkout.service.ts`:
  - [x] Deduct `physical_stock` bersama `stock` saat `processCheckout`.
  - [x] Gunakan `restoreOrderItemsStock` & `restoreVoucherQuotaByCode` di `rejectOrder()` + status guard pada `rejectOrder()` & `shipOrder()`.
- [x] `orders.service.ts` & `expireOrders.ts`:
  - [x] `cancelOrder()`: gunakan `restoreOrderItemsStock` dan `restoreVoucherQuotaByCode`.
  - [x] `expireOrders.ts`: ikut pulihkan `physical_stock` pada `products.products`.
- [x] `payment.service.ts`:
  - [x] Restorasi stok & voucher saat Xendit webhook atau `syncOrderPaymentWithXendit` mengubah order aktif menjadi `EXPIRED`/`CANCELLED`.
  - [x] Status/method guard pada `confirmManualTransfer` dan `confirmCod`.
- [x] `biteship.service.ts`:
  - [x] Restorasi stok, voucher, & `B2B_CREDIT` saat webhook Biteship membatalkan order aktif.
- [x] `store.service.ts` & `erpExtensions.service.ts`:
  - [x] `getInventory()`: baca `COALESCE(physical_stock, stock, 0) as physical_stock`.
  - [x] `createPosOrder()`: validasi stok cukup, potong `stock` + `physical_stock` (termasuk `store.non_hni_products`).
  - [x] `rejectOrder()`, `receiveHsisOrder()`, bulk import, dan `processOrderReturn()`: sinkronkan `physical_stock` & restorasi stok.
- [x] Verification: `bun x tsc --noEmit` (exit 0) & `bun test src/utils/stockSync.test.ts src/utils/phase1Security.test.ts` (14/14 pass) di `back-end/`.
