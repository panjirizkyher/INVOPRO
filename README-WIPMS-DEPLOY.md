# Guardian Inventory WIPMS Deployment Guide

## Struktur proyek
- `backend/` - server Express.js dengan SQLite
- `frontend/` - React + Vite web app dengan PWA dan Capacitor Android
- `frontend/android/` - project Android native untuk menghasilkan APK

## Menjalankan development
### Backend
1. Buka terminal di `C:\Users\USER\wipms\backend`
2. Jalankan `npm.cmd install` jika belum
3. Jalankan `node src/server.js`

### Frontend
1. Buka terminal di `C:\Users\USER\wipms\frontend`
2. Jalankan `npm.cmd install`
3. Jalankan `npm.cmd run dev`
4. Jika menggunakan backend terpisah, tambahkan file `frontend/.env` dengan:
   - `VITE_API_URL=https://guardianinventory.my.id/api`

## Deployment Web ke domain `guardianinventory.my.id`
### Opsi 1: Deploy fullstack di satu server
1. Build frontend:
   - `npm.cmd run build`
2. Pastikan backend `server.js` telah dikonfigurasi untuk serve static dari `../frontend/dist`
3. Jalankan backend:
   - `node src/server.js`
4. Siapkan reverse proxy / web server pada domain:
   - `guardianinventory.my.id` -> `http://127.0.0.1:4000`

### Opsi 2: Deploy frontend terpisah
1. Build frontend: `npm.cmd run build`
2. Deploy folder `frontend/dist` ke hosting static
3. Jika backend terpisah, set `VITE_API_URL` saat build ke `https://guardianinventory.my.id/api`

## Menyiapkan APK Android
1. Pastikan build frontend terbaru:
   - `npm.cmd run build`
2. Salin ke Android project:
   - `npx.cmd cap copy android`
3. Buka project Android dengan Android Studio:
   - `npx.cmd cap open android`
4. Pastikan `JAVA_HOME` sudah ter-set jika ingin build Android langsung dari command line.
5. Di Android Studio, jalankan `Build > Build Bundle(s) / APK(s) > Build APK(s)`

## Konfigurasi domain dan API
- Untuk penggunaan produksi di satu domain, gunakan `https://guardianinventory.my.id`
- Pastikan `API_URL` di `frontend/src/constants/theme.ts` diatur ke environment variable:
  - `VITE_API_URL=https://guardianinventory.my.id/api`
- Atau gunakan default `'/api'` jika backend dan frontend dilayani dari domain yang sama.

## File penting
- `frontend/index.html` - meta tag dan manifest
- `frontend/manifest.json` - PWA manifest
- `frontend/capacitor.config.json` - konfigurasi Capacitor Android
- `backend/src/server.js` - backend Express dan static file serving
- `frontend/src/constants/theme.ts` - base API URL

## Catatan
- Backend saat ini menggunakan SQLite; untuk produksi, pertimbangkan migrasi ke PostgreSQL / MySQL.
- Pastikan domain `guardianinventory.my.id` mengarah ke server yang menjalankan backend.
- Untuk SSL, gunakan HTTPS via Nginx / reverse proxy.
