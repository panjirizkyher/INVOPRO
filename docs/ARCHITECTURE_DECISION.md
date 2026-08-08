# WIPMS — ARCHITECTURE DECISION RECORD

**Versi:** 1.0
**Status:** Accepted
**Source of truth requirement:** [`docs/PRD.md`](./PRD.md)
**Catatan:** Dokumen ini adalah keputusan arsitektur. Requirement tetap di PRD. Jika bertentangan, PRD menang.

> Nama file yang disebut di brief (`PROJECT_PRD.md`) di repo ini bernama `docs/PRD.md`. Isinya identik.

---

## 1. CURRENT ARCHITECTURE (as-audited)

```
┌─────────────────────────────────────────┐
│  React 19 + TS 6 + Vite 8               │
│  react-router-dom 7 · axios · lucide    │
│  5 pages · 0 shared components          │
│  App.css 793 baris (dark theme)         │
└──────────────┬──────────────────────────┘
               │ axios + Bearer JWT (localStorage)
               ▼
┌─────────────────────────────────────────┐
│  Express 4 — server.js MONOLITIK 325 br │
│  auth.js (JWT+RBAC) · kpi.js · gemini.js│
│  0 routes/ 0 services/ 0 repositories/  │
└──────────────┬──────────────────────────┘
               │ better-sqlite3 (sinkron)
               ▼
┌─────────────────────────────────────────┐
│  SQLite wipms.db · WAL · 27 tabel       │
│  0 index buatan · timestamp TEXT UTC    │
└─────────────────────────────────────────┘

Capacitor 6 → android/ (appId id.my.guardianinventory)
```

**Karakter utama:**

| Aspek | Kondisi |
|---|---|
| Layering | Tidak ada. SQL mentah di dalam handler Express. |
| Test | Nol. Tidak ada Vitest/Jest, nol file test. |
| Validasi input | Nol. `req.body` dipercaya mentah. |
| Error handling | Tersebar, format tidak konsisten, nol handler terpusat. |
| Productivity layer | **Tidak ada.** KPI ditulis langsung dari ticket complete. |
| `quantity` di ticket | **Tidak ada kolomnya.** |
| Entry point backend | **Dua**, satu (`app.ts`) broken. |

---

## 2. TARGET ARCHITECTURE

```
┌──────────────────────────────────────────────┐
│ React 19 + TS + Vite   (Web + Capacitor APK) │
│ core/ features/ data/ shared/                │
│ Light enterprise theme (Navy/White/Orange)   │
└───────────────┬──────────────────────────────┘
                │ REST /api/v1 · JWT
                ▼
┌──────────────────────────────────────────────┐
│ Node + Express — LAYERED                     │
│ routes → controllers → services → repos      │
│ middleware: auth · rbac · validate · error   │
│ domain: productivity · kpi · sla · workflow  │
└───────────────┬──────────────────────────────┘
                │ repository interface (DB-agnostic)
                ▼
┌──────────────────────────────────────────────┐
│ NOW:    SQLite  (dev/pilot)                  │
│ TARGET: PostgreSQL @ Supabase (production)   │
│ Optional: Supabase Storage · Realtime        │
└──────────────────────────────────────────────┘
```

**Prinsip pengikat:** *repository layer* adalah satu-satunya tempat yang mengenal dialek SQL. Service dan controller tidak boleh tahu apakah di bawahnya SQLite atau Postgres. Inilah yang membuat migrasi database nanti jadi pekerjaan terbatas, bukan rewrite.

---

## 3. WHY REACT + CAPACITOR

**Keputusan:** pertahankan React 19 + TS + Vite, Android via Capacitor.

| Alasan | Detail |
|---|---|
| Sudah ada dan jalan | ~850 baris frontend berjalan, `android/` sudah ter-generate. |
| Satu bahasa | TS di frontend, JS/TS di backend. Satu ekosistem, satu tooling. |
| Capacitor cukup | PRD §3 hanya minta mobile untuk create/claim/comment/foto/complete — **bukan** UI berat. WebView sudah memadai. |
| Kamera & barcode | Capacitor punya plugin resmi (`@capacitor/camera`, community barcode) untuk PRD §11. |
| Biaya pindah Flutter | Rewrite total + belajar Dart + kehilangan seluruh kode existing. Tidak sebanding. |

