# Skenario Uji QA / UAT — TIJARAH-3 (End-to-End Positif & Negatif)

Dokumen ini berisi skenario uji manual (UAT) dan otomatis untuk memverifikasi seluruh perbaikan keamanan, integritas data, performa, serta fitur BRD Fase 1–3 pada **TIJARAH-3**.

---

## 1. Keamanan, Sesi & RBAC (`/admin` vs `/store`)

| ID | Skenario | Tipe | Langkah Uji | Hasil yang Diharapkan |
| :--- | :--- | :--- | :--- | :--- |
| **TC-01** | Akses `/id/store` tanpa login | Negatif | Buka `/id/store` di browser incognito (tanpa cookie). | `proxy.ts` langsung me-redirect (`307`) ke `/id/login?next=/id/store`. |
| **TC-02** | Staf `KASIR` / `GUDANG` mengakses `/id/admin` | Negatif | Login sebagai akun `KASIR`, buka `/id/admin` atau tembak `GET /api/v1/admin/configs`. | UI menampilkan halaman akses ditolak (`401/403`); backend mengembalikan `403 Forbidden`. |
| **TC-03** | `OWNER` / `ADMIN` mengakses `/id/admin` & simpan secret | Positif | Login sebagai `owner@tijarah.co`, buka `/id/admin`, simpan API key (mis. `BITESHIP_API_KEY`). | Berhasil disimpan (`200`), nilai di DB terenkripsi `enc:v1:...` (AES-256-GCM), dan tampil termasking di UI. |
| **TC-04** | Webhook Xendit tanpa header `x-callback-token` | Negatif | Kirim `POST /api/v1/payments/webhook` tanpa header `x-callback-token`. | Ditolak `401 Unauthorized`; status order tidak berubah. |
| **TC-05** | `refresh_token` tidak tersimpan di `localStorage` | Positif | Login di `/id/login`, cek DevTools -> Application -> Local Storage (`tijarah-auth-storage`) & Cookies. | `refreshToken` tidak ada di `localStorage`; `refresh_token` tersimpan sebagai cookie `HttpOnly`. |

---

## 2. Checkout, Pembayaran, Kasbon & Race Condition

| ID | Skenario | Tipe | Langkah Uji | Hasil yang Diharapkan |
| :--- | :--- | :--- | :--- | :--- |
| **TC-06** | Checkout `CASH_STORE` dengan `DELIVERY` | Negatif | Kirim `POST /api/v1/checkout/process` dengan `paymentMethod: "CASH_STORE"` dan `shippingType: "DELIVERY"`. | Ditolak `400 Bad Request`. |
| **TC-07** | Checkout `CASH_STORE` dengan `PICKUP` | Positif | Pilih *Ambil di Toko (`PICKUP`)* dan bayar di toko (`CASH_STORE`). | Order tercipta (`PROCESSING`, `UNPAID`), stok berkurang atomik. |
| **TC-08** | Checkout Xendit saat Xendit API down | Negatif | Simulasikan `XENDIT_SECRET_KEY` invalid lalu checkout `VA_BCA`. | Sistem fail-fast (`503`), tidak membuat VA/QRIS dummy, stok tidak terpotong. |
| **TC-09** | Pembelian konkuren melebihi sisa stok | Negatif | Sisa stok `1`, kirim 2 request checkout bersamaan untuk produk yang sama. | Hanya 1 request berhasil (`COMMIT`); request ke-2 gagal (`400`, `ROLLBACK`). |
| **TC-10** | Webhook Xendit `PAID` dikirim 2x bersamaan | Negatif | Kirim 2 request `POST /api/v1/payments/webhook` (`PAID`) paralel untuk order yang sama. | Request ke-1 memproses order & notifikasi; request ke-2 return idempoten tanpa duplikasi notifikasi/resi. |

---

## 3. Logistik Biteship, Order & Profile (`BUG-E4A5A360`, `BUG-B007BA57`)

| ID | Skenario | Tipe | Langkah Uji | Hasil yang Diharapkan |
| :--- | :--- | :--- | :--- | :--- |
| **TC-11** | Kalkulasi ongkir sesuai berat produk | Positif | Tambah 3 produk masing-masing `weight_grams = 500`, cek tarif Biteship di checkout. | Payload ke Biteship mengirim total berat `1500` gram dan hanya menampilkan kurir `sicepat,gosend` (sesuai `BITESHIP_ALLOWED_COURIERS`). |
| **TC-12** | Webhook Biteship dengan signature salah | Negatif | Saat `BITESHIP_WEBHOOK_SECRET` diisi, kirim `POST /api/webhooks/biteship` dengan header `x-biteship-signature` salah. | Ditolak `401 Unauthorized`. |
| **TC-13** | Status order `COMPLETED` di `/en/profile?tab=orders` | Negatif | Buka order berstatus `COMPLETED` (meskipun `biteshipStatus = "delivered"`). | Tombol **Confirm Received** tidak muncul (`BUG-E4A5A360` teratasi). |
| **TC-14** | Pagination di `/en/store?tab=orders` & `inventory` | Positif | Buka `/en/store?tab=orders` dengan >15 order (atau `inventory` >20 SKU), pindah ke halaman 2 lalu ubah filter. | Kontrol `TijarahPagination` tampil, menampilkan 15 item/halaman, dan otomatis kembali ke halaman 1 saat filter diubah. |

---

## 4. Dual-Stock & Quick Stock-Out Counter

| ID | Skenario | Tipe | Langkah Uji | Hasil yang Diharapkan |
| :--- | :--- | :--- | :--- | :--- |
| **TC-15** | Catat `UNPOSTED_DEBT` & `PERSONAL_USE` | Positif | Buka `/store?tab=cashier` -> tab **Quick Stock-Out**, catat 2 pcs `UNPOSTED_DEBT`. | Stok fisik berkurang `-2`, tercatat di riwayat dengan badge `PENDING_HSIS`, lalu bisa ditandai `POSTED`. |
| **TC-16** | Pecah kemasan (`FRACTION_BREAKDOWN`) Sevel | Positif | Pilih produk induk (mis. Kopi Sevel Pouch, `qty = 1`, `breakdownQty = 20`) dan produk eceran tujuan. | Stok induk `-1`, stok produk sachet `+20` dalam 1 transaksi ACID. |
| **TC-17** | Quick Stock-Out melebihi stok tersedia | Negatif | Input `qty` lebih besar dari stok produk saat ini. | Ditolak `400`, stok fisik tidak berubah (`ROLLBACK`). |

---

## 5. WhatsApp Gateway, Driver.js Onboarding & Marketing Cron

| ID | Skenario | Tipe | Langkah Uji | Hasil yang Diharapkan |
| :--- | :--- | :--- | :--- | :--- |
| **TC-18** | Notif WA `MOCK` & redirect `TEST_WA_PHONE` di Dev | Positif | Set `WA_PROVIDER = MOCK` dan `TEST_WA_PHONE = 08111222333`, picu order `PAID` / update profil HNI. | Pesan WA tercatat di log server (`[WA_MOCK_LOG] -> 628111222333 (DEV_REDIRECT)`), tidak mengirim ke nomor asli dan tidak memblokir webhook. |
| **TC-19** | Anti-spam WA approval profil (`FR-11`) | Negatif | Customer menyunting profil HNI 2x berturut-turut saat status masih `PENDING_VERIFICATION`. | Notifikasi WA ke owner hanya terkirim **1x** (`pending_wa_notified = true`). |
| **TC-20** | Panduan interaktif Driver.js (`FR-17`) | Positif | Buka `/id/shop` di browser baru (localStorage kosong), selesaikan/tutup panduan, lalu refresh halaman. | Panduan muncul otomatis 1x pada kunjungan pertama, lalu tidak muncul otomatis lagi setelah `tijarah_tour_seen:shop = 1` tersimpan. |
| **TC-21** | Opt-Out & Cooldown Cron Restock (`FR-14`, `FR-16`) | Negatif | Matikan toggle *Pengingat Restock & Promo WhatsApp* di `/profile?tab=settings`, lalu jalankan `POST /api/v1/admin/marketing/restock-run`. | Pelanggan yang *opt-out* atau masih dalam masa cooldown 14 hari tidak dikirimi pesan WA marketing. |

---

## Perintah Menjalankan Seluruh Automated Unit Test

```powershell
# Backend (Fase 1-4, 6, 7 & BRD Fase 1, 3)
cd D:\workspace\Tijarah\back-end
bun test

# Frontend (Proxy Guard, HttpOnly Session, Profile Orders, Driver.js Tour)
cd D:\workspace\Tijarah\front-end
bun test
```
