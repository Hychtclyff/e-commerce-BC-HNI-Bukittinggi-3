# Spec: Batch 4 — Perbaikan Temuan Tersisa Audit E-Commerce

## 1. Goal
Menutup seluruh temuan Critical/High/Medium yang tersisa pada laporan `audit-ecommerce.md`:
1. Bug fungsional Kasbon B2B (`ACTIVE` vs `APPROVED`, payload `rejectionReason`, refund kasbon pada `rejectOrder`).
2. Celah keamanan / IDOR pada `delivery`, `checkout/regenerate-payment`, `shipping/tracking`, `media`, dan `dev-qa`.
3. Validasi harga POS (`createPosOrder`), konsistensi `physical_stock` pada `updateInventory` & `receivePurchaseOrder`, serta sinkronisasi route HSIS di `store.api.ts`.

## 2. Out of Scope
- Modul `report` dan `store-modern` (fitur belum dibangun penuh).
- Refactoring `auth/profile` atau penghapusan fallback statis pada `Beranda` landing page.

## 3. Technical Contract
- **Kasbon B2B:**
  - `store.service.ts#createPosOrder`: menerima `cp.status === 'ACTIVE' || cp.status === 'APPROVED'`.
  - `store.api.ts#rejectCredit`: mengirim `{ rejectionReason: reason || "Ditolak toko" }`.
  - `store.service.ts#rejectOrder`: `isCreditLimit` mencakup `CREDIT_LIMIT`, `KASBON`, `B2B_CREDIT`.
- **Auth & IDOR:**
  - `delivery.routes.ts`: `requireStoreStaff` pada `GET/POST /scan/:token` (atau staf/kurir terautentikasi).
  - `checkout.controller.ts#regeneratePaymentCode`: verifikasi kepemilikan order (`userId === req.user.id || isStaffUser(req)`).
  - `biteship.routes.ts` & `biteship.controller.ts`: `GET /orders/:id/tracking` dilindungi `requireAuth` + cek pemilik/staf.
  - `media.controller.ts`: `list` memfilter `uploadedBy` untuk non-staff; `getUrl` & `remove` memverifikasi kepemilikan aset atau `isStaffUser(req)`.
  - `devQa.routes.ts`: selalu mewajibkan `requireStoreStaff` di luar `NODE_ENV === 'test'`.
- **POS Price & Stock:**
  - `store.service.ts#createPosOrder`: resolusi `unitPrice` deterministik dari DB (`normalPrice` / `agentPrice` atau `non_hni_products.price`) bila `productId` ada.
  - `store.service.ts#updateInventory`: `physical_stock = COALESCE($13, $6, physical_stock)`.
  - `erpExtensions.service.ts#receivePurchaseOrder`: `physical_stock = COALESCE(physical_stock, stock, 0) + $1`.
  - `store.api.ts`: arahkan `syncOrderToHsis` ke `/store/hsis/orders/${orderId}/link-invoice`.

## 4. Task Checklist
- [x] Kasbon B2B (`store.service.ts`, `store.api.ts`).
- [x] Security/IDOR (`delivery.routes.ts`, `checkout.controller.ts`, `biteship.routes.ts`, `biteship.controller.ts`, `media.controller.ts`, `media.service.ts`, `devQa.routes.ts`).
- [x] POS Price & Stock (`store.service.ts`, `erpExtensions.service.ts`, `store.api.ts`).
- [x] Verification: `tsc --noEmit` di `back-end/` & `front-end/` (exit 0) + `bun test` (`14/14` BE, `11/11` FE).
