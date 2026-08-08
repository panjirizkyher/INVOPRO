# WIPMS — PRODUCTIVITY ENGINE DESIGN

**Versi:** 1.0
**Status:** Design only — tidak ada implementasi
**Requirement:** [`docs/PRD.md`](./PRD.md) §2, §24, §33, §42
**Skema:** [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md) §9

---

## 1. MASALAH YANG DISELESAIKAN

PRD §2 memisahkan tiga hal secara tegas:

```
FAKTA OPERASIONAL     →  PERHITUNGAN PRODUKTIVITAS  →  KPI
apa yang terjadi         bagaimana dinilai             vs target

Budi, Tambah BIN         25 BIN × 1 point              575 / 500
25 BIN, 27 menit         = 25 point                    = 115%
```

### Kondisi sekarang melanggar pemisahan ini

Saat sebuah ticket diselesaikan, sistem langsung menulis poin ke tabel skor KPI. Tidak ada lapisan produktivitas di antaranya. Productivity dan KPI dikolapskan menjadi satu — persis yang dilarang PRD §42.

Konsekuensinya bukan teoretis:

**1. Kuantitas tidak dihitung.** Kolom `quantity` tidak ada di tabel ticket. Perhitungan hanya memakai poin dasar per jenis pekerjaan. Artinya:

```
Cycle Count 100 lokasi  →  1 point
Cycle Count  20 lokasi  →  1 point     ← identik
```

PRD §24 secara eksplisit menyebut kedua hal ini harus berbeda nilainya. Sekarang tidak.

**2. Perubahan aturan menghapus sejarah.** Bobot disimpan menempel pada aturan yang di-update di tempat. Mengubah bobot dari 1 menjadi 1.5 mengubah cara hasil lama dibaca, tanpa jejak.

**3. Hasil tidak dapat dijelaskan.** Yang tersimpan hanya angka akhir. Tidak ada catatan kuantitas, bobot yang berlaku, atau penyesuaian SLA yang dipakai. Ketika staff bertanya "kenapa poin saya sekian?", sistem tidak bisa menjawab.

**4. Penyesuaian SLA tidak pernah aktif.** Logika bonus/penalti bergantung pada durasi pemrosesan, tetapi durasi selalu kosong akibat cara penulisannya. Seluruh cabang bonus dan penalti menjadi kode mati.

**5. Daily report tidak menghasilkan produktivitas.** PRD §36 mensyaratkan setiap report operasional dapat menghasilkan data produktivitas. Sekarang hanya ticket yang bisa.

---

## 2. MODEL YANG DIRANCANG

```
      FAKTA (tidak berubah)         ATURAN (berversi)        HASIL (dapat dihitung ulang)
      ─────────────────────         ─────────────────        ──────────────────────────

      tickets                       productivity_rules       productivity_transactions
       ├ task_type_id                ├ task_type_id           ├ quantity
       ├ quantity          ────┐     ├ unit                   ├ rule_id
       ├ priority_id           ├───► ├ points_per_unit  ───►  ├ points_per_unit_snapshot
       ├ started_at            │     ├ base_points            ├ priority_multiplier_applied
       └ completed_at          │     ├ priority_multiplier    ├ sla_adjustment_percent
                               │     ├ sla_bonus_percent      ├ points_earned
      daily_report_items       │     ├ sla_penalty_percent    ├ calculation_note
       ├ task_type_id     ─────┘     ├ effective_from         └ period_date
       ├ quantity                    └ effective_to                    │
       └ duration                                                      │
                                                              agregasi │
                                                                       ▼
                                                                 kpi_results
```

### Tiga sifat yang harus dijaga

| Sifat | Artinya |
|---|---|
| **Dapat ditelusuri** | Setiap poin dapat dijelaskan sampai ke fakta asalnya |
| **Dapat dihitung ulang** | Aturan berubah → hasil dapat dibangun ulang tanpa mengubah fakta |
| **Berversi** | Aturan lama tetap utuh; perubahan berlaku ke depan |

---

## 3. RUMUS PERHITUNGAN

