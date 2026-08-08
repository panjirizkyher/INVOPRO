# WIPMS — KPI ENGINE DESIGN

**Versi:** 1.0
**Status:** Design only — tidak ada implementasi
**Requirement:** [`docs/PRD.md`](./PRD.md) §2, §34, §35, §40
**Bergantung pada:** [`PRODUCTIVITY_ENGINE_DESIGN.md`](./PRODUCTIVITY_ENGINE_DESIGN.md)

---

## 1. POSISI DALAM RANTAI

```
tickets · daily_report_items          FAKTA
            │
            ▼
  productivity_transactions           POIN PER PEKERJAAN
            │
            │  agregasi per user × periode (WIB)
            ▼
       kpi_results                    ACTUAL vs TARGET
            │
            ▼
 dashboard · leaderboard · report     TAMPILAN
```

### Satu aturan yang tidak boleh dilanggar

**KPI membaca `productivity_transactions`. KPI tidak pernah membaca ticket langsung.**

Ini yang menjaga pemisahan PRD §2. Begitu KPI mulai menghitung sendiri dari ticket, dua sumber kebenaran muncul dan angkanya akan berbeda.

### Kondisi sekarang melewati lapisan tengah

Saat ini poin ditulis langsung ke tabel skor KPI ketika ticket selesai — lapisan produktivitas dilewati. Akibatnya:

- KPI menyimpan satu baris per ticket, bukan agregat per periode
- Tidak ada pembanding target sama sekali, sehingga *achievement* tidak pernah dihitung
- Kuantitas tidak ikut, karena memang belum ada di ticket
- Rata-rata waktu penyelesaian selalu nol, karena durasi tidak pernah tersimpan

Dari 6 ticket yang ada, hanya 1 yang punya baris skor. Angka dashboard yang tampil sekarang tidak dapat dipercaya.

---

## 2. PRINSIP

| # | Prinsip |
|---|---|
| 1 | KPI adalah **hasil turunan**, selalu dapat dibangun ulang dari transaksi produktivitas |
| 2 | Target dan formula **configurable**, tidak pernah hardcoded (PRD §34) |
| 3 | Periode dievaluasi dalam **WIB**, bukan UTC |
| 4 | Aturan KPI **berversi** — perubahan target tidak menulis ulang sejarah |
| 5 | Snapshot target disimpan bersama hasil, agar capaian lama tetap dapat dijelaskan |
| 6 | Kehilangan `kpi_results` tidak berarti kehilangan data — ia cache berkinerja |

---

## 3. METRIK

Delapan metrik yang diminta PRD §35 dan §40:

| Metrik | Rumus | Sumber |
|---|---|---|
| **Produktivitas harian** | jumlah poin, `period_date` = hari ini | transaksi |
| **Produktivitas bulanan** | jumlah poin dalam bulan berjalan | transaksi |
| **Capaian target** | `actual_points / target_points × 100` | transaksi + aturan KPI |
| **Tingkat penyelesaian** | `tickets_completed / tickets_assigned × 100` | ticket |
| **Rata-rata waktu selesai** | rata-rata durasi pemrosesan | ticket |
| **Capaian SLA** | `sla_met / (sla_met + sla_missed) × 100` | transaksi |
| **Top performer** | peringkat 1 berdasarkan metrik terpilih | hasil KPI |
| **Bottom performer** | peringkat terakhir | hasil KPI |

### Contoh PRD §34

```
Target bulanan   500 point
Actual           575 point
Achievement      575 / 500 × 100 = 115%
```

### Catatan pada tingkat penyelesaian

`tickets_assigned` dihitung sebagai ticket yang pernah di-PIC-kan pada orang tersebut dalam periode itu, bukan yang sedang ditugaskan saat query dijalankan. Kalau tidak, angkanya berubah setiap kali ada penugasan ulang — dan laporan bulan lalu bisa berbeda setiap kali dibuka.

### Catatan pada rata-rata waktu

Hanya menghitung ticket yang benar-benar selesai dan punya durasi tersimpan. Ticket yang masih berjalan tidak boleh ikut, karena akan menarik rata-rata ke bawah secara palsu.

---

## 4. PERIODE

| Tipe | Kunci | Rentang |
|---|---|---|
| DAILY | `2026-08-08` | 00:00–23:59 WIB |
| WEEKLY | `2026-W32` | Senin–Minggu WIB |
| MONTHLY | `2026-08` | tanggal 1 – akhir bulan WIB |
| YEARLY | `2026` | 1 Jan – 31 Des WIB |

Semua bersandar pada `period_date` yang sudah tersimpan di transaksi produktivitas dalam WIB. KPI tidak melakukan konversi zona waktu sendiri — konversi terjadi sekali, saat transaksi ditulis.

### Periode terkunci