**Trade-off yang diterima:** performa WebView di bawah native. Untuk workload warehouse (form + list + foto), ini tidak mengikat.

**Yang harus dibereskan:** rebranding `id.my.guardianinventory` → WIPMS, dan tema masih dark padahal PRD §49 minta light.

---

## 4. WHY NODE + EXPRESS REMAINS

**Keputusan:** pertahankan Express, tapi **restrukturisasi menjadi berlapis**.

Alasan mempertahankan:

1. **Business logic PRD §45 butuh server.** Claim ticket = validate permission → validate status → validate PIC → atomic claim → create activity → create notification. Ini transaksi multi-langkah, bukan CRUD.
2. **Productivity & KPI engine butuh tempat.** Recompute massal saat rule berubah (PRD §42) lebih tepat di service layer.
3. **Secret tidak boleh di client.** Gemini key, dan nanti kredensial integrasi ERP/SAP (PRD §12 Phase 12).
4. **RBAC 23 permission sudah ter-enforce di backend** (`auth.js:requirePerm`) — ini aset, bukan beban.
5. Node 22 + Express 4 stabil dan dikenal tim.

Alasan **tidak** langsung pakai Supabase sebagai backend penuh (BaaS):

- RBAC middleware existing harus ditulis ulang total sebagai RLS policy. Modelnya beda fundamental (per-request vs per-row). Rawan bocor tanpa test.
- Logic transaksional seperti atomic claim + activity + notification lebih jelas di service layer daripada dipecah ke RLS + trigger + Edge Function.
- Kehilangan kontrol atas shape response API yang sudah dipakai frontend.

**Yang berubah:** `server.js` 325 baris dipecah jadi routes/controllers/services/repositories. Ini refactor, bukan rewrite — endpoint dan kontraknya dipertahankan.

---

## 5. WHY POSTGRESQL IS THE TARGET

| Kebutuhan PRD | SQLite | PostgreSQL |
|---|---|---|
| Concurrent write (banyak staff claim bersamaan) | 🔴 **satu writer global** | ✅ MVCC, row-level lock |
| Atomic claim tanpa blocking (§21) | ⚠️ bisa, tapi writer-lock jadi antrean | ✅ `UPDATE … WHERE pic_id IS NULL` + `FOR UPDATE SKIP LOCKED` |
| Timezone WIB (§24 produktivitas harian) | 🔴 tidak ada tipe timestamptz | ✅ `TIMESTAMPTZ` + `AT TIME ZONE` |
| Numeric presisi untuk poin (§33) | 🔴 hanya `REAL` (float) | ✅ `NUMERIC(12,2)` |
| Agregasi report & leaderboard (§35, §37) | ⚠️ terbatas | ✅ window function, CTE, materialized view |
| Concurrent report + operasional | 🔴 report berat memblokir tulis | ✅ reader tidak memblokir writer |
| Akses multi-instance / horizontal scale | 🔴 file lokal | ✅ TCP, connection pool |
| Backup panas & PITR | ⚠️ manual | ✅ built-in |

**Supabase dipakai sebagai infrastruktur PostgreSQL** (managed hosting, backup, connection pooling), **bukan sebagai pengganti backend**. Storage dan Realtime dipakai hanya jika terbukti perlu (attachment PRD §25, notifikasi PRD §31).

---

## 6. WHY MIGRATION IS DEFERRED

Migrasi sekarang adalah keputusan yang salah waktu. Alasannya berurutan:

1. **Nol test.** Migrasi database tanpa test regresi = perubahan tanpa jaring pengaman. Ini risiko terbesar, dan gratis dihindari dengan menunggu.
2. **Skema masih akan berubah.** `productivity_rules`, `productivity_transactions`, `tickets.quantity`, `daily_report_items` belum ada. Migrasi sekarang berarti migrasi dua kali.
3. **Bug operasional masih hidup.** Race condition claim, `processing_seconds` selalu NULL, duplicate route. Memindahkan bug ke Postgres tidak menyembuhkannya — hanya memindahkannya, dan menyulitkan diagnosis karena dua variabel berubah sekaligus.
4. **Repository layer belum ada.** Tanpa itu, migrasi menyentuh setiap handler. Dengan itu, migrasi menyentuh satu direktori.
5. **Volume data masih 6 ticket.** Tidak ada tekanan performa. Tidak ada urgensi teknis.