```
points_earned =
    ( base_points + ( quantity × points_per_unit ) )
    × priority_multiplier
    × ( 1 + sla_adjustment_percent / 100 )

lalu dibatasi ke rentang [ min_points , max_points ] jika ditentukan
```

### Komponen

| Komponen | Sumber | Catatan |
|---|---|---|
| `base_points` | `productivity_rules` | poin tetap per pekerjaan selesai; boleh 0 |
| `quantity` | fakta operasional | 25 BIN, 100 lokasi, 50 item |
| `points_per_unit` | `productivity_rules` | **bobot — tidak pernah hardcoded** |
| `priority_multiplier` | `productivity_rules.priority_multiplier` | mis. CRITICAL ×2 |
| `sla_adjustment_percent` | bonus bila dalam SLA, penalti bila lewat | |
| `min_points` / `max_points` | `productivity_rules` | pembatas opsional |

### Aturan pemilihan rule

Untuk sebuah pekerjaan pada waktu `T`:

```
1. Cari rule dengan task_type_id yang cocok, aktif,
   dan effective_from ≤ T < effective_to (atau effective_to kosong)
2. Jika tidak ada → pakai rule global (task_type_id kosong)
3. Jika tetap tidak ada → transaksi TIDAK dibuat,
   catat sebagai anomali agar terlihat, jangan diam-diam nol
```

Poin ketiga penting: pekerjaan tanpa aturan tidak boleh menghasilkan nol secara diam-diam. Itu menyembunyikan kesalahan konfigurasi.

---

## 4. CONTOH SESUAI PRD §33

Dengan aturan default:

| Task Type | base | per unit | unit |
|---|---|---|---|
| Tambah BIN | 0 | 1 | BIN |
| Cycle Count | 0 | 1 | lokasi |
| Mark Out | 0 | 0.5 | item |
| Relokasi Barang | 0 | 2 | lokasi |
| Ticket selesai (global) | 1 | 0 | ticket |

Perhitungan tanpa penyesuaian:

```
Cycle Count · 100 lokasi   → 0 + (100 × 1)   = 100 point
Mark Out    ·  50 item     → 0 + (50 × 0.5)  =  25 point
Relokasi    ·  30 lokasi   → 0 + (30 × 2)    =  60 point
Tambah BIN  ·   1 BIN      → 0 + (1 × 1)     =   1 point
Tambah BIN  ·  25 BIN      → 0 + (25 × 1)    =  25 point   ← contoh PRD §2
```

### Dengan prioritas dan SLA

```
Ticket   : Cycle Count, 100 lokasi
Priority : CRITICAL  (multiplier 2)
SLA      : target 240 menit, selesai 180 menit → dalam SLA
Bonus    : +10%

base + (100 × 1)      = 100
× priority 2          = 200
× (1 + 10/100)        = 220 point
```

`calculation_note` yang disimpan:

```
(0 + 100 lokasi × 1.00) × 2.00 (CRITICAL) × 1.10 (dalam SLA) = 220.00
```

Catatan inilah yang membuat staff bisa melihat *kenapa*, bukan hanya *berapa*.

### Ketika bobot diubah

Super User mengubah Cycle Count dari 1 menjadi 1.5, berlaku 1 September.

```
Pekerjaan 15 Agustus  → rule v1 (1.0)   → 100 point   ← tidak berubah
Pekerjaan  5 Sept     → rule v2 (1.5)   → 150 point
```

Aturan lama ditutup dengan `effective_to`, aturan baru dibuat dengan `effective_from`. Baris lama tidak pernah ditimpa. Hasil historis tetap benar menurut aturan yang berlaku saat itu — inilah yang dimaksud PRD §42 dengan "hasil dapat dihitung ulang".

---

## 5. SUMBER TRANSAKSI

Produktivitas tidak hanya berasal dari ticket. Desain harus polimorfik.

| Sumber | `source_type` | Pemicu | Kuantitas dari |
|---|---|---|---|
| Ticket selesai | `TICKET` | status → DONE | `tickets.quantity` |
| Item daily report | `DAILY_REPORT_ITEM` | report disetujui | `daily_report_items.quantity` |

Keduanya menghasilkan baris di tabel yang sama, dengan bentuk yang sama. KPI kemudian membaca satu tabel saja — tidak perlu tahu asalnya.

Pasangan `(source_type, source_id)` bersifat unik untuk transaksi yang aktif, sehingga satu pekerjaan tidak bisa menghasilkan poin ganda.

---

## 6. SIKLUS HIDUP TRANSAKSI

```
Pekerjaan selesai
      │
      ▼
Cari rule yang berlaku ──── tidak ada ──► catat anomali, jangan buat transaksi
      │
      ▼
Hitung poin
      │
      ▼
Simpan transaksi + SEMUA snapshot + calculation_note
      │
      ▼
Tandai agregat KPI periode terkait sebagai perlu dihitung ulang
```

### Pembatalan

Transaksi **tidak pernah dihapus**. Jika pekerjaan dibatalkan atau dikoreksi, transaksi lama ditandai batal (`is_void`) dan transaksi baru dibuat. Ini menjaga jejak audit tetap utuh.

### Perhitungan ulang

Operasi eksplisit milik Super User (PRD §33), dengan sifat:

- **Idempoten** — dijalankan dua kali menghasilkan keadaan yang sama
- **Terbatas cakupan** — per rentang tanggal / task type / user, bukan selalu seluruh tabel
- **Tercatat** — masuk audit log: siapa, kapan, cakupan apa, berapa baris terpengaruh
- **Asinkron** — berjalan sebagai job, bukan menahan request

Yang dihitung ulang adalah **hasil**, bukan fakta. Kuantitas, waktu mulai, dan waktu selesai tidak pernah disentuh.

---

## 7. KONFIGURASI OLEH SUPER USER

Yang dapat diatur tanpa mengubah kode (PRD §33 — *"bobot tidak boleh hardcoded"*):

| Parameter | Contoh |
|---|---|
| Poin dasar per pekerjaan | 1 point per ticket selesai |
| Poin per unit | 1 BIN = 1 point; 1 lokasi relokasi = 2 point |
| Satuan | BIN, lokasi, item, dokumen |
| Pengali prioritas | CRITICAL ×2, HIGH ×1.5 |
| Bonus dalam SLA | +10% |
| Penalti lewat SLA | −20% |
| Batas bawah/atas poin | opsional |
| Masa berlaku | mulai kapan aturan aktif |

Semua tersimpan sebagai baris database. Tidak ada satu pun nilai ini yang boleh muncul sebagai literal di dalam kode.

### Aturan perubahan

1. Mengubah bobot = **membuat versi baru**, bukan menimpa.
2. Versi baru wajib punya `effective_from`. Tidak boleh berlaku mundur secara diam-diam.
3. Jika perlu berlaku mundur, itu harus tindakan terpisah dan eksplisit: hitung ulang rentang tertentu, tercatat di audit.
4. Masa berlaku antar-versi untuk task type yang sama tidak boleh tumpang tindih.
5. Setiap perubahan aturan masuk audit log.

---

## 8. STRUKTUR LAYANAN

```
ProductivityService
 ├── resolveRule(taskTypeId, at)         → rule yang berlaku pada waktu itu
 ├── calculate(fact, rule)               → hasil + catatan, TANPA menulis
 ├── record(fact)                        → resolve → calculate → simpan
 ├── voidTransaction(id, reason)         → batalkan, jangan hapus
 └── recalculate(scope)                  → job hitung ulang

ProductivityRuleService
 ├── listRules(filter)
 ├── createVersion(payload)              → tutup versi lama, buka versi baru
 ├── validateNoOverlap(taskTypeId, range)
 └── deactivate(id)
```

**Pemisahan yang disengaja:** `calculate()` murni — masuk fakta dan aturan, keluar angka, tanpa menyentuh database. Ini membuatnya dapat diuji secara langsung tanpa perlu database, dan itu penting karena inilah bagian yang paling berisiko salah hitung.