Periode yang sudah lewat dan diverifikasi dapat ditandai final. Setelah final, hasilnya tidak berubah meskipun ada perhitungan ulang, kecuali dibuka kembali secara eksplisit oleh Super User dan tercatat di audit.

Tanpa ini, laporan kinerja bulan lalu bisa berubah diam-diam ketika seseorang mengubah aturan — dan itu merusak kepercayaan pada angkanya.

---

## 5. ATURAN KPI

Yang dapat dikonfigurasi Super User (PRD §34):

| Parameter | Contoh |
|---|---|
| Cakupan | per user / per role / per tim / per gudang / global |
| Tipe periode | harian, mingguan, bulanan, tahunan |
| Target poin | 500 |
| Target tingkat penyelesaian | 95% |
| Target capaian SLA | 90% |
| Target rata-rata waktu | 3600 detik |
| Formula capaian | dapat diubah |
| Bobot antar-metrik | poin 60%, SLA 25%, penyelesaian 15% |
| Masa berlaku | mulai kapan berlaku |

### Pemilihan aturan

```
1. Aturan khusus user tersebut, yang berlaku pada periode itu
2. Jika tidak ada → aturan untuk role-nya
3. Jika tidak ada → aturan gudangnya
4. Jika tidak ada → aturan global
5. Jika tetap tidak ada → hasil tetap dihitung,
   tetapi tanpa target; capaian ditandai tidak tersedia
```

Langkah 5 disengaja: ketiadaan target tidak boleh membuat produktivitas ikut hilang dari laporan.

### Skor gabungan

Bila beberapa metrik digabung:

```
skor = (capaian_poin × bobot_poin)
     + (capaian_sla × bobot_sla)
     + (tingkat_penyelesaian × bobot_penyelesaian)
```

Total bobot harus 100. Divalidasi saat aturan disimpan, bukan saat dihitung.

---

## 6. SIKLUS PERHITUNGAN

```
Pemicu
  ├── terjadwal        (mis. tiap malam untuk hari sebelumnya)
  ├── setelah transaksi (tandai periode terkait perlu dihitung ulang)
  └── manual            (Super User, tercatat di audit)
        │
        ▼
Untuk tiap user × periode:
        │
  1. Ambil aturan KPI yang berlaku
  2. Jumlahkan poin dari transaksi produktivitas (yang tidak dibatalkan)
  3. Hitung metrik ticket: selesai, ditugaskan, rata-rata durasi
  4. Hitung metrik SLA
  5. Hitung capaian terhadap target
  6. Simpan hasil + SNAPSHOT TARGET
        │
        ▼
  7. Hitung peringkat untuk seluruh user dalam periode itu
```

### Sifat yang diperlukan

- **Idempoten** — menjalankan dua kali menghasilkan keadaan yang sama
- **Terbatas cakupan** — per periode, bukan selalu seluruh sejarah
- **Aman diulang** — kegagalan di tengah tidak meninggalkan hasil separuh jadi
- **Tercatat** — perhitungan manual masuk audit log

### Mengapa target di-snapshot

Bila target bulan Agustus adalah 500 lalu diubah menjadi 600 pada September, capaian Agustus harus tetap dibaca terhadap 500. Menyimpan target bersama hasil membuat ini otomatis benar, tanpa perlu menelusuri versi aturan setiap kali laporan dibuka.

---

## 7. LEADERBOARD (PRD §35)

Peringkat berdasarkan periode: harian, mingguan, bulanan, tahunan.

Metrik yang dapat dipilih:

- total poin
- jumlah ticket selesai
- rata-rata waktu penyelesaian *(makin kecil makin baik)*
- capaian KPI
- capaian SLA

### Aturan tampilan

| Aturan | Alasan |
|---|---|
| Hanya user aktif dengan aktivitas di periode itu | user tanpa pekerjaan bukan "peringkat terakhir" |
| Nilai sama mendapat peringkat sama | hindari urutan sembarang |
| Bottom performer hanya untuk yang punya aktivitas | mencegah salah tafsir |
| Peringkat mengikuti cakupan hak akses | staff tidak melihat lintas gudang yang bukan wilayahnya |

Poin ketiga penting secara manusiawi: menempatkan orang di posisi terbawah karena sedang cuti adalah kesalahan data, bukan kesalahan kinerja.

---

## 8. DASHBOARD PERSONAL (PRD §40)

Yang dilihat Inventory Staff tentang dirinya sendiri:

| Bagian | Sumber |
|---|---|
| Tugas terbuka | ticket berstatus PROCESS dengan PIC dirinya |
| Tugas selesai | ticket DONE dalam periode |
| Produktivitas saya | jumlah poin periode berjalan |
| KPI saya | capaian terhadap target |
| Peringkat saya | posisi dalam periode |
| Rata-rata waktu selesai | durasi rata-rata |
| Capaian SLA | persentase tepat waktu |

Semua dibatasi pada data milik sendiri, di-enforce backend — bukan sekadar difilter di UI.

Rincian transaksi harus dapat dibuka, lengkap dengan catatan perhitungannya. Staff berhak tahu poinnya datang dari mana. Angka tanpa penjelasan menimbulkan sengketa yang tidak perlu.

---

## 9. STRUKTUR LAYANAN

```
KpiService
 ├── resolveRule(userId, periodType, at)   → aturan yang berlaku
 ├── computeForUser(userId, period)        → satu hasil, tanpa menulis
 ├── recordResults(period)                 → hitung + simpan seluruh user
 ├── rankPeriod(periodType, periodKey)     → isi peringkat
 └── recalculate(scope)                    → job hitung ulang

KpiRuleService
 ├── listRules(filter)
 ├── createVersion(payload)                → berversi, tidak menimpa
 ├── validateWeights(payload)              → total bobot = 100
 └── validateNoOverlap(scope, range)

KpiQueryService                            → hanya baca
 ├── getPersonal(userId, period)
 ├── getTeam(filter)
 └── getLeaderboard(periodType, key, metric)
```

Pemisahan yang sama seperti productivity engine: `computeForUser()` murni dan dapat diuji tanpa database; penulisan dipisahkan ke `recordResults()`.

`KpiQueryService` sengaja dipisah agar jalur baca dashboard tidak pernah tidak sengaja memicu penulisan.

---

## 10. KASUS YANG HARUS DITANGANI

| Kasus | Perilaku yang benar |
|---|---|
| User tanpa aktivitas di periode | poin nol, capaian nol, **tidak masuk leaderboard** |
| Tidak ada aturan KPI yang cocok | tetap hitung produktivitas; capaian ditandai tidak tersedia |
| Target bernilai nol | jangan bagi; tandai capaian tidak tersedia |
| Transaksi dibatalkan setelah KPI dihitung | tandai periode perlu dihitung ulang |
| Aturan berubah di tengah periode | pakai aturan yang berlaku pada akhir periode |
| Periode sudah final | perhitungan ulang dilewati kecuali dibuka eksplisit |
| User dinonaktifkan | hasil historisnya tetap ada, tidak muncul di leaderboard berjalan |
| Ticket lintas tengah malam | ikut `period_date` transaksi, bukan waktu mulai |
| Belum ada ticket yang selesai | rata-rata waktu ditandai tidak tersedia, **bukan nol** |

Kasus terakhir sering diabaikan: menampilkan "0 detik" untuk data yang belum ada memberi kesan kinerja sempurna. Yang benar adalah menyatakan datanya belum tersedia.

---

## 11. PRASYARAT

KPI engine **tidak dapat dibangun** sebelum:

| # | Prasyarat | Status |
|---|---|---|
| 1 | `productivity_transactions` tersedia dan terisi | belum ada |
| 2 | Kuantitas ikut dalam perhitungan | kolomnya belum ada |
| 3 | Durasi pemrosesan tersimpan benar | saat ini selalu kosong |
| 4 | SLA per prioritas terkonfigurasi | model sekarang per task type |
| 5 | Tabel aturan dan hasil KPI sesuai desain | struktur sekarang per-ticket |
| 6 | Repository layer | belum ada |
| 7 | Test | belum ada |

Membangun KPI sebelum lapisan produktivitas benar akan mengulang kesalahan yang sama: angka yang tidak dapat dijelaskan dan tidak dapat dihitung ulang.

---

## 12. RENCANA PENGUJIAN

### Unit

- capaian = actual / target × 100
- target nol → tidak dibagi
- tingkat penyelesaian
- capaian SLA
- skor gabungan berbobot
- pemilihan aturan berjenjang (user → role → gudang → global)
- batas periode dalam WIB

### Integrasi

- transaksi produktivitas teragregasi benar ke hasil KPI
- perhitungan ulang idempoten
- transaksi dibatalkan → hasil menyesuaikan
- periode final tidak berubah
- peringkat konsisten saat nilai sama
- user tanpa aktivitas tidak muncul di leaderboard

### Skenario PRD

Contoh PRD §34 — target 500, actual 575, capaian 115% — harus menghasilkan angka persis. Ini kontrak paling sederhana dan paling jelas untuk diverifikasi.

---

## 13. YANG SENGAJA TIDAK DIRANCANG SEKARANG

- Target per individu yang dinegosiasikan manual
- Kurva penilaian relatif antar-staff
- Prediksi capaian akhir bulan
- Penilaian kualitas selain kecepatan dan kuantitas
- Insentif atau perhitungan bonus

Semuanya bergantung pada kebijakan HR yang belum ada di PRD. Menambahkannya sekarang berarti menebak.