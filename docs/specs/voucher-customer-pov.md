# Spec: Implementasi Syarat, Ketentuan & Konfigurasi Kupon pada POV Customer

## 1. Goal
Memastikan seluruh field syarat, ketentuan, dan konfigurasi kupon/voucher (`Voucher` + `conditions` JSON) yang dibuat melalui manajemen kupon toko berjalan konsisten dan tervalidasi dengan benar di POV Customer (listing kupon, klaim kupon, modal pemilih kupon, dan kalkulasi/proses checkout), baik di sisi Backend maupun Frontend.

## 2. Out of Scope
- **Stackable Vouchers (Multi-Voucher per Order):** Skema `Order` saat ini hanya mendukung satu `voucherCode` per transaksi.
- **POS Cashier (`CashierPanel` / `createPosOrder`):** Berada di luar POV Customer dan ditangani pada modul kasir toko secara terpisah.

## 3. API Contract

### 3.1 `GET /api/v1/vouchers` & `GET /api/v1/user/vouchers/:userId?`
- Mengembalikan daftar voucher aktif (`isActive: true`) yang relevan untuk channel `ONLINE`:
  - Memfilter voucher yang sudah kedaluwarsa (`validUntil < now`), belum mulai (`validFrom > now`), atau kuotanya sudah habis (`quota > 0 && usedCount >= quota`).
  - Memfilter `applicableChannels`: jika diisi dan tidak mengandung `"ONLINE"`, voucher tidak dikembalikan di listing customer.
  - Jika `userId` tersedia: memfilter `audienceTypes` (`SPECIFIC_USERS` yang tidak memuat `userId`, serta `AGENTS_ONLY` / `CONSUMERS_ONLY` berdasarkan role user) dan menghitung `isUsed` berdasarkan `usageCount >= maxUsagePerUser`.
- Setiap item menyertakan `conditions`, `quota`, `usedCount`, `validFrom`, dan `userUsageCount`.

### 3.2 `POST /api/v1/vouchers/claim`
- **Request:** `{ code: string, userId?: string }` (mengutamakan `req.user.id` jika terautentikasi).
- **Validation:** Cek `isActive`, `validUntil`, `validFrom`, `quota`, `applicableChannels` (`ONLINE`), dan `audienceTypes` (`SPECIFIC_USERS`, `AGENTS_ONLY`, `CONSUMERS_ONLY`).
- **Response (200):** `{ success: true, data: VoucherItem }`
- **Error (400/404):** Pesan error terstruktur sesuai pelanggaran syarat.

### 3.3 `POST /api/v1/vouchers/validate`
- **Request:**
  ```json
  {
    "code": "string",
    "subtotal": 100000,
    "shippingCost": 15000,
    "userId": "uuid (optional)",
    "shippingType": "DELIVERY | PICKUP (optional)",
    "paymentMethod": "string (optional)",
    "channel": "ONLINE | POS_CASHIER (default: ONLINE)",
    "items": [
      { "productId": "string", "sku": "string", "category": "string", "qty": 1, "tpPoints": 0 }
    ]
  }
  ```
- **Response (200):**
  ```json
  {
    "success": true,
    "data": {
      "valid": true,
      "discountAmount": 10000,
      "code": "PROMO10",
      "title": "...",
      "discountType": "PERCENTAGE",
      "finalSubtotal": 90000,
      "minPurchase": 50000,
      "voucher": { "...VoucherItem" }
    }
  }
  ```

### 3.4 `POST /api/v1/checkout/calculate` & `POST /api/v1/checkout/process`
- Wajib meneruskan `channel: "ONLINE"` ke `voucherService.validateVoucher()`.
- `calculateCheckout` menyelaraskan perhitungan `tpPoints` item dengan `processCheckout` (non-agent tidak dihitung TP points).

## 4. Task Checklist
- [x] **BE Voucher Service & Schema (`back-end/src/modules/vouchers/`):**
  - [x] Filter listing (`getActiveVouchers` / `getUserVouchers`) berdasarkan `validUntil`, `validFrom`, `quota`, `applicableChannels` (`ONLINE`), `audienceTypes`, dan `maxUsagePerUser`.
  - [x] Implementasi `POST /vouchers/claim` pada `voucher.routes.ts`, `voucher.controller.ts`, `voucher.schema.ts`, `voucher.service.ts`.
  - [x] Perbarui `validateVoucherBodySchema`, `voucherController.validateVoucher`, dan `voucherService.validateVoucher` agar menerima `shippingType`, `paymentMethod`, `channel`, `shippingCost`, `items` serta mengembalikan shape `{ valid, voucher, discountAmount, ... }` yang sinkron dengan FE.
  - [x] Pastikan syarat item (`minItemsCount`, `allowedCategories`, `allowedProductSkus`, `requireAllAllowedSkus`, `customRules` `TOTAL_QTY`/`TOTAL_TP_POINTS`) tidak lolos diam-diam saat `items` kosong pada `/vouchers/validate`.
- [x] **BE Checkout (`back-end/src/modules/checkout/checkout.service.ts`):**
  - [x] Teruskan `channel: "ONLINE"` ke `voucherService.validateVoucher()` di `calculateCheckout` dan `processCheckout`.
  - [x] Selaraskan `tpPoints` item untuk non-agent di `calculateCheckout`.
- [x] **FE Types, Utils & Hooks (`front-end/`):**
  - [x] Perbarui `VoucherItem` & `ValidateVoucherRequest` di `modules/vouchers/types/vouchers.types.ts`.
  - [x] Perbarui `utils/voucher.ts` (`PERCENT` alias, `conditions.maxDiscountAmount`, `conditions.minTransactionAmount`).
  - [x] Lengkapi `utils/voucherEligibility.ts` untuk semua kondisi (`isActive`, `isUsed`, `maxUsagePerUser`, `applicableChannels`, `audienceTypes`, `targetUserIds`, `minPurchaseCount`, `minItemsCount`, `allowedCategories`, `allowedProductSkus`, `requireAllAllowedSkus`, `customRules`).
  - [x] Perbarui `modules/vouchers/hooks/useVouchers.ts` agar menggunakan `getVoucherViolationReason`, `calculateVoucherDiscount` (fix `SHIPPING_SUBSIDY` cap), dan mengirim context lengkap ke `/vouchers/validate`.
- [x] **FE Customer Components:**
  - [x] Perbarui `VoucherCard.tsx`, `VoucherModal.tsx`, `VoucherSelectorModal.tsx`, `OrderSummaryCard.tsx`, `StepPaymentSection.tsx`, dan `profile/VouchersPanel.tsx` (`onClaim` wiring).
- [x] **Verification:**
  - [x] Backend: `bun x tsc --noEmit` (exit 0) & `bun test src/modules/vouchers/voucher.test.ts` (4/5 pass; 1 test DB `ECONNREFUSED 127.0.0.1:54322`)
  - [x] Frontend: `bun test utils/orderLifecycle.test.ts utils/voucherEligibility.test.ts` (11/11 pass) & `bun x tsc --noEmit` (exit 0)
