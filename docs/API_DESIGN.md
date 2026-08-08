# WIPMS — API DESIGN

**Versi:** 1.0
**Status:** Design only — tidak ada endpoint yang diimplementasikan
**Requirement:** [`docs/PRD.md`](./PRD.md)
**Arsitektur:** [`ARCHITECTURE_DECISION.md`](./ARCHITECTURE_DECISION.md) §10

---

## 1. KONVENSI

**Base URL:** `/api/v1`

### Bentuk response

```jsonc
// sukses tunggal
{ "success": true, "data": { } }

// sukses list
{ "success": true, "data": [ ],
  "meta": { "page": 1, "per_page": 25, "total": 128, "total_pages": 6 } }

// gagal
{ "success": false,
  "error": { "code": "TICKET_ALREADY_CLAIMED",
             "message": "Ticket sudah diambil user lain.",
             "details": null } }
```

`message` selalu bahasa Indonesia dan ramah pengguna (PRD §46). Detail teknis masuk log, bukan response.

### Status code

| Code | Makna |
|---|---|
| 200 | berhasil |
| 201 | resource dibuat |
| 400 | payload/validasi salah |
| 401 | belum login / token invalid |
| 403 | login tapi tidak berhak |
| 404 | tidak ditemukan |
| **409** | konflik state — ticket sudah diambil, transisi tidak sah |
| 422 | aturan bisnis gagal |
| 429 | rate limit |
| 500 | kesalahan server |

### Konvensi umum

- Semua list **wajib paginated**: `?page=1&per_page=25`. Tidak ada endpoint yang mengembalikan seluruh tabel.
- Sort: `?sort=created_at&order=desc`
- Aksi domain sebagai sub-resource (`POST /tickets/:id/claim`), bukan `PUT` dengan status mentah.
- Semua endpoint kecuali login/refresh/health butuh `Authorization: Bearer <token>`.
- Kolom `permission` di tabel berikut adalah yang di-enforce **backend** — bukan sekadar disembunyikan di UI.

---

## 2. AUTH

| Method | Endpoint | Auth | Permission | Tujuan |
|---|---|---|---|---|
| POST | `/auth/login` | — | — | email+password → token |
| POST | `/auth/refresh` | refresh token | — | perpanjang access token |
| POST | `/auth/logout` | JWT | — | cabut refresh token, catat audit |
| GET | `/auth/me` | JWT | — | profil + role + daftar permission |
| POST | `/auth/change-password` | JWT | — | ganti password sendiri |
| POST | `/auth/forgot-password` | — | — | kirim token reset (PRD Phase 1) |
| POST | `/auth/reset-password` | token reset | — | set password baru |

**Catatan desain:**

- Login perlu rate limit **terpisah dan jauh lebih ketat** dari limit global (mis. 5 percobaan / 15 menit per IP+email).
- Response login tidak boleh membedakan "email tidak ada" dan "password salah" — cukup satu pesan generik.
- `/auth/me` adalah sumber kebenaran permission untuk UI. Frontend tidak boleh menyimpulkan hak dari nama role.
- Logout harus benar-benar mencabut refresh token, bukan hanya menghapus token di client.

**Belum ada sekarang:** refresh, logout server-side, forgot/reset password, change password.

---

## 3. USERS (PRD §9)

| Method | Endpoint | Permission | Tujuan |
|---|---|---|---|
| GET | `/users` | `user:manage` | daftar user (filter role, warehouse, aktif) |
| GET | `/users/:id` | `user:manage` | detail |
| POST | `/users` | `user:manage` | buat user |
| PATCH | `/users/:id` | `user:manage` | ubah profil/role/penempatan |
| PATCH | `/users/:id/status` | `user:manage` | aktif/nonaktif |
| POST | `/users/:id/reset-password` | `user:manage` | admin reset |
| GET | `/users/lookup` | `ticket:assign` | daftar ringkas untuk dropdown assign |

**Catatan:** user **tidak pernah dihapus**, hanya dinonaktifkan — ticket historis harus tetap punya PIC valid. `/users/lookup` sengaja dipisah agar Leader bisa meng-assign tanpa diberi `user:manage`.

**Belum ada sekarang:** seluruh modul ini.

---

## 4. ROLES & PERMISSIONS (PRD §10)

| Method | Endpoint | Permission | Tujuan |
|---|---|---|---|
| GET | `/roles` | `config:permission` | daftar role |
| GET | `/roles/:id` | `config:permission` | detail + permission-nya |
| POST | `/roles` | `config:permission` | buat role kustom |
| PATCH | `/roles/:id` | `config:permission` | ubah label/deskripsi |
| PUT | `/roles/:id/permissions` | `config:permission` | **set ulang** permission role |
| GET | `/permissions` | `config:permission` | katalog 23+ permission |

**Catatan penting:** `PUT /roles/:id/permissions` **wajib meng-invalidate cache permission**. Kelemahan yang ada sekarang: cache in-memory tidak pernah dibersihkan, sehingga pencabutan hak tidak berlaku sampai server restart.

Role dengan `is_system = true` tidak boleh dihapus.

**Belum ada sekarang:** seluruh modul ini.

---

## 5. TICKETS (PRD §14–§18)

| Method | Endpoint | Permission | Tujuan |
|---|---|---|---|
| GET | `/tickets` | `ticket:view_own` / `view_all` | list + filter + pagination |
| GET | `/tickets/:id` | `ticket:view_own` / `view_all` | detail lengkap |
| POST | `/tickets` | `ticket:create` | buat ticket |
| PATCH | `/tickets/:id` | `ticket:update` | ubah field (**bukan status**) |
| DELETE | `/tickets/:id` | `ticket:delete` | soft delete |
| GET | `/tickets/my-tasks` | `ticket:claim` | tugas saya (PRD §40) |
| GET | `/tickets/available` | `ticket:claim` | ticket OPEN yang bisa diambil |
| GET | `/tickets/:id/timeline` | `ticket:view_own` | riwayat aktivitas (PRD §27) |
| GET | `/tickets/overdue` | `ticket:view_all` | ticket lewat SLA (PRD §30) |

### Filter `/tickets`

`status`, `priority`, `task_type`, `warehouse`, `area`, `assigned_to`, `reporter`, `date_from`, `date_to`, `is_overdue`, `q` (cari di nomor/judul/deskripsi).

### Payload create

```jsonc
{ "title": "...", "description": "...", "warehouse_id": 1, "area_id": 3,
  "task_type_id": 5, "custom_task_name": null,
  "priority_id": 2, "quantity": 25, "unit": "BIN" }
```

**Yang ditentukan server, bukan client:** `ticket_no`, `status_id` (selalu OPEN), `reporter_id` (dari token), `sla_minutes` dan `sla_target_at` (hasil resolusi `sla_rules`), semua timestamp.

**Kelemahan yang harus diperbaiki:** saat ini `sla_minutes` diterima mentah dari client — artinya pengguna bisa menentukan SLA-nya sendiri. Ini bertentangan dengan PRD §29 yang mensyaratkan SLA berasal dari konfigurasi.

`quantity` wajib bila `task_types.requires_quantity = true`. `custom_task_name` wajib bila task type "Lainnya" (PRD §16).

### Catatan penting pada `PATCH /tickets/:id`

Endpoint ini **tidak boleh menerima `status_id`**. Perubahan status hanya lewat endpoint workflow di §6. Bentuk sekarang menerima `status_id` bebas tanpa validasi transisi — dan pengujian mengonfirmasi lompatan OPEN→DONE langsung diterima, melanggar PRD §19.

### Dua endpoint yang rusak sekarang

- `GET /api/tickets/:id` **tidak ada**, padahal halaman Ticket Detail memanggilnya. Halaman itu selalu gagal memuat.
- `/api/dashboard` **terdaftar dua kali**; handler pertama sebenarnya berisi logika ticket-detail yang salah tempat. Karena Express memakai handler pertama yang cocok, dashboard tidak mengembalikan data yang benar.

---

## 6. TICKET WORKFLOW (PRD §19–§23)

| Method | Endpoint | Permission | Transisi |
|---|---|---|---|
| POST | `/tickets/:id/claim` | `ticket:claim` | OPEN → PROCESS |
| POST | `/tickets/:id/assign` | `ticket:assign` | OPEN → PROCESS (ditugaskan) |
| POST | `/tickets/:id/reassign` | `ticket:reassign` | ganti PIC |
| POST | `/tickets/:id/complete` | `ticket:complete` | PROCESS → DONE |

### `POST /tickets/:id/claim` — endpoint paling kritis

Urutan wajib (PRD §45):

```
1. Validasi permission        → 403
2. Ticket ada?                → 404
3. Status OPEN?               → 409 "Ticket tidak dalam status Open."
4. KLAIM ATOMIK               → 409 "Ticket sudah diambil user lain."
5. Catat ticket_history
6. Catat audit_log
7. Kirim notifikasi
8. Kembalikan ticket terbaru
```

Langkah 4 **harus satu pernyataan dengan penjaga**, bukan cek-lalu-tulis:

```
UPDATE tickets
   SET assigned_to = :user, status_id = :process,
       claimed_at = :now, started_at = :now
 WHERE id = :id AND assigned_to IS NULL
```

Periksa jumlah baris terpengaruh: `1` = berhasil, `0` = sudah diambil orang lain.

Ini bukan preferensi gaya. Pengujian pada salinan database membuktikan pola cek-lalu-tulis yang dipakai sekarang membiarkan PIC kedua **menimpa** PIC pertama tanpa error, sementara pola berpenjaga menolak percobaan kedua dengan benar (baris terpengaruh 1 lalu 0). Ini syarat langsung PRD §21 dan kriteria penerimaan PRD §54 *"Staff kedua tidak dapat mengambil ticket yang sama."*

### `POST /tickets/:id/complete`

```jsonc
{ "quantity": 25, "note": "opsional" }   // quantity boleh dikoreksi saat selesai
```

Urutan:

```
1. Validasi permission        → 403
2. Pemanggil adalah PIC?      → 403 (cegah IDOR)
3. Status PROCESS?            → 409
4. Set completed_at, status DONE
5. Hitung durasi DI SERVICE   ← bukan di dalam SQL
6. Tentukan is_within_sla
7. Buat productivity_transaction
8. Catat history + audit
9. Kirim notifikasi
```

**Langkah 5 penting.** Menghitung durasi di dalam `UPDATE` yang sama tidak bekerja — SQL membaca nilai lama, sehingga hasilnya selalu kosong. Pada data sekarang, seluruh 6 ticket punya durasi NULL meski ada yang waktu mulai dan selesainya lengkap. Akibat berantainya: rata-rata waktu penyelesaian di dashboard selalu 0, dan bonus/penalti SLA tidak pernah aktif.

**Timer (PRD §22)** dihitung dari `started_at` yang tersimpan di database, bukan dari state di browser. Refresh atau tutup browser tidak boleh mengubah durasi.

---

## 7. COMMENTS (PRD §26)

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/tickets/:id/comments` | `ticket:view_own` |
| POST | `/tickets/:id/comments` | `ticket:comment` |
| PATCH | `/comments/:id` | pemilik komentar |
| DELETE | `/comments/:id` | pemilik / `ticket:update` |

Komentar memicu notifikasi ke PIC, reporter, dan pengguna yang di-mention.

---

## 8. ATTACHMENTS (PRD §25)

| Method | Endpoint | Permission | Tujuan |
|---|---|---|---|
| POST | `/tickets/:id/attachments` | `ticket:upload` | unggah bukti (multipart) |
| GET | `/tickets/:id/attachments` | `ticket:view_own` | daftar |
| GET | `/attachments/:id/download` | `ticket:view_own` | unduh **ber-otorisasi** |
| DELETE | `/attachments/:id` | pengunggah / `ticket:update` | soft delete |

**Syarat keamanan (semua wajib):**

- Batas ukuran per file dan per request
- Allowlist MIME **dan** verifikasi magic byte — jangan percaya `Content-Type` dari client
- Nama file di-generate server; nama asli hanya disimpan untuk tampilan
- Simpan di luar web root — **tidak boleh** disajikan sebagai static file
- Unduhan lewat endpoint yang memeriksa hak akses terhadap ticket induknya (cegah IDOR)

**Status sekarang:** `multer` sudah terpasang dan direktori upload sudah dibuat, tetapi **tidak ada satu pun endpoint upload**. Fitur attachment praktis belum ada meski PRD §25 memintanya.

---

## 9. PRODUCTIVITY (PRD §33)

| Method | Endpoint | Permission | Tujuan |
|---|---|---|---|
| GET | `/productivity/me` | `productivity:view_own` | produktivitas sendiri |
| GET | `/productivity/summary` | `productivity:view_team` | ringkasan per user/periode |
| GET | `/productivity/transactions` | `productivity:view_own` | rincian transaksi (dapat ditelusuri) |
| GET | `/productivity/rules` | `master:view` | daftar aturan |
| POST | `/productivity/rules` | `productivity:configure` | buat **versi baru** |
| PATCH | `/productivity/rules/:id` | `productivity:configure` | ubah masa berlaku/status |
| POST | `/productivity/recalculate` | `productivity:recompute` | hitung ulang rentang periode |

**Catatan desain:**

- Mengubah bobot berarti **membuat versi baru** dengan `effective_from`, bukan menimpa baris lama. Ini yang menjaga hasil historis tetap dapat dijelaskan.
- `/productivity/transactions` harus menyertakan `calculation_note` agar staff bisa melihat *kenapa* poinnya sekian — bukan hanya angka.
- `/productivity/recalculate` adalah operasi berat: jalankan asinkron, catat di audit, dan buat idempoten.

**Belum ada sekarang:** seluruh modul ini. Tabel pendukungnya pun belum ada.

---

## 10. KPI (PRD §34, §35)

| Method | Endpoint | Permission | Tujuan |
|---|---|---|---|
| GET | `/kpi/me` | `kpi:view_own` | KPI sendiri (PRD §40) |
| GET | `/kpi/team` | `kpi:view_team` | KPI tim |
| GET | `/kpi/results` | `kpi:view_all` | seluruh hasil + filter |
| GET | `/kpi/leaderboard` | `kpi:view_team` | ranking (PRD §35) |
| GET | `/kpi/rules` | `master:view` | daftar aturan KPI |
| POST | `/kpi/rules` | `kpi:configure` | buat versi baru |
| PATCH | `/kpi/rules/:id` | `kpi:configure` | ubah |
| POST | `/kpi/recalculate` | `kpi:configure` | hitung ulang |

`/kpi/leaderboard` menerima `period_type` (daily/weekly/monthly/yearly) dan `metric` (points, tickets_completed, avg_completion_time, kpi_achievement, sla_achievement) sesuai PRD §35.

---

## 11. DASHBOARD (PRD §39, §40)

| Method | Endpoint | Permission | Tujuan |
|---|---|---|---|
| GET | `/dashboard/operational` | `dashboard:view` | kartu ringkasan |
| GET | `/dashboard/personal` | `dashboard:view` | dashboard staff (PRD §40) |
| GET | `/dashboard/team` | `dashboard:team` | dashboard tim |
| GET | `/dashboard/charts/ticket-trend` | `dashboard:view` | tren ticket |
| GET | `/dashboard/charts/productivity-trend` | `dashboard:productivity` | tren produktivitas |
| GET | `/dashboard/charts/task-distribution` | `dashboard:view` | distribusi task type |
| GET | `/dashboard/charts/sla-performance` | `dashboard:view` | performa SLA |

Dipisah per chart agar tiap panel bisa dimuat dan di-cache sendiri — satu endpoint gemuk membuat seluruh dashboard menunggu bagian paling lambat.

---

## 12. MASTER DATA (PRD §32)

Pola seragam untuk: `warehouses`, `areas`, `zones`, `racks`, `bins`, `items`, `departments`, `task-types`, `priorities`, `statuses`, `sla-rules`, `report-types`.

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/master-data/{resource}` | `master:view` |
| GET | `/master-data/{resource}/:id` | `master:view` |
| POST | `/master-data/{resource}` | `master:manage` |
| PATCH | `/master-data/{resource}/:id` | `master:manage` |
| PATCH | `/master-data/{resource}/:id/status` | `master:manage` | aktif/nonaktif |

**Aturan:** master data **tidak pernah dihapus keras** — hanya dinonaktifkan, agar referensi historis tidak putus.

Endpoint bertingkat untuk dropdown: `/master-data/areas?warehouse_id=1`, `/master-data/zones?area_id=3`, dst.

**Status sekarang:** hanya tersedia GET (task-types, priorities, statuses, warehouses, areas, report-types). Tidak ada satu pun operasi tulis — Master Data belum dapat dikelola dari aplikasi, padahal PRD §32 dan Phase 4 memintanya.

⚠️ Tabel `areas` saat ini **kosong**, sementara frontend mengirim `area_id` tetap. Foreign key menolak, dan pembuatan ticket lewat form gagal. Seeding master data lokasi adalah prasyarat sebelum modul ticket bisa dipakai sungguhan.

---

## 13. DAILY REPORTS (PRD §36)

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/daily-reports` | `report:view` |
| GET | `/daily-reports/:id` | `report:view` |
| POST | `/daily-reports` | `report:view` |
| PATCH | `/daily-reports/:id` | pemilik (status DRAFT) |
| POST | `/daily-reports/:id/submit` | pemilik |
| POST | `/daily-reports/:id/approve` | `report:view` + leader |
| POST | `/daily-reports/:id/items` | pemilik |
| DELETE | `/daily-report-items/:id` | pemilik |

Saat report disetujui, setiap item menghasilkan `productivity_transaction` — sesuai PRD §36 yang mensyaratkan daily report dapat menghasilkan produktivitas.

**Catatan:** endpoint daily report yang ada sekarang memakai permission `report:view` untuk operasi **tulis**. Ini keliru secara semantik — membaca dan menulis tidak boleh berbagi permission yang sama.

---

## 14. REPORTS (PRD §37)

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/reports/tickets` | `report:view` |
| GET | `/reports/productivity` | `report:view` |
| GET | `/reports/kpi` | `report:view` |
| GET | `/reports/sla` | `report:view` |
| GET | `/reports/user-performance` | `report:view` |
| GET | `/reports/warehouse-performance` | `report:view` |
| GET | `/reports/cycle-count` | `report:view` |
| GET | `/reports/mark-out` | `report:view` |
| GET | `/reports/relocation` | `report:view` |
| GET | `/reports/stock-opname` | `report:view` |
| GET | `/reports/adjustment` | `report:view` |
| GET | `/reports/audit` | `audit:view` |

**Kontrak filter bersama** untuk semua report (PRD §37): `date_from`, `date_to`, `warehouse_id`, `area_id`, `user_id`, `task_type_id`, `status_id`, `priority_id`, `page`, `per_page`.

Satu bentuk filter dipakai seluruh report agar perilaku konsisten dan bisa diuji sekali.

---

## 15. EXCEL CENTER (PRD §38)

### Import — bertingkat, tidak boleh langsung tulis

| Method | Endpoint | Permission | Tahap |
|---|---|---|---|
| GET | `/import/templates/:type` | `import:execute` | unduh template |
| POST | `/import/upload` | `import:execute` | unggah → buat job |
| GET | `/import/jobs/:id/preview` | `import:execute` | pratinjau hasil validasi |
| GET | `/import/jobs/:id/errors` | `import:execute` | laporan error per baris |
| POST | `/import/jobs/:id/confirm` | `import:execute` | eksekusi impor |
| GET | `/import/jobs` | `import:view_history` | riwayat |

Alur wajib: **template → upload → validasi → preview → error report → confirm → history**. Tidak ada jalur pintas yang menulis tanpa preview.

### Export

| Method | Endpoint | Permission |
|---|---|---|
| POST | `/export/{type}` | `export:execute` |
| GET | `/export/jobs/:id` | `export:execute` |
| GET | `/export/jobs/:id/download` | `export:execute` |

Export besar berjalan sebagai job asinkron. Export harus memakai **query yang sama** dengan report layarnya, supaya angkanya tidak pernah berbeda.

**Status sekarang:** ada export CSV untuk tickets/productivity/kpi secara sinkron. Import belum ada sama sekali.

---

## 16. NOTIFICATIONS (PRD §31)

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/notifications` | JWT |
| GET | `/notifications/unread-count` | JWT |
| POST | `/notifications/:id/read` | JWT (pemilik) |
| POST | `/notifications/read-all` | JWT |

Event: ticket dibuat, ditugaskan, diambil, dikomentari, selesai, terlambat.

Channel `IN_APP` dulu; struktur sudah menyiapkan Email/Push/Telegram tanpa perlu ubah kontrak.

---

## 17. AUDIT & SYSTEM

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/audit-logs` | `audit:view` |
| GET | `/settings` | `config:system` |
| PATCH | `/settings/:key` | `config:system` |
| GET | `/health` | — |

`/health` tetap publik dan tidak boleh membocorkan versi, path, atau detail internal.

---

## 18. RINGKASAN STATUS

| Modul | Endpoint ada | Kondisi |
|---|---|---|
| Auth | 2 dari 7 | login & me saja |
| Users | 0 | belum ada |
| Roles/Permissions | 0 | belum ada |
| Tickets | 5 | detail hilang, PATCH tanpa validasi transisi |
| Workflow | 3 | claim rawan balapan, durasi tidak tersimpan |
| Comments | 2 | jalan |
| Attachments | 0 | belum ada meski multer terpasang |
| Productivity | 0 | belum ada |
| KPI | 3 | ada, tapi melompati lapisan produktivitas |
| Dashboard | 1 | terdaftar ganda, handler tertukar |
| Master Data | 6 | read-only |
| Daily Reports | 2 | permission tulis keliru |
| Reports | 0 | belum ada |
| Excel | 1 | export CSV saja |
| Notifications | 2 | jalan |
| Audit | 0 | tercatat tapi tidak bisa dibaca |

---

## 19. URUTAN IMPLEMENTASI YANG DISARANKAN

Mengikuti prinsip PRD §58 — **benar dulu, baru banyak**.

| Tahap | Isi |
|---|---|
| **A** | Perbaiki yang rusak: `GET /tickets/:id`, duplikasi `/dashboard`, klaim atomik, penyimpanan durasi |
| **B** | Fondasi: bentuk response seragam, error handler terpusat, validasi input, pagination |
| **C** | Auth lengkap: refresh, logout, forgot/reset password, invalidasi cache permission |
| **D** | Master data tulis + seed lokasi (prasyarat pembuatan ticket) |
| **E** | Attachment (PRD §25) |
| **F** | Productivity engine (butuh `tickets.quantity` lebih dulu) |
| **G** | KPI di atas produktivitas |
| **H** | Report center |
| **I** | Excel import/export |
| **J** | Users & roles management |

Tahap A dan B tidak menambah fitur apa pun yang terlihat pengguna, tetapi tanpa keduanya setiap fitur berikutnya dibangun di atas fondasi yang salah.