`record()` yang menangani efek samping.

---

## 9. KASUS YANG HARUS DITANGANI

| Kasus | Perilaku yang benar |
|---|---|
| Kuantitas kosong pada task type yang mewajibkannya | tolak saat penyelesaian ticket, bukan diam-diam anggap 1 |
| Task type tidak mewajibkan kuantitas | pakai `base_points` saja |
| Tidak ada aturan yang cocok | jangan buat transaksi; catat anomali agar terlihat |
| Durasi tidak tersedia | jangan terapkan bonus maupun penalti SLA |
| Kuantitas nol atau negatif | tolak di validasi input |
| Ticket dikerjakan lintas tengah malam | `period_date` mengikuti waktu **selesai** dalam WIB |
| Ticket diselesaikan dua kali | dicegah oleh keunikan `(source_type, source_id)` |
| Aturan diubah saat pekerjaan sedang berjalan | pakai aturan yang berlaku pada saat **selesai** |
| PIC diganti setelah selesai | batalkan transaksi lama, buat yang baru untuk PIC baru |

### Soal `period_date`

Agregasi harian mengikuti hari kerja WIB. Jika `period_date` dihitung dari timestamp UTC saat query, pekerjaan yang selesai sore hari akan tergeser ke tanggal berikutnya — dan laporan harian menjadi salah. Karena itu `period_date` **dihitung sekali saat penulisan** dan disimpan.

---

## 10. PRASYARAT

Engine ini **tidak dapat dibangun** sebelum hal berikut ada:

| # | Prasyarat | Alasan |
|---|---|---|
| 1 | Kolom `quantity` dan `unit` pada ticket | tanpa ini rumus kehilangan variabel utamanya |
| 2 | Durasi pemrosesan tersimpan benar | penyesuaian SLA bergantung padanya |
| 3 | Tabel `productivity_rules` | tempat bobot hidup |
| 4 | Tabel `productivity_transactions` | tempat hasil hidup |
| 5 | `sla_rules` per prioritas | penentu dalam/lewat SLA |
| 6 | Repository layer | agar perhitungan tidak menempel pada SQL |
| 7 | Test | perhitungan yang salah lebih berbahaya daripada tidak ada perhitungan |

Prasyarat 1 dan 2 keduanya belum terpenuhi hari ini, dan keduanya adalah cacat yang sudah terverifikasi pada data nyata.

---

## 11. RENCANA PENGUJIAN

Karena engine ini menentukan penilaian kinerja orang, kesalahan hitung punya konsekuensi nyata. Pengujian bukan pelengkap.

### Unit — fungsi perhitungan murni

- kuantitas × bobot dasar
- poin dasar tanpa kuantitas
- pengali prioritas
- bonus dalam SLA dan penalti lewat SLA
- pembatas minimum dan maksimum
- kuantitas nol / negatif / kosong
- pemilihan versi aturan berdasarkan waktu
- tidak ada aturan yang cocok

### Integrasi

- ticket selesai menghasilkan tepat satu transaksi
- penyelesaian ganda tidak menghasilkan poin ganda
- item daily report menghasilkan transaksi
- pembatalan tidak menghapus baris
- hitung ulang bersifat idempoten
- perubahan aturan tidak mengubah hasil historis

### Skenario dari PRD

Kelima contoh di §4 harus menghasilkan angka yang persis sama dengan yang tertulis di PRD §33. Ini kontrak yang paling mudah diverifikasi dan paling jelas benar-salahnya.

---

## 12. YANG SENGAJA TIDAK DIRANCANG SEKARANG

- Produktivitas tingkat tim sebagai entitas tersendiri — cukup agregasi dari individu
- Bobot berbeda per gudang — tambahkan bila memang dibutuhkan
- Perhitungan waktu nyata — cukup saat pekerjaan selesai
- Faktor tingkat kesulitan — belum ada di PRD
- Penalti untuk pekerjaan yang ditolak — belum ada alur penolakan

Menambahkan ini sekarang berarti membangun kompleksitas untuk kebutuhan yang belum terbukti.