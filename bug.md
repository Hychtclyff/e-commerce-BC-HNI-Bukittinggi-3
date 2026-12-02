Tolong perbaiki daftar bug / permintaan skema berikut pada Tijarah:

1. ### [BUG HIGH] dumy update
- **ID Catatan:** BUG-26EFACB8
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** sama seperti xendit untuk triger update shiping dari biteship
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] GET /admin/public-assets -> 500 undefined is not an object (evaluating 'row of rows')

---

2. ### [BUG HIGH] penyesuan complate pov owner
- **ID Catatan:** BUG-7EAEE78C
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** saat masih status belum diterima cust, disblae aksi deterima, dan pastikan saat status sudah diterima status dittijarah ototmatis berubah juga menjadi delivered sehingga cust bisa update status telah diterima
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] GET /admin/public-assets -> 500 undefined is not an object (evaluating 'row of rows')

---

3. ### [BUG HIGH] Kurir Biteship
- **ID Catatan:** BUG-BF6CEEBD
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** konfirmasi Kurir Biteship harusnya sudah otomatis sistem karna sudah dari cust, ownernya hanya mempersiapkan barang du ubah ke shiping tidak perlu lagi konfirmasi, trigernya saat owner update status ke pngiriman
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] GET /admin/public-assets -> 500 undefined is not an object (evaluating 'row of rows')

---

4. ### [PERMINTAAN SKEMA BARU] admin panel
- **ID Catatan:** BUG-D32E6969
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** saya butuh admin panel untuk handle asset2 seperti logo jne jika tidak bisa dari api biteship dan logo2 lainya sertai pengatuuran2 admin lainya seperti api integrasi dan lainya, health server, dan juga di hardcode saya harap tidak ada menulisakan api integrasi secara hard saaya ingin satu config terpusat untuk integrasu yang terpusat ke admin panel nantinya, termasuk handle manajemen user, lakuakn analisa sistem ini dan sesuiakan admin panel apa saja yang akan masuk ke admin panel termasuk role dan position juga tambahakan, dan di erp juga saat ini ada mestinya itu masuk admin panel dan lainya
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] POST /auth/login -> 400 Login failed: Invalid email or password.