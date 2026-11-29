Tolong perbaiki daftar bug / permintaan skema berikut pada Tijarah:

1. ### [PERMINTAAN SKEMA BARU] penyesuian halaman auth

- **ID Catatan:** BUG-0BD62944
- **Halaman / URL:** `/en/login`
- **Catatan / Langkah:** halaman auth butuh penyesuyian saatt in ada new product atau promo, perbaiki

---

2. ### [PERMINTAAN SKEMA BARU] manajemen asset landing page

- **ID Catatan:** BUG-84D4E522
- **Halaman / URL:** `/en`
- **Catatan / Langkah:** membuat manajemen asset landing page agar dinamis, seperti backgorund hero section setiap halaman dengan aturan ukuran agar tidak salah landscape atau portait, dan aturan lainya pastikan di landing page menarik asset dari db
- **User Aktif:** yudriqul2nd@gmail.com (type: CUSTOMER, roles: -)

---

3. ### [PERMINTAAN SKEMA BARU] logut bug

- **ID Catatan:** BUG-A08AF7C7
- **Halaman / URL:** `/en/profile`
- **Catatan / Langkah:** ketika logout sistem mencoba fetch ulang user, yang mana otomatis akan error perbaiki
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] GET /credit/ledger -> 400 User not found.
  - [API_ERROR] GET /credit/account -> 400 User not found.
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src
  - [API_ERROR] POST /store/hsis/sync-sales -> 502 Gagal mengambil data penjualan HSIS (/jualan): Request failed with status code 401
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src

---

4. ### [PERMINTAAN SKEMA BARU] Hapus section Terminal Kasir Walk-In (POS) & Antrean Task Pickup Toko di overview panel

- **ID Catatan:** BUG-CB89A011
- **Halaman / URL:** `/en/store?tab=overview`
- **Catatan / Langkah:** hapus Terminal Kasir Walk-In (POS) & Antrean Task Pickup Toko karna sudah tidak ada lagi kasir
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src
  - [API_ERROR] POST /store/hsis/sync-sales -> 502 Gagal mengambil data penjualan HSIS (/jualan): Request failed with status code 401
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src

---

5. ### [PERMINTAAN SKEMA BARU] scan signaturue

- **ID Catatan:** BUG-3DA25533
- **Halaman / URL:** `/en/store?tab=esignature`
- **Catatan / Langkah:** ketika scan e signature arahkan ke halaman khusus public untuk menampilan detail pesanan dan siapa yang approve agar lebih detail informasinya mungkin bisa gunakan path order/uuid dengan menambahakn flag bahwa ini di scan dari barcode sehingga public tidak kena guard, akan tetapi pastikan user tidak bisa akses flag tanpsa scan karna takunya user manambahkan flag secara manual, bisa di analisi terlebih dahulu, dan terkait esignatur juga gunakan tools yang relvean
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src
  - [API_ERROR] POST /store/hsis/sync-sales -> 502 Gagal mengambil data penjualan HSIS (/jualan): Request failed with status code 401
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src

---

6. ### [BUG HIGH] mode tools dev pencatatan bug

- **ID Catatan:** BUG-D8B45EA8
- **Halaman / URL:** `/en/store?tab=hsis`
- **Catatan / Langkah:** di prod sepertinya juga tampilan catat bug agar bisa di mapping erronya di prod apa saja permasalahanya karna di prod sama2 masa stagingg si preview bagaimana di prod
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src

---

7. ### [BUG HIGH] double modal saat di detail rincian pesanan

- **ID Catatan:** BUG-808D07BE
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** permasalahan ux ketika dedtail product di order dan klik cetak jadi ada modal diatas modal perbaiki jika ingin cectak langsung saja ke download tidak usah preview
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src

---

8. ### [BUG HIGH] detail rincian order

- **ID Catatan:** BUG-73E1CB46
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** sesuikan infromasi yang ditampilkan ada beberapa informasi tidak penting ditampilkan ke user ada yang tidak muncul seperti alamat kemana dikirim jika menggunakan, coba audit ui dan ux modal, jika kekecilan ganti ui nya jangan menggunakan modal dan juga maping data dari api tidak tepat
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src

---

9. ### [BUG HIGH] di pos device tambahkan tab antrian ceetak

- **ID Catatan:** BUG-4A9451A7
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** tambahkan tabs antrian cetak
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src

---

10. ### [BUG HIGH] Gagal Unduh PDF Attempting

- **ID Catatan:** BUG-F0E8DCDE
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** Attempting to parse an unsupported color function "lab"
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)

---

11. ### [BUG HIGH] product bisa di search saat ingin tag

- **ID Catatan:** BUG-A16BC8A4
- **Follow-up dari Bug:** BUG-5EA17B35
- **Halaman / URL:** `/en/profile?tab=orders`
- **Catatan / Langkah:** [Follow-up dari BUG-5EA17B35] Flow error tambahan: tambahkan search product di keyword tag product
- **Flow Saat Error Tambahan:** tambahkan search product di keyword tag product
- **User Aktif:** yudriqul2nd@gmail.com (type: CUSTOMER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] GET /user/notifications/unread-count -> Network Error
  - [API_ERROR] POST /checkout/process -> 400 The selected payment method is not eligible for this voucher.
  - [API_ERROR] POST /checkout/calculate -> 400 This voucher is only valid on specific scheduled days.

---

12. ### [PERMINTAAN SKEMA BARU] konfirmasi masih standar

- **ID Catatan:** BUG-49884B50
- **Halaman / URL:** `/en/profile?tab=orders`
- **Catatan / Langkah:** perbaiki ui konfirmasi harusnya menggunakan komponen yang sudah ada
- **User Aktif:** yudriqul2nd@gmail.com (type: CUSTOMER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] GET /user/notifications/unread-count -> Network Error
  - [API_ERROR] POST /checkout/process -> 400 The selected payment method is not eligible for this voucher.
  - [API_ERROR] POST /checkout/calculate -> 400 This voucher is only valid on specific scheduled days.

---

13. ### [BUG HIGH] menggunakan vocher

- **ID Catatan:** BUG-1F5E91C8
- **Halaman / URL:** `/en/checkout`
- **Catatan / Langkah:** ada error padahal jika dicek syarat vocher metode pembayaran ini bisa digunakan dengan vocher
- **User Aktif:** yudriqul2nd@gmail.com (type: CUSTOMER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] POST /checkout/process -> 400 The selected payment method is not eligible for this voucher.
  - [API_ERROR] POST /checkout/calculate -> 400 This voucher is only valid on specific scheduled days.

---

14. ### [BUG HIGH] print cetak resi

- **ID Catatan:** BUG-B34FCCAB
- **Halaman / URL:** `/en/store?tab=orders`
- **Catatan / Langkah:** cetak resi tidak menggunakan tempalate tetpai tampilan window saat ini
- **User Aktif:** owner@tijarah.co (type: OWNER, roles: -)
- **Log Error Otomatis (API / Console):**
  - [API_ERROR] POST /store/hsis/sync-saldo -> 401 Request failed with status code 401
  - [CONSOLE_ERROR] An empty string ("") was passed to the %s attribute. This may cause the browser to download the whole page again over the network. To fix this, either do not render the element at all or pass null to %s instead of an empty string. src src
