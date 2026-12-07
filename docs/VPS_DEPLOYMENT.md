# Tijarah VPS Deployment Guide (`tijarah.qulls.my.id`)

Panduan memindahkan server development/staging **Tijarah** dari Vercel ke VPS Ubuntu (mengikuti topologi `qulls-porto`) dengan **Docker Compose + Nginx + Certbot SSL** dan database tetap di **Supabase Cloud**.

---

## 1. Topologi & Port Mapping

| Service | Domain | Nginx Upstream | Container Port | Host Binding |
| --- | --- | --- | --- | --- |
| **Front-End** (`tijarah-frontend`) | `https://tijarah.qulls.my.id` | `http://127.0.0.1:3001` | `3001` | `127.0.0.1:3001:3001` |
| **Back-End** (`tijarah-backend`) | `https://api-tijarah.qulls.my.id` | `http://127.0.0.1:5000` | `5000` | `127.0.0.1:5000:5000` |
| **Database** | Supabase Cloud | — | — | Koneksi outbound dari `tijarah-backend` |

> [!IMPORTANT]
> Port `3000` dan `4000` sudah dipakai oleh `qulls-porto`. Jangan ubah `FE_PORT=3001` dan `BE_PORT=5000` di VPS yang sama, dan pastikan port tetap di-bind ke `127.0.0.1` agar firewall UFW tidak ter-bypass oleh Docker.

---

## 2. Persiapan DNS
Tambahkan 2 A Record pada DNS `qulls.my.id` menuju IP VPS (`191.222.35.37`):
- `tijarah` → `191.222.35.37`
- `api-tijarah` → `191.222.35.37`

---

## 3. Setup di VPS (`/var/www/tijarah`)

1. **Clone / pull repository:**
   ```bash
   sudo mkdir -p /var/www/tijarah
   sudo chown -R $USER:$USER /var/www/tijarah
   git clone <REPO_URL> /var/www/tijarah
   cd /var/www/tijarah
   ```

2. **Siapkan Environment Variables:**
   ```bash
   cp .env.vps.example .env
   cp front-end/.env.vps.example front-end/.env
   ```
   Lalu isi `back-end/.env` dengan kredensial Supabase Cloud (`DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`), `JWT_SECRET`, `token_HNI`, Xendit, Biteship, dan SMTP, serta pastikan:
   ```env
   NODE_ENV=production
   FRONTEND_URL=https://tijarah.qulls.my.id
   BACKEND_URL=https://api-tijarah.qulls.my.id
   CORS_ORIGINS=https://tijarah.qulls.my.id
   ```

3. **Build & Jalankan Container:**
   ```bash
   docker compose up -d --build
   docker compose ps
   ```
   Pastikan `tijarah-backend` dan `tijarah-frontend` berstatus `healthy`.

---

## 4. Pasang Nginx & SSL (Certbot)

```bash
sudo cp /var/www/tijarah/deploy/nginx/tijarah.qulls.my.id.conf /etc/nginx/sites-available/tijarah.qulls.my.id
sudo ln -s /etc/nginx/sites-available/tijarah.qulls.my.id /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d tijarah.qulls.my.id -d api-tijarah.qulls.my.id
```

---

## 5. Verifikasi & Update Berkala

- Cek backend health: `curl https://api-tijarah.qulls.my.id/health`
- Cek frontend: `curl -I https://tijarah.qulls.my.id`
- Update deployment setelah `git pull`:
  ```bash
  cd /var/www/tijarah
  git pull
  docker compose up -d --build
  ```

---
Kembali ke [[00 - Index]] | Lihat juga [[Backend Summary & Ops]], [[Frontend Architecture]]
