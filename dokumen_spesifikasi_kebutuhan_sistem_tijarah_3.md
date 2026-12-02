# Dokumen Spesifikasi Kebutuhan Sistem (BRD / SRS)
**Proyek:** TIJARAH-3 — Sistem E-Commerce & Manajemen Stok Agen Herba BC 3 HNI Bukittinggi  
**Versi:** 1.0  
**Tanggal:** 3 Desember 2026  
**Tech Stack:** Next.js (Frontend), Fastify (Backend API), Supabase / PostgreSQL (Database)

---

## 1. Tujuan & Ruang Lingkup
Membangun sistem *e-commerce* mandiri untuk transaksi jarak jauh **Agen Herba BC 3 HNI Bukittinggi** (tanpa modul kasir POS langsung karena sudah ditangani oleh HSIS) yang terintegrasi secara otomatis dengan:
1. **Shipping Aggregator (Biteship):** Kalkulasi ongkos kirim dinamis *real-time* (SiCepat & GoSend) dan pelacakan status resi otomatis via *webhook*.
2. **Payment Gateway (Xendit):** Pemrosesan pembayaran non-tunai otomatis via *webhook*.
3. **WhatsApp Gateway (Outbound Notification & Scheduled Marketing):** Pengiriman notifikasi transaksi satu arah kepada *owner* dan *customer*, notifikasi persetujuan perubahan profil, serta pengingat jadwal pembelian rutin dan promo musiman.
4. **Sinkronisasi Stok HSIS:** Penyesuaian stok poin/produk berdasarkan saldo stok cabang HSIS.

---

## 2. Kebutuhan Fungsional (Functional Requirements)

### 2.1. Modul Katalog & Keranjang Belanja
* **FR-01:** Sistem menampilkan daftar produk herbal HNI beserta harga agen/non-agen, poin produk, foto, berat akurat (dalam gram), dan status stok yang tersinkronisasi dengan HSIS.
* **FR-02:** Sistem mendukung mekanisme penjualan eceran (*pouch-to-sachet*) pada produk yang diaktifkan opsi ecerannya (`bisa_diecer`), lengkap dengan kalkulasi harga proporsional.
* **FR-03:** Sistem menghitung akumulasi total berat belanja (gram) secara dinamis setiap kali *customer* menambah atau mengubah jumlah item di keranjang.

### 2.2. Modul Logistik & Pengiriman (Biteship Integration)
* **FR-04:** Sistem memanggil **Biteship Rates API** (`POST /v1/rates/couriers`) saat *checkout* berdasarkan kode pos/koordinat asal cabang Bukittinggi, alamat tujuan *customer*, dan total berat paket untuk menampilkan opsi kurir **SiCepat** dan **GoSend**.
* **FR-05:** Nominal ongkos kirim yang dipilih *customer* saat *checkout* dikunci (*fixed*) dan disimpan ke database pada tabel pesanan (`shipping_cost`).
* **FR-06:** Setelah pembayaran terkonfirmasi, sistem membuat order pengiriman ke **Biteship Orders API** (`POST /v1/orders`) untuk mendapatkan nomor resi (AWB).
* **FR-07:** Sistem menyediakan *endpoint* **Webhook Biteship** (`POST /webhooks/biteship`) untuk menerima pembaruan status pengiriman (`confirmed`, `allocated`, `picking_up`, `picked`, `dropping_off`, `delivered`) secara otomatis, termasuk pemetaan status lokal seperti **Siap Diambil** (`READY_FOR_PICKUP`).

### 2.3. Modul Pembayaran (Xendit Integration)
* **FR-08:** Sistem membuat tautan/invoice pembayaran melalui **Xendit API** setelah *customer* menyelesaikan *checkout*.
* **FR-09:** Sistem menyediakan *endpoint* **Webhook Xendit** (`POST /webhooks/xendit`) untuk memvalidasi status pembayaran (`PAID` / `EXPIRED`) dan memperbarui status pesanan di database secara otomatis.

### 2.4. Modul Notifikasi WhatsApp Satu Arah (Transactional Outbound)
Komunikasi bersifat satu arah dari *backend* Fastify menuju WhatsApp tanpa bot percakapan dua arah, mencakup **3 pemicu utama**:
* **FR-10 (Notifikasi Order Masuk ke Owner):** Saat pembayaran berstatus `PAID`, sistem mengirim ringkasan pesanan (ID Order, nama pembeli, rincian produk, kurir, dan total nominal) ke nomor WhatsApp *owner* BC 3 HNI Bukittinggi agar pesanan segera disiapkan dan disinkronkan ke HSIS.
* **FR-11 (Notifikasi Approval Profil ke Owner):** Saat *customer* mengajukan pembaruan data profil/keagenan HNI (`PENDING_VERIFICATION`), sistem mengirim notifikasi beserta *deep link* menuju halaman persetujuan admin ke WhatsApp *owner*. Sistem mencegah pengiriman notifikasi berulang jika *customer* menyunting ulang data saat status pengajuan sebelumnya masih tertunda.
* **FR-12 (Notifikasi Transaksi Selesai ke Customer):** Saat status pengiriman mencapai tahap akhir (`delivered` / `COMPLETED`), sistem mengirim konfirmasi transaksi selesai beserta informasi akses struk digital ke nomor WhatsApp *customer*.