**Konsekuensi menunda yang harus diterima:** SQLite tetap dipakai untuk pilot. Jika pilot melibatkan >20 user konkuren dengan tulis intensif, jadwal migrasi harus dimajukan.

**Trigger untuk memulai migrasi** (kapan pun salah satu terpenuhi):

- Repository layer selesai dan tertutup test
- Skema domain final (productivity + KPI + quantity masuk)
- Pengguna aktif konkuren mendekati 30–50
- Muncul `SQLITE_BUSY` di log

---

## 7. DATABASE MIGRATION STRATEGY

### Prinsip: *portable-first*, bukan *migrate-now*

Semua kode yang ditulis mulai sekarang harus **netral dialek**, sehingga migrasi jadi pekerjaan mekanis.

### Aturan portabilitas (berlaku segera, tanpa migrasi)

| Jangan | Pakai |
|---|---|
| `datetime('now')` di SQL | timestamp dari service layer (UTC ISO) |
| `julianday()` | hitung durasi di JS/service |
| `INTEGER` untuk boolean | kolom boolean via repository mapper |
| `REAL` untuk poin | integer *centi-point* atau mapper ke NUMERIC |
| SQL mentah di controller | repository method |
| `INSERT OR IGNORE` | cek eksplisit / upsert lewat repository |
| `lastInsertRowid` | repository kembalikan entity, bukan rowid |

### Tahapan

| Fase | Isi | Prasyarat |
|---|---|---|
| **P0 — Abstraksi** | Bangun repository layer, semua SQL pindah ke sana. DB tetap SQLite. | — |
| **P1 — Test** | Vitest + integration test per repository. Ini kontrak yang harus tetap hijau pasca-migrasi. | P0 |
| **P2 — Skema final** | Tambah productivity/KPI/quantity di SQLite dulu. Skema stabil. | P1 |
| **P3 — Migration tooling** | Adopsi migration runner berversi (mis. `node-pg-migrate`/Knex). Tulis DDL Postgres. | P2 |
| **P4 — Dual-driver** | Repository punya dua implementasi (SQLite & PG). Test yang sama dijalankan ke dua-duanya. | P3 |
| **P5 — Cutover** | Provision Supabase, jalankan DDL, seed master data, verifikasi test hijau di PG. | P4 |
| **P6 — Data transfer** | Hanya jika ada data produksi nyata. | P5 |
| **P7 — Decommission** | SQLite jadi driver test/dev saja. | P6 |

### Konversi tipe (referensi)

| SQLite | PostgreSQL |
|---|---|
| `INTEGER PK AUTOINCREMENT` | `BIGINT GENERATED ALWAYS AS IDENTITY` |
| `TEXT` (timestamp) | `TIMESTAMPTZ` |
| `INTEGER` (0/1) | `BOOLEAN` |
| `REAL` (poin) | `NUMERIC(12,2)` |
| `TEXT` (JSON) | `JSONB` |
| `TEXT` (status/enum) | `TEXT` + `CHECK`, atau enum table |

### Soal data existing

6 ticket + 1 KPI score adalah **data uji**. Rekomendasi: **jangan tulis ETL**. Buat skema bersih di Postgres, jalankan seed. Menulis pipeline migrasi untuk 6 baris tidak sepadan dengan risikonya.

### Catatan UUID

Jika nanti Supabase Auth dipakai, `users.id` perlu jadi `UUID` mengikuti `auth.users(id)`. **Selama auth masih JWT sendiri, pertahankan integer PK.** Jangan konversi ke UUID sebelum keputusan auth final — ini menyentuh seluruh FK.

---

## 8. SECURITY PRINCIPLES

### Non-negotiable

1. **Nol secret di source code.** Semua dari environment. Fail-fast saat startup jika hilang — jangan fallback ke nilai default. *(Melanggar sekarang: `gemini.js:2` hardcode API key, `auth.js:6` fallback JWT secret.)*
2. **`.env` tidak pernah masuk Git.** `.env.example` hanya berisi nama variabel, nilai kosong.
3. **Server adalah otoritas.** UI hiding bukan security (PRD §12). Setiap endpoint memvalidasi permission sendiri.
4. **Validasi setiap input di boundary.** Skema validasi wajib sebelum masuk service. Tolak yang tidak dikenal.
5. **Parameterized query selalu.** Nol string concatenation. *(Saat ini sudah patuh — semua pakai `?` binding.)*
6. **Nol data sensitif di log.** Password, token, hash, API key tidak pernah dicetak. Logger wajib punya redaction.
7. **Otorisasi per objek, bukan hanya per role.** Cegah IDOR: cek "user ini boleh menyentuh ticket ini?", bukan hanya "user ini punya permission?".
8. **Rate limit ketat di endpoint auth.** Login perlu limit terpisah yang jauh lebih ketat dari limit global.
9. **CORS allowlist eksplisit**, bukan wildcard.
10. **Kegagalan tertutup (fail-closed).** Permission tidak dikenal = tolak.

### Postur token

| Aspek | Sekarang | Target |
|---|---|---|
| Access token | JWT 12 jam | umur pendek (~15 menit) |
| Refresh | tidak ada | refresh token, dapat dicabut |
| Penyimpanan | `localStorage` (rentan XSS) | pertimbangkan httpOnly cookie untuk web; Capacitor pakai secure storage |
| Pencabutan | tidak mungkin | daftar cabut / token version |

### Attachment (PRD §25)

Wajib: batas ukuran, allowlist MIME **dan** magic-byte, nama file di-generate (jangan pakai nama asli), simpan di luar web root, akses lewat endpoint ber-otorisasi.

---

## 9. RBAC PRINCIPLES

### Pertahankan model yang ada — ini bagian terkuat dari sistem sekarang

Model `roles → role_permissions → permissions` sudah **database-driven** dan cocok dengan PRD §5–§10. Jangan diganti.

```
User → Role → Permissions (23)
                  ↓
        requirePerm('ticket:claim')
                  ↓
      enforced di BACKEND (otoritatif)
                  ↓
      dicerminkan di FRONTEND (kenyamanan)
```

### Aturan

1. **Role tidak pernah di-hardcode** di kode. Cek permission, bukan nama role. `requirePerm('ticket:claim')` ✅ — `if (role === 'leader')` ❌.
2. **Permission adalah kontrak.** Menambah role = menambah baris di database, bukan mengubah kode.
3. **Frontend mencerminkan, backend menentukan.** `can()` di UI hanya menyembunyikan menu. Backend tetap menolak.
4. **Cache permission harus bisa di-invalidate.** *(Bug sekarang: `auth.js:17` cache in-memory permanen — pencabutan hak tidak berlaku sampai restart.)*
5. **Otorisasi bertingkat:** permission (boleh aksi ini?) → kepemilikan (boleh objek ini?) → status (boleh di state ini?).
6. **Nol permission implisit.** Super User pun mendapat hak lewat baris `role_permissions`, bukan lewat `if superuser return true`.

### Peta role → PRD

| Role PRD | Ada di DB | Backend enforced |
|---|---|---|
| Warehouse User | ✅ | ✅ |
| Inventory Staff | ✅ | ✅ |
| Leader | ✅ | ✅ |
| Supervisor | ✅ | ✅ |
| Admin | ✅ | ✅ |
| Super User | ✅ | ✅ |

Enam-enamnya cocok. Yang kurang bukan role-nya, tapi **permission untuk modul yang belum ada** (productivity, import, master data write).

---

## 10. API ARCHITECTURE

Detail endpoint ada di [`API_DESIGN.md`](./API_DESIGN.md). Di sini hanya prinsipnya.

### Layering

```
Route        → path, HTTP verb, pasang middleware
 ↓
Middleware   → auth → rbac → validate → (handler)
 ↓
Controller   → parse request, panggil service, bentuk response
 ↓
Service      → BUSINESS LOGIC (satu-satunya tempat aturan hidup)
 ↓
Repository   → akses data, satu-satunya yang tahu SQL
 ↓
Database
```

**Aturan tegas:** controller tidak boleh berisi SQL. Service tidak boleh menyentuh `req`/`res`. Repository tidak boleh berisi aturan bisnis.

### Konvensi

- Prefix versi: `/api/v1`
- Resource jamak, kebab-case: `/api/v1/tickets`, `/api/v1/master-data/task-types`
- Aksi domain sebagai sub-resource: `POST /tickets/:id/claim` — bukan `PUT /tickets/:id` dengan status mentah
- Status code bermakna: `400` validasi, `401` belum login, `403` tidak berhak, `404` tidak ada, `409` konflik state (ticket sudah diambil), `422` aturan bisnis gagal
- Semua list wajib paginated. Tidak ada endpoint yang mengembalikan seluruh tabel.

### Bentuk response konsisten

```jsonc
// sukses
{ "success": true, "data": { }, "meta": { "page": 1, "total": 128 } }

// gagal
{ "success": false, "error": { "code": "TICKET_ALREADY_CLAIMED",
  "message": "Ticket sudah diambil user lain.", "details": null } }
```

`message` selalu ramah pengguna dan berbahasa Indonesia (PRD §46). Detail teknis masuk log, bukan response.

### Kompatibilitas

Frontend sekarang memakai bentuk `{ ok, tickets }` tanpa versi. Perpindahan ke `/api/v1` + `{success,data}` harus **bertahap dengan periode ganda**, bukan pemutusan mendadak.

---

## 11. PRODUCTIVITY ARCHITECTURE

Detail di [`PRODUCTIVITY_ENGINE_DESIGN.md`](./PRODUCTIVITY_ENGINE_DESIGN.md).

### Prinsip inti (PRD §42): fakta operasional ≠ hasil hitungan

```
FAKTA OPERASIONAL          ATURAN                HASIL
(tidak pernah berubah)     (dapat diubah)        (dapat dihitung ulang)

tickets                    productivity_rules    productivity_transactions
 ├ task_type               ├ points_per_unit     ├ quantity
 ├ quantity        ───┬──► ├ unit           ───► ├ rule_id (versi)
 ├ started_at         │    └ effective_from      ├ points_earned
 └ completed_at       │                          └ calculated_at
                      └────────────────────────►
```

**Yang salah sekarang:** `kpi.js:computeKpi()` menulis langsung ke `kpi_scores` saat ticket selesai. Tidak ada lapisan transaksi produktivitas. Productivity dan KPI dikolapskan jadi satu tabel — ini persis yang dilarang PRD §42.

**Dan yang paling menentukan:** kolom `quantity` **tidak ada** di tabel `tickets`. Akibatnya Cycle Count 100 lokasi dan 20 lokasi menghasilkan poin identik — bertentangan langsung dengan PRD §24.

### Aturan arsitektural

1. **Bobot tidak pernah hardcoded.** Selalu dari `productivity_rules`.
2. **Rule berversi.** Punya `effective_from`/`effective_to`. Mengubah bobot tidak boleh menulis ulang sejarah secara diam-diam.
3. **Transaksi menyimpan jejak perhitungan.** Simpan `rule_id`, `quantity`, `points_per_unit` saat itu — agar hasil bisa dijelaskan, bukan hanya angka akhir.
4. **Recompute adalah operasi eksplisit** milik Super User, tercatat di audit, dan idempoten.
5. **Sumber produktivitas tidak hanya ticket.** Daily report (PRD §36) juga menghasilkan transaksi. Desain harus polimorfik terhadap sumber.

---

## 12. KPI ARCHITECTURE

Detail di [`KPI_DESIGN.md`](./KPI_DESIGN.md).

### Posisi dalam rantai

```
tickets (fakta)
   ↓
productivity_transactions (poin per pekerjaan)
   ↓  agregasi per user × periode
kpi_results (actual vs target = achievement)
   ↓
dashboard · leaderboard · report
```

**KPI membaca produktivitas. KPI tidak pernah membaca ticket langsung.** Ini yang menjaga pemisahan PRD §2.

### Aturan

1. Target dan formula **configurable** (PRD §34), tidak hardcoded.
2. KPI adalah **hasil turunan** — selalu dapat dibangun ulang dari transaksi produktivitas. Kehilangan `kpi_results` tidak boleh berarti kehilangan data.
3. Periode eksplisit: daily / weekly / monthly / yearly, dievaluasi dalam **timezone WIB**, bukan UTC.
4. Metrik SLA dihitung dari `completed_at` vs `sla_target_at`, bukan dari tebakan.
5. Snapshot historis dipertahankan agar tren tidak berubah retroaktif saat rule diubah.

---

## 13. REPORTING ARCHITECTURE

### Prinsip

1. **Report hanya membaca.** Tidak pernah menulis, tidak pernah memicu perhitungan.
2. **Semua report punya filter yang sama** (PRD §37): date range, warehouse, area, user, task type, status, priority. Satu kontrak filter dipakai bersama.
3. **Selalu paginated.** Export besar berjalan sebagai job, bukan request sinkron.
4. **Report berat dipisahkan dari jalur operasional.** Di Postgres nanti: read replica atau materialized view. Ini salah satu alasan kuat pindah dari SQLite — di SQLite, report berat memblokir penulisan operasional.
5. **Export adalah proyeksi dari report yang sama**, bukan query terpisah. Satu sumber, dua format (layar & file), supaya angkanya tidak pernah beda.
6. **Import wajib bertahap** (PRD §38): template → upload → validasi → preview → laporan error → konfirmasi → riwayat. Tidak ada import yang langsung menulis tanpa preview.

### Struktur

```
Report Service
 ├── query builder (filter bersama)
 ├── aggregator  (baca productivity_transactions & kpi_results)
 ├── formatter   (JSON layar · CSV/XLSX file)
 └── job runner  (export besar, async)
```

---

## 14. RINGKASAN KEPUTUSAN

| # | Keputusan | Status |
|---|---|---|
| 1 | Pertahankan React 19 + TS + Vite | Accepted |
| 2 | Pertahankan Capacitor untuk Android | Accepted |
| 3 | Pertahankan Node + Express, restrukturisasi berlapis | Accepted |
| 4 | SQLite untuk sekarang, PostgreSQL sebagai target | Accepted |
| 5 | Supabase sebagai infrastruktur PG, bukan pengganti backend | Accepted |
| 6 | Migrasi ditunda sampai repository layer + test + skema final | Accepted |
| 7 | Semua kode baru wajib netral dialek SQL | Accepted |
| 8 | RBAC tetap database-driven, permission-based | Accepted |
| 9 | Productivity dipisah dari KPI (PRD §42) | Accepted |
| 10 | Tidak ada rewrite | Accepted |

---

## 15. KONSEKUENSI YANG DITERIMA

- SQLite membatasi konkurensi tulis selama masa pilot.
- Refactor berlapis memakan waktu tanpa menghasilkan fitur baru yang terlihat pengguna.
- Menulis test lebih dulu memperlambat awal, tapi ini prasyarat migrasi yang aman.
- Capacitor tidak akan setara native dalam performa.
- Periode transisi API (bentuk lama & baru hidup berdampingan) menambah kompleksitas sementara.

---

## 16. HUTANG YANG BELUM DIPUTUSKAN

Butuh keputusan sebelum implementasi menyentuh area terkait:

1. **Gemini API key yang ter-commit** — sudah masuk git history. Perlu dirotasi; menghapus barisnya saja tidak cukup.
2. **Nasib `app.ts`/`server.ts`** — entry point kedua yang broken (mengimpor folder yang tidak ada). Hapus atau jadikan basis refactor?
3. **Strategi penyimpanan attachment** — filesystem lokal vs Supabase Storage.
4. **Auth jangka panjang** — tetap JWT sendiri, atau pindah ke Supabase Auth? Ini menentukan apakah PK jadi UUID.
5. **Timezone** — simpan UTC dan konversi di tampilan (rekomendasi), atau simpan WIB?
