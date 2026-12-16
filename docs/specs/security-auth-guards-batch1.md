# Spec: Batch 1 — Security, Auth Guards & Ownership (IDOR) Hardening

## 1. Goal
Menutup celah endpoint backend yang belum dilindungi autentikasi (`requireAuth`, `requireStoreStaff`) atau rentan IDOR (`userId` spoofing / akses lintas pengguna) di modul `profile`, `addresses`, `orders`, `notifications`, `credit`, `media`, `news`, `khasit`, `checkout`, `payments`, `vouchers`, dan `auth`.

## 2. Out of Scope
- Perubahan skema database, mutasi stok/webhook (Batch 2), serta penghapusan mock fallback di frontend & perbaikan POS/Kasbon (Batch 3).
- Endpoint publik yang memang dibutuhkan tanpa login: `GET /news`, `GET /news/:id`, `GET /products*`, `GET /khasit*`, `GET /profile/search-hni*`, `GET /checkout/esignature/verify`.

## 3. API Contract & Guard Rules
- **User-scoped endpoints** (`profile/:id`, `addresses*`, `user/orders*`, `user/notifications*`, `credit/account*`, `credit/apply`, `credit/ledger*`, `media*`, `vouchers/claim`, `user/vouchers*`):
  - Wajib `requireAuth` (`req.user` terisi dari JWT terverifikasi + status user aktif).
  - Ownership check: selalu gunakan `req.user.id` (atau tolak `403` jika parameter/body `userId` berbeda dari `req.user.id` dan bukan staf toko/admin).
- **Staff/Admin-scoped endpoints** (`credit/admin/*`, `POST/PUT/DELETE /news*`, `POST/PUT/DELETE /khasit*`):
  - Wajib `requireStoreStaff`.
- **Checkout & Payments** (`checkout/process`, `checkout/orders/:id/receipt`, `payments/sync-status/:orderId`, `payments/stream/:orderKey`, `payments/receipt/:orderId`):
  - `processCheckout` mengutamakan `req.user.id` dari token terverifikasi dan memvalidasi `addressId` milik `userId`.
  - Receipt & payment sync/stream memeriksa kepemilikan order (`order.userId === req.user.id`) kecuali diakses staf toko.
- **Auth (`refreshSession`)**:
  - Memvalidasi `decoded.type === 'refresh'` dan menyertakan `staffRole` pada objek `user` yang dikembalikan.

## 4. Task Checklist
- [x] `profile` (`profile.routes.ts`, `profile.controller.ts`): `requireAuth` + ownership check pada `/:id` dan `/:id/hni`.
- [x] `addresses` (`address.routes.ts`, `address.controller.ts`, `address.service.ts`): `requireAuth` + ownership check pada seluruh CRUD alamat.
- [x] `orders` (`orders.routes.ts`, `orders.controller.ts`): `requireAuth` + hapus fallback user pertama DB / unverified decode.
- [x] `notifications` (`notifications.routes.ts`, `notifications.controller.ts`): `requireAuth` + hapus fallback user pertama DB / unverified decode.
- [x] `credit` (`credit.routes.ts`, `credit.controller.ts`): `requireAuth` + ownership check pada client endpoints; `requireStoreStaff` pada `/admin/*`.
- [x] `media`, `news`, `khasit` (`*.routes.ts`, `media.controller.ts`): `requireAuth` pada `media*` (gunakan `req.user.id`); `requireStoreStaff` pada write endpoints `news` & `khasit`.
- [x] `checkout`, `payments`, `vouchers`, `auth`:
  - [x] `checkout.controller.ts` & `checkout.service.ts`: prioritaskan `req.user.id` dan cek kepemilikan `addressId`; `checkout.routes.ts`: `requireAuth` + ownership check pada `GET /orders/:id/receipt`.
  - [x] `payment.routes.ts` & `payment.controller.ts`: `requireAuth` + ownership check pada `receipt/:orderId`, `sync-status/:orderId`, `stream/:orderKey`.
  - [x] `voucher.routes.ts` & `voucher.controller.ts`: `requireAuth` pada `/claim` dan `/:userId` saat diakses sebagai user voucher.
  - [x] `auth.service.ts`: cek `decoded.type === 'refresh'` dan sertakan `staffRole` di `refreshSession()`.
- [x] Verification: `bun x tsc --noEmit` (exit 0) & `bun test src/utils/phase1Security.test.ts` (12/12 pass) di `back-end/`.