### 2.5. Modul Pengingat Rutin & Promo Terjadwal (Scheduled Marketing)
* **FR-13 (Siklus Restock Produk):** Setiap produk memiliki atribut opsional `restock_cycle_days` (misalnya 30 hari untuk kebutuhan harian/perlengkapan kamar mandi seperti sabun propolis dan pasta gigi herbal).
* **FR-14 (Cron Job Pengingat Otomatis):** *Worker* terjadwal di *backend* memeriksa riwayat pesanan selesai harian dan mengirimkan pengingat personal melalui WhatsApp jika *customer* telah melewati siklus *restock* dan belum melakukan pembelian ulang.
* **FR-15 (Broadcast Promo Musiman / Kontekstual):** Admin dapat menjadwalkan atau mengirim pesan rekomendasi produk berbasis konteks kesehatan/musim (misalnya rekomendasi madu/sari kurma saat musim demam/flu) kepada segmen pelanggan yang relevan.
* **FR-16 (Kontrol Opt-In & Cooldown):** *Customer* dapat mengatur preferensi persetujuan (*opt-in/opt-out*) penerimaan pengingat dan promo melalui halaman profil. Sistem memberlakukan jeda minimal (*cooldown* 7–14 hari) per pelanggan agar tidak terjadi pengiriman pesan beruntun.

### 2.6. Modul Bantuan & Panduan Pengguna
* **FR-17:** Aplikasi web menyediakan panduan interaktif (*product tour* berbasis **Driver.js**) bagi pengguna baru untuk memahami alur pemesanan dan pelacakan paket, dengan penyimpanan status penyelesaian panduan agar tidak muncul berulang kali secara otomatis.

---

## 3. Kebutuhan Non-Fungsional (Non-Functional Requirements)

* **NFR-01 (Isolasi & Keamanan Nomor WhatsApp):**
  * Menggunakan nomor telepon khusus operasional toko (terpisah dari nomor pribadi utama).
  * Jika menggunakan jalur *unofficial* (seperti Fonnte / Evolution API), wajib memisahkan nomor untuk **Notifikasi Transaksional (Nomor A)** dan **Pengingat/Promo (Nomor B)** serta menerapkan jeda acak (*random delay* 2–5 detik untuk transaksi, 30–60 detik untuk promo) guna mencegah pemblokiran akun oleh Meta.
  * Sistem mendukung migrasi ke **Official Meta WhatsApp Cloud API** dengan struktur *template* pesan kategori *Utility* dan *Marketing* tanpa mengubah logika inti transaksi.
* **NFR-02 (Keandalan & Non-Blocking Webhook):** Pemanggilan API WhatsApp dijalankan secara *asynchronous / non-blocking* dengan penanganan *error* terisolasi (`try-catch`), sehingga gangguan pada layanan WhatsApp tidak menggagalkan respons `200 OK` ke *webhook* Xendit/Biteship maupun penyimpanan transaksi di Supabase.
* **NFR-03 (Pemisahan Lingkungan Development & Production):** Sistem mendukung variabel lingkungan (`APP_ENV=development`) yang mengalihkan seluruh pengiriman WhatsApp uji coba ke nomor pengembang (`TEST_WA_PHONE`) dan menggunakan *API Key Sandbox* Biteship/Xendit selama tahap pengujian.
* **NFR-04 (Keamanan Endpoint Webhook):** Setiap *endpoint webhook* (Xendit dan Biteship) wajib memverifikasi *signature token / callback header* resmi sebelum memproses perubahan status di database.

---

## 4. Matriks Alur Pemicu & Integrasi API

| Event Sistem | Pemicu (Trigger) | Integrasi Eksternal | Penerima | Output / Aksi Sistem |
| :--- | :--- | :--- | :--- | :--- |
| **Cek Ongkir** | *Customer* memilih alamat di *checkout* | Biteship `POST /v1/rates/couriers` | Frontend Next.js | Menampilkan daftar tarif & estimasi kurir |
| **Buat Tagihan** | *Customer* klik bayar | Xendit Invoice API | *Customer* | Mengarahkan ke halaman pembayaran Xendit |
| **Order Terbayar** | Webhook Xendit (`PAID`) | Biteship `POST /v1/orders` & WA Gateway | *Owner* (via WA) | Terbit resi otomatis + notif order masuk ke *owner* |
| **Update Profil** | *Customer* ubah data agen HNI | WA Gateway (`POST /send`) | *Owner* (via WA) | Notif verifikasi + *deep link* approval admin |
| **Update Kurir** | Webhook Biteship (`picked`, `delivered`, dll.) | Database Supabase & WA Gateway | *Customer* (via WA) | Update status tracking; kirim notif final saat `delivered` |
| **Pengingat Stok** | *Cron Job* harian (H+30 dari order selesai) | WA Gateway (Jalur Promo/Marketing) | *Customer* (Opt-in) | Pesan pengingat *restock* produk habis pakai |

---

## 5. Rencana Implementasi Bertahap (Roadmap)
1. **Fase 1 (Core Transactional):** Penyelesaian *checkout*, *webhook* Xendit & Biteship, serta 3 notifikasi WhatsApp transaksional menggunakan **Fonnte (Free Tier)** pada nomor khusus toko.
2. **Fase 2 (Onboarding & Dokumentasi):** Implementasi *product tour* interaktif (**Driver.js**) dan perekaman video demo alur end-to-end (**Playwright / Screen Recorder**).
3. **Fase 3 (Retention & Scheduled Marketing):** Penambahan atribut siklus *restock* produk, fitur *opt-in* profil, *cron job* pengingat rutin, serta aktivasi nomor promo terpisah atau **Meta Cloud API** resmi.