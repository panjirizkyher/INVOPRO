# WIPMS — DATABASE DESIGN

**Versi:** 1.0
**Status:** Design only — tidak ada migration SQL, tidak ada perubahan database
**Requirement:** [`docs/PRD.md`](./PRD.md) §41, §42
**Arsitektur:** [`ARCHITECTURE_DECISION.md`](./ARCHITECTURE_DECISION.md)

> Dokumen ini merancang **domain model**. Tipe ditulis netral-dialek; pemetaan konkret SQLite↔PostgreSQL ada di §12.

---

## 1. PRINSIP DESAIN

1. **Fakta operasional terpisah dari hasil hitungan** (PRD §42). Ticket adalah fakta. Poin adalah turunan.
2. **Nol nilai bisnis hardcoded.** Bobot, SLA, prioritas, target — semua baris database.
3. **Sejarah tidak boleh ditulis ulang.** Perubahan aturan berlaku ke depan; hasil lama tetap dapat dijelaskan.
4. **Setiap perubahan penting terekam** (PRD §28).
5. **Portabel.** Tidak bergantung fitur khusus SQLite.
6. **Soft delete untuk master data.** Referensi historis tidak boleh putus saat master dinonaktifkan.

### Konvensi

| Aturan | Bentuk |
|---|---|
| Nama tabel | jamak, snake_case |
| Primary key | `id` |
| Foreign key | `<entitas_tunggal>_id` |
| Timestamp | `created_at`, `updated_at` — **UTC**, ditampilkan sebagai WIB |
| Boolean | `is_*` |
| Soft delete | `is_active` (master), `deleted_at` (transaksional) |
| Jejak | `created_by`, `updated_by` |

---

## 2. PETA ENTITAS

```
IDENTITAS & AKSES        LOKASI (hierarki)         KATALOG
─────────────────        ─────────────────         ───────
users                    warehouses                items
roles                      └ areas                 task_types
permissions                    └ zones             priorities
role_permissions                   └ racks         statuses
                                       └ bins      departments

OPERASIONAL (fakta)                    KONFIGURASI
───────────────────                    ───────────
tickets                                sla_rules
 ├ ticket_history                      productivity_rules
 ├ ticket_comments                     kpi_rules
 └ ticket_attachments                  settings
daily_reports
 └ daily_report_items                  SISTEM
                                       ──────
TURUNAN (hasil hitung)                 notifications
──────────────────────                 audit_logs
productivity_transactions              import_jobs
kpi_results                             └ import_errors
```

---

## 3. ERD SEDERHANA

```
roles ──< role_permissions >── permissions
  │
  └──< users
         │
         ├──< tickets (reporter_id)
         ├──< tickets (assigned_to)          ← PIC
         ├──< productivity_transactions
         ├──< kpi_results
         ├──< daily_reports
         ├──< notifications
         └──< audit_logs

warehouses
  └──< areas
        └──< zones
              └──< racks
                    └──< bins

task_types ──< tickets
priorities ──< tickets ──< sla_rules (via priority)
statuses   ──< tickets

tickets
  ├──< ticket_history        (timeline §27)
  ├──< ticket_comments
  │      └──< ticket_attachments  (attachment pada komentar)
  ├──< ticket_attachments    (attachment pada ticket)
  └──< productivity_transactions

task_types ──< productivity_rules ──< productivity_transactions
                                              │
                                              └──► kpi_results
kpi_rules ──────────────────────────────────────────┘

daily_reports
  └──< daily_report_items ──< productivity_transactions

import_jobs
  └──< import_errors
```

### Rantai produktivitas (inti PRD §2)

```
FAKTA                  ATURAN                     TURUNAN
tickets.quantity  ×  productivity_rules  =  productivity_transactions
   (25 BIN)          (1 BIN = 1 point)          (25 points)
                                                      │
                                            agregasi per periode
                                                      ▼
                                              kpi_results
                                     (actual 575 / target 500 = 115%)
```

---

## 4. IDENTITAS & AKSES

### `users`

Analisis: sudah ada, struktur sehat. Kekurangan pada jejak audit dan pemulihan akun.

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| email | string | UNIQUE, NOT NULL |
| username | string | UNIQUE, nullable |
| password_hash | string | bcrypt, NOT NULL |
| full_name | string | NOT NULL |
| role_id | FK roles | NOT NULL |
| department_id | FK departments | nullable |
| warehouse_id | FK warehouses | nullable — penempatan default |
| is_active | boolean | default true |
| last_login_at | timestamp | **baru** |
| password_changed_at | timestamp | **baru** |
| token_version | int | **baru** — dinaikkan untuk mencabut semua token |
| created_at / updated_at | timestamp | |

**Index:** `email` (unique), `username` (unique), `role_id`, `is_active`.

**Catatan:**
- `token_version` menjawab kelemahan "token tidak bisa dicabut".
- Jangan hapus user — nonaktifkan. Ticket historis harus tetap punya PIC yang valid.
- Jika kelak pindah ke Supabase Auth, `id` perlu jadi UUID. Selama JWT sendiri, integer tetap.

### `roles`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| name | string | UNIQUE — `warehouse_user`, `inventory_staff`, `leader`, `supervisor`, `admin`, `super_user` |
| label | string | tampilan |
| description | text | |
| is_system | boolean | **baru** — role sistem tidak boleh dihapus |
| created_at / updated_at | timestamp | |

Enam role sudah cocok dengan PRD §5–§10. Tidak perlu ditambah.

### `permissions`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| code | string | UNIQUE — format `domain:action` |
| label | string | |
| module | string | **baru** — pengelompokan untuk UI admin |

**23 permission existing** (dipertahankan):

```
ticket:      create · view_own · view_all · claim · update ·
             complete · upload · assign · comment
kpi:         view_own · view_team · view_all · configure
dashboard:   view · team · productivity
report:      view · export
master:      view · manage
config:      system · permission
user:        manage
```

**Usulan tambahan** untuk modul yang belum ada:

```
productivity: view_own · view_team · view_all · configure · recompute
ticket:       reassign · delete
import:       execute · view_history
export:       execute
audit:        view
notification: manage
```

### `role_permissions`

| Kolom | Tipe |
|---|---|
| role_id | FK roles, ON DELETE CASCADE |
| permission_id | FK permissions, ON DELETE CASCADE |

PK gabungan `(role_id, permission_id)`. Struktur ini sudah benar — jangan diubah.

---

## 5. LOKASI (HIERARKI)

Lima level: `warehouses → areas → zones → racks → bins`.

Pola kolom yang sama untuk kelimanya:

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| `<parent>_id` | FK | NOT NULL kecuali warehouses |
| name | string | NOT NULL |
| code | string | kode pendek |
| is_active | boolean | default true |
| created_at / updated_at | timestamp | |

Spesifik per level:

- **warehouses** — tanpa parent; tambah `location`, `timezone` (default `Asia/Jakarta`)
- **areas** — `warehouse_id`; UNIQUE `(warehouse_id, code)`
- **zones** — `area_id`
- **racks** — `zone_id`
- **bins** — `rack_id`; tambah `bin_code` (UNIQUE per rack), `capacity`, `status`

**Temuan audit yang harus diperhatikan:** tabel `areas` **kosong (0 baris)**, sementara frontend mengirim `area_id: 1` hardcoded. Foreign key menolak insert tersebut — dan ini terverifikasi menyebabkan Create Ticket gagal. Seed master data lokasi adalah prasyarat, bukan pelengkap.

### `items`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| sku | string | UNIQUE |
| name | string | NOT NULL |
| uom | string | satuan |
| category | string | |
| is_active | boolean | |

### `departments`

`id`, `name` (UNIQUE), `code`, `is_active`. Sudah ada 5 baris.

---

## 6. KATALOG / MASTER TRANSAKSI

### `task_types` (PRD §16)

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| name | string | UNIQUE, NOT NULL |
| code | string | **baru** — kunci stabil, aman dipakai kode |
| category | string | |
| default_unit | string | **baru** — `BIN`, `lokasi`, `item`, `dokumen` |
| requires_quantity | boolean | **baru** — Cycle Count ya, "Lainnya" tidak |
| allows_custom_name | boolean | **baru** — true hanya untuk "Lainnya" (PRD §16) |
| is_active | boolean | |
| display_order | int | |

11 task type sudah ter-seed sesuai PRD. `default_unit` penting karena menentukan makna `quantity`.

> `default_weight` yang ada sekarang di tabel ini **harus dipindahkan** ke `productivity_rules`. Bobot bukan properti master data — ia aturan yang bisa berubah dan berversi.

### `priorities` (PRD §17)

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| name | string | UNIQUE — LOW/MEDIUM/HIGH/CRITICAL |
| level | int | urutan |
| color | string | hex untuk UI |
| is_active | boolean | |

### `statuses` (PRD §19)

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| code | string | UNIQUE — `OPEN`, `PROCESS`, `DONE` |
| name | string | |
| order_seq | int | |
| is_terminal | boolean | **baru** — true untuk DONE |

**Perbedaan dengan kondisi sekarang:** database berisi 4 status (`Open`, `Claimed`, `Process`, `Done`) dan `order_seq` semuanya NULL. PRD §19 hanya mengenal 3. `Claimed` sebaiknya dilebur ke `PROCESS` — claim adalah *transisi*, bukan *state*. Waktu claim tetap terekam di `claimed_at` dan di `ticket_history`.

### `allowed_transitions` — **tabel baru**

Menjawab PRD §19 *"tidak boleh lompat status sembarangan"*.

| Kolom | Tipe |
|---|---|
| id | PK |
| from_status_id | FK statuses (nullable = state awal) |
| to_status_id | FK statuses |
| required_permission | string |
| is_active | boolean |

Isi:

| from | to | permission |
|---|---|---|
| (null) | OPEN | `ticket:create` |
| OPEN | PROCESS | `ticket:claim` |
| PROCESS | DONE | `ticket:complete` |

Tanpa tabel ini, `PUT /tickets/:id` menerima `status_id` apa pun — dan audit membuktikan lompatan OPEN→DONE langsung berhasil.

### `sla_rules` (PRD §29)

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| priority_id | FK priorities | **kunci utama SLA** |
| task_type_id | FK task_types | nullable — override spesifik |
| duration_minutes | int | NOT NULL |
| effective_from | timestamp | |
| effective_to | timestamp | nullable |
| is_active | boolean | |
| created_by / updated_by | FK users | |

Default PRD: LOW 240 · MEDIUM 120 · HIGH 60 · CRITICAL 30.

**Perbedaan penting:** `sla_config` yang ada sekarang di-key ke `task_type_id`. PRD §29 mendefinisikan SLA **per priority**. Model harus dibalik, dengan task_type sebagai override opsional.

**Resolusi SLA:** cari kecocokan `(priority + task_type)` → jika tidak ada, `(priority)` → jika tidak ada, default sistem. SLA **dihitung server**, tidak pernah diterima dari client.

---

## 7. TICKETS — INTI OPERASIONAL

### `tickets`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| ticket_no | string | UNIQUE — `WIP-YYYYMMDD-0001` (PRD §18) |
| title | string | **baru** — PRD §15 mensyaratkan |
| description | text | |
| reporter_id | FK users | NOT NULL |
| assigned_to | FK users | nullable — **PIC**, satu saja (PRD §21) |
| department_id | FK departments | |
| warehouse_id | FK warehouses | NOT NULL |
| area_id | FK areas | |
| task_type_id | FK task_types | NOT NULL |
| custom_task_name | string | diisi bila task type = "Lainnya" |
| priority_id | FK priorities | NOT NULL |
| status_id | FK statuses | NOT NULL |
| **quantity** | decimal | **BARU — kritis (PRD §24)** |
| **unit** | string | **BARU** — diambil dari `task_types.default_unit` |
| sla_minutes | int | hasil resolusi server, disimpan sebagai snapshot |
| sla_target_at | timestamp | `created_at + sla_minutes` |
| claimed_at | timestamp | saat diambil |
| started_at | timestamp | mulai timer (PRD §22) |
| completed_at | timestamp | selesai (PRD §23) |
| processing_duration_seconds | int | `completed_at − started_at` |
| is_overdue | boolean | turunan (PRD §30) |
| created_at / updated_at | timestamp | |
| created_by / updated_by | FK users | |

**Index:** `ticket_no` (unique), `status_id`, `assigned_to`, `reporter_id`, `warehouse_id`, `task_type_id`, `priority_id`, `created_at`, `sla_target_at`, gabungan `(status_id, assigned_to)` dan `(warehouse_id, status_id, created_at)`.

> Saat ini tabel `tickets` **tidak punya satu pun index buatan** — hanya autoindex dari UNIQUE. Pada volume kecil tidak terasa; pada ribuan baris akan terasa.

### Empat hal yang harus benar pada tabel ini

**1. `quantity` wajib ada.** Tanpa ini PRD §24 mustahil: "Cycle Count 100 lokasi" dan "20 lokasi" tidak terbedakan. Ini bukan penambahan kosmetik — ini prasyarat seluruh productivity engine.

**2. Nomor ticket harus `WIP-YYYYMMDD-0001`.** Yang ada sekarang `TKT-202608-0001` — prefix salah, dan periodenya bulanan bukan harian.

Cara menghasilkannya juga bermasalah: `COUNT(*) + 1` rawan tabrakan saat dua ticket dibuat bersamaan. Yang aman: tabel penghitung per tanggal yang di-increment dalam transaksi yang sama, atau sequence. UNIQUE constraint menyelamatkan dari duplikat, tapi caranya berupa error — bukan penanganan yang baik.

**3. Klaim harus atomik.** Pola `SELECT` lalu `UPDATE` punya celah di antaranya. Audit membuktikan: dua penulisan berurutan tanpa penjaga membuat PIC kedua menimpa yang pertama **tanpa error**.

Bentuk yang benar adalah satu pernyataan dengan penjaga di klausa `WHERE`:

```
UPDATE tickets
   SET assigned_to = :user, status_id = :process,
       claimed_at = :now, started_at = :now
 WHERE id = :id AND assigned_to IS NULL
```

lalu periksa jumlah baris terpengaruh — `1` berarti berhasil, `0` berarti sudah diambil orang lain (`409`). Audit mengonfirmasi pola ini bekerja: percobaan pertama mengubah 1 baris, kedua mengubah 0.

**4. Durasi jangan dihitung di dalam `UPDATE` yang sama.** SQL mengevaluasi sisi kanan memakai nilai **lama**, sehingga `finish_time` masih NULL saat dibaca — hasilnya `processing_seconds` selalu NULL. Ini terverifikasi pada data nyata: semua 6 ticket bernilai NULL, termasuk yang punya `start_time` dan `finish_time` lengkap.

Hitung selisihnya di service layer, lalu tulis sebagai nilai literal. Ini sekaligus menghapus ketergantungan pada `julianday()` yang tidak ada di PostgreSQL.

### `ticket_history` (PRD §27, §28)

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| ticket_id | FK tickets | CASCADE |
| user_id | FK users | pelaku |
| action | string | CREATE/CLAIM/ASSIGN/REASSIGN/STATUS_CHANGE/COMMENT/UPLOAD/COMPLETE/UPDATE |
| field_name | string | **baru** |
| old_value | text | |
| new_value | text | |
| note | text | |
| created_at | timestamp | |

**Index:** `(ticket_id, created_at)`.

Timeline PRD §27 dibangun langsung dari tabel ini. Bersifat *append-only* — tidak pernah di-update atau dihapus.

### `ticket_comments` (PRD §26)

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| ticket_id | FK tickets | CASCADE |
| user_id | FK users | |
| message | text | NOT NULL |
| mention_user_ids | json | |
| is_internal | boolean | **baru** — komentar khusus tim Inventory |
| created_at / updated_at | timestamp | |
| deleted_at | timestamp | soft delete |

### `ticket_attachments` (PRD §25)

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| ticket_id | FK tickets | CASCADE |
| comment_id | FK ticket_comments | nullable |
| user_id | FK users | pengunggah |
| file_name | string | nama asli (tampilan saja) |
| stored_name | string | **nama hasil generate** |
| storage_path | string | |
| storage_provider | string | `local` / `supabase` |
| mime_type | string | |
| file_size_bytes | int | |
| checksum | string | deteksi duplikat/korupsi |
| context | string | `EVIDENCE` / `REPORT` / `COMMENT` |
| created_at | timestamp | |
| deleted_at | timestamp | |

**Catatan:** tabel `ticket_images` yang ada sekarang menyimpan `file_path` mentah, dan **tidak ada satu pun endpoint upload** meski `multer` sudah terpasang. Fitur ini praktis belum ada. Pemisahan `file_name` (asli) dan `stored_name` (generate) adalah syarat keamanan — nama file dari pengguna tidak boleh dipakai di filesystem.

---

## 8. DAILY REPORTS (PRD §36)

### `daily_reports`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| report_no | string | UNIQUE |
| user_id | FK users | pelapor |
| report_type_id | FK report_types | |
| warehouse_id / area_id | FK | |
| report_date | date | |
| shift | string | |
| status | string | DRAFT / SUBMITTED / APPROVED |
| submitted_at / approved_at | timestamp | |
| approved_by | FK users | |
| note | text | |
| created_at / updated_at | timestamp | |

### `daily_report_items` — **tabel baru**

Header saja tidak cukup: kuantitas per jenis pekerjaan hilang, sehingga daily report tidak bisa menghasilkan produktivitas (PRD §36 mensyaratkan bisa).

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| daily_report_id | FK daily_reports | CASCADE |
| task_type_id | FK task_types | |
| location_ref | string | bin/rack/area |
| quantity | decimal | NOT NULL |
| unit | string | |
| started_at / finished_at | timestamp | |
| duration_seconds | int | |
| note | text | |

Setiap baris di sini adalah kandidat satu `productivity_transaction` — persis seperti ticket yang selesai.

---

## 9. PRODUCTIVITY (PRD §33, §42)

Rancangan lengkap di [`PRODUCTIVITY_ENGINE_DESIGN.md`](./PRODUCTIVITY_ENGINE_DESIGN.md).

### `productivity_rules`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| name | string | |
| task_type_id | FK task_types | nullable = aturan global |
| unit | string | `BIN` / `lokasi` / `item` / `ticket` |
| points_per_unit | decimal | **bobot — tidak pernah hardcoded** |
| base_points | decimal | poin tetap per pekerjaan selesai |
| min_points / max_points | decimal | pembatas opsional |
| priority_multiplier | json | `{"CRITICAL":2,"HIGH":1.5}` |
| sla_bonus_percent | decimal | dalam SLA |
| sla_penalty_percent | decimal | melewati SLA |
| effective_from | timestamp | NOT NULL |
| effective_to | timestamp | nullable = masih berlaku |
| version | int | |
| is_active | boolean | |
| created_by / updated_by | FK users | |

**Index:** `(task_type_id, effective_from, effective_to)`.

Mengubah bobot = **membuat versi baru** dengan `effective_from` baru, dan menutup versi lama dengan `effective_to`. Bukan meng-update baris lama. Inilah yang membuat hasil lama tetap dapat dijelaskan.

### `productivity_transactions`

Tabel yang **hilang** dan paling menentukan. Inilah lapisan yang dilarang PRD §42 untuk dilewati.

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| user_id | FK users | pemilik poin |
| source_type | string | `TICKET` / `DAILY_REPORT_ITEM` |
| source_id | int | id sumber |
| ticket_id | FK tickets | nullable, kemudahan query |
| task_type_id | FK task_types | |
| warehouse_id / area_id | FK | untuk filter report |
| priority_id | FK priorities | |
| **quantity** | decimal | dari fakta operasional |
| **unit** | string | |
| **rule_id** | FK productivity_rules | **aturan yang dipakai** |
| **points_per_unit_snapshot** | decimal | nilai bobot saat dihitung |
| base_points_snapshot | decimal | |
| priority_multiplier_applied | decimal | |
| sla_adjustment_percent | decimal | |
| **points_earned** | decimal | hasil akhir |
| calculation_note | text | rumus terbaca manusia |
| work_started_at / work_completed_at | timestamp | |
| duration_seconds | int | |
| is_within_sla | boolean | |
| period_date | date | **WIB**, kunci agregasi |
| calculated_at | timestamp | |
| recalculated_at | timestamp | |
| is_void | boolean | pembatalan tanpa hapus |

**Index:** `(user_id, period_date)`, `(source_type, source_id)` unique bila `is_void=false`, `task_type_id`, `period_date`, `(warehouse_id, period_date)`.

Kolom bersufiks `_snapshot` adalah alasan seluruh desain ini bekerja: hasil perhitungan dapat dijelaskan tanpa perlu menebak aturan mana yang berlaku saat itu.

**Kenapa `period_date` disimpan terpisah:** agregasi harian harus mengikuti hari kerja WIB. Menghitungnya dari timestamp UTC saat query akan menggeser pekerjaan sore hari ke tanggal berikutnya.

---

## 10. KPI (PRD §34)

Rancangan lengkap di [`KPI_DESIGN.md`](./KPI_DESIGN.md).

### `kpi_rules`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| name | string | |
| scope_type | string | `USER` / `ROLE` / `TEAM` / `WAREHOUSE` / `GLOBAL` |
| scope_ref_id | int | nullable |
| period_type | string | DAILY / WEEKLY / MONTHLY / YEARLY |
| target_points | decimal | mis. 500 |
| target_completion_rate | decimal | |
| target_sla_rate | decimal | |
| target_avg_duration_seconds | int | |
| formula | string | ekspresi achievement, configurable |
| weight_config | json | bobot antar-metrik |
| effective_from / effective_to | timestamp | |
| is_active | boolean | |
| created_by / updated_by | FK users | |

### `kpi_results`

| Kolom | Tipe | Ket |
|---|---|---|
| id | PK | |
| user_id | FK users | |
| kpi_rule_id | FK kpi_rules | |
| period_type | string | |
| period_start / period_end | date | |
| period_key | string | `2026-08` / `2026-08-08` / `2026-W32` |
| target_points | decimal | snapshot |
| actual_points | decimal | dari productivity_transactions |
| achievement_percent | decimal | 115.00 |
| tickets_completed | int | |
| tickets_assigned | int | |
| completion_rate | decimal | |
| avg_completion_seconds | int | |
| sla_met_count / sla_missed_count | int | |
| sla_achievement_percent | decimal | |
| rank_in_period | int | leaderboard (PRD §35) |
| calculated_at | timestamp | |
| is_final | boolean | periode terkunci |

**Index:** `(user_id, period_type, period_key)` unique, `(period_type, period_key, actual_points)` untuk leaderboard.

`kpi_results` sepenuhnya **dapat dibangun ulang** dari `productivity_transactions`. Ia cache berkinerja, bukan sumber kebenaran.

---

## 11. SISTEM

### `notifications` (PRD §31)

`id`, `user_id`, `type`, `title`, `message`, `entity_type`, `entity_id`, `channel` (IN_APP/EMAIL/PUSH/TELEGRAM), `is_read`, `read_at`, `created_at`.

Kolom `channel` disiapkan sejak awal agar penambahan Email/Push/Telegram tidak mengubah struktur.

### `audit_logs` (PRD §28)

`id`, `user_id`, `action`, `entity_type`, `entity_id`, `old_value` (json), `new_value` (json), `ip_address`, `user_agent`, `created_at`.

**Index:** `(entity_type, entity_id)`, `(user_id, created_at)`, `created_at`.

Append-only. Termasuk LOGIN dan LOGOUT sesuai PRD §28.

### `settings`

`id`, `key` (UNIQUE), `value`, `value_type`, `category`, `description`, `is_editable`, `updated_by`, `updated_at`.

### `import_jobs` / `import_errors` (PRD §38)

**import_jobs:** `id`, `user_id`, `import_type`, `file_name`, `total_rows`, `valid_rows`, `error_rows`, `status` (UPLOADED/VALIDATING/PREVIEW/CONFIRMED/COMPLETED/FAILED), `started_at`, `completed_at`.

**import_errors:** `id`, `import_job_id`, `row_number`, `column_name`, `error_code`, `error_message`, `raw_value`.

Alur bertingkat inilah yang mewujudkan syarat PRD §38: preview dan laporan error sebelum konfirmasi.

---

## 12. PEMETAAN TIPE

| Konsep | SQLite (sekarang) | PostgreSQL (target) |
|---|---|---|
| PK | `INTEGER PK AUTOINCREMENT` | `BIGINT GENERATED ALWAYS AS IDENTITY` |
| FK | `INTEGER` | `BIGINT` |
| String pendek | `TEXT` | `VARCHAR(n)` |
| Teks panjang | `TEXT` | `TEXT` |
| Boolean | `INTEGER` 0/1 | `BOOLEAN` |
| Timestamp | `TEXT` ISO UTC | `TIMESTAMPTZ` |
| Date | `TEXT` `YYYY-MM-DD` | `DATE` |
| Poin/uang | `REAL` ⚠️ | `NUMERIC(12,2)` |
| Kuantitas | `REAL` | `NUMERIC(12,2)` |
| JSON | `TEXT` | `JSONB` |

⚠️ `REAL` adalah floating point — penjumlahan poin bisa menghasilkan galat pembulatan. Mitigasi selama masih SQLite: bulatkan konsisten di service layer, atau simpan sebagai integer *centi-point*.

---

## 13. PERBEDAAN TERHADAP DATABASE SEKARANG

### Tabel baru

| Tabel | Alasan | Prioritas |
|---|---|---|
| `productivity_rules` | PRD §33 — bobot configurable | **P0** |
| `productivity_transactions` | PRD §42 — pemisahan fakta & hasil | **P0** |
| `allowed_transitions` | PRD §19 — cegah lompat status | **P0** |
| `daily_report_items` | PRD §36 — kuantitas per pekerjaan | P1 |
| `import_jobs` / `import_errors` | PRD §38 | P2 |

### Perubahan tabel yang ada

| Tabel | Perubahan | Prioritas |
|---|---|---|
| `tickets` | **tambah `quantity`, `unit`** | **P0** |
| `tickets` | tambah `title`, `claimed_at`, `sla_target_at`, `is_overdue` | P1 |
| `tickets` | ganti format `ticket_no` → `WIP-YYYYMMDD-0001` | P1 |
| `tickets` | tambah index (kini nol index buatan) | P1 |
| `master_status` | 4 → 3 status; isi `order_seq` yang kini NULL | P1 |
| `sla_config` → `sla_rules` | re-key dari task_type ke **priority** | P1 |
| `master_task_types` | pindahkan `default_weight` ke productivity_rules | P1 |
| `master_task_types` | tambah `default_unit`, `requires_quantity` | P1 |
| `users` | tambah `token_version`, `last_login_at` | P1 |
| `ticket_images` → `ticket_attachments` | pisahkan `file_name`/`stored_name` | P1 |
| `kpi_scores` → `kpi_results` | jadikan agregat periode, bukan per-ticket | P1 |
| `daily_reports` | tambah header fields + relasi ke items | P2 |
| semua tabel | urutan pembuatan FK (`master_departments` dirujuk sebelum dibuat) | P1 |

### Yang sudah benar dan tidak perlu diubah

- Struktur `roles` / `permissions` / `role_permissions`
- Matriks 6 role × 23 permission
- Hierarki lokasi 5 level
- 11 task type sesuai PRD §16
- Struktur `audit_logs` dan `notifications`

---

## 14. CATATAN INTEGRITAS

1. **Urutan pembuatan tabel.** `users` merujuk `master_departments` dan `warehouses` sebelum keduanya dibuat. SQLite mentolerir ini; PostgreSQL menolak.
2. **`areas` kosong.** FK menolak `area_id` yang dikirim frontend. Seed lokasi wajib.
3. **Master data jangan dihapus keras.** Pakai `is_active`. Menghapus task type akan memutus ticket historis.
4. **Snapshot pada transaksi produktivitas** membuat perubahan aturan tidak merusak sejarah.
5. **Tabel append-only:** `ticket_history`, `audit_logs`, `productivity_transactions` (pakai `is_void`, bukan DELETE).
6. **Timezone:** simpan UTC, agregasi pakai `period_date` WIB yang dihitung saat penulisan.

---

## 15. LANGKAH SELANJUTNYA

Dokumen ini **belum boleh diterjemahkan menjadi migration**. Prasyaratnya:

1. Repository layer terbentuk (agar perubahan skema terisolasi)
2. Test tersedia (agar perubahan terverifikasi)
3. Desain ini disetujui

Urutan yang disarankan saat implementasi tiba: `tickets.quantity` → `productivity_rules` → `productivity_transactions` → `allowed_transitions` → sisanya.
