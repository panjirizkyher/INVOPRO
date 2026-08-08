# WIPMS — PRODUCT REQUIREMENT DOCUMENT

**Nama:** Warehouse Inventory Productivity Management System
**Singkatan:** WIPMS
**Versi:** 1.0
**Status:** Initial Architecture / Greenfield Project
**Target:** Web Application + Android APK
**Pengguna:** Seluruh staff Warehouse dan khususnya Team Inventory

---

## 1. VISION

WIPMS adalah sistem untuk mengelola pekerjaan, ticket, produktivitas, KPI, dan reporting Team Inventory Warehouse.

Masalah yang ingin diselesaikan:

Saat ini pekerjaan Inventory dapat datang dari berbagai sumber:

- permintaan staff warehouse
- penambahan BIN
- perubahan BIN
- relokasi
- cycle count
- mark out
- investigasi selisih
- stock opname
- update master
- pekerjaan lainnya

Pekerjaan tersebut perlu:

- dicatat,
- diberikan kepada Inventory Staff,
- dikerjakan,
- memiliki waktu mulai dan selesai,
- memiliki PIC yang jelas,
- memiliki histori,
- dapat dihitung produktivitasnya,
- dapat menjadi dasar KPI,
- dapat dibuat laporan.

WIPMS menjadi **single source of truth** untuk aktivitas Inventory.

---

## 2. CORE PRINCIPLE

Arsitektur sistem harus memisahkan:

### Operational Data

Apa yang benar-benar terjadi.

Contoh:

```
Budi
Tambah BIN
25 BIN
08:15
08:42
27 menit
DONE
```

### Productivity Calculation

Bagaimana pekerjaan tersebut dinilai.

Contoh:

```
Tambah BIN
1 BIN = 1 point

25 BIN × 1
= 25 point
```

### KPI

Bagaimana productivity dibandingkan dengan target.

Contoh:

```
Target = 500 point
Actual = 575 point

Achievement = 115%
```

> Jangan menyimpan KPI sebagai pengganti data operasional.
> Data pekerjaan harus menjadi sumber utama.

---

## 3. TARGET PLATFORM

Aplikasi harus dirancang agar dapat digunakan pada:

**Web** — Desktop/laptop warehouse.

**Mobile** — Android APK.

Target penggunaan mobile:

- membuat ticket
- melihat ticket
- claim task
- update task
- upload foto
- menyelesaikan task
- melihat tugas sendiri

Dashboard/report kompleks lebih dioptimalkan untuk desktop.

---

## 4. RECOMMENDED TECHNOLOGY STACK

Untuk proyek dari nol di VS Code:

| Layer | Teknologi |
|---|---|
| Frontend | Flutter |
| Backend | Supabase |
| Database | PostgreSQL |
| Authentication | Supabase Auth |
| File Storage | Supabase Storage |
| Realtime | Supabase Realtime |
| Source Control | Git + GitHub |
| Development | VS Code |
| AI Developer | AI Agent melalui VS Code |

Alasan menggunakan Flutter:

```
             WIPMS
               │
       ┌───────┴───────┐
       │               │
      Web            Android
       │               │
       └───────┬───────┘
               │
           Supabase
               │
          PostgreSQL
```

Satu codebase dapat digunakan untuk Web dan Android.

---

## 5. USER TYPES — Warehouse User

Pengguna umum warehouse.

**Dapat:**

- login
- membuat ticket
- melihat ticket yang dibuat
- melihat status
- memberikan komentar
- upload attachment
- melihat histori ticket sendiri

**Tidak dapat:**

- claim task sebagai Inventory
- melihat KPI team
- mengubah KPI
- melihat productivity seluruh team
- mengelola user

---

## 6. INVENTORY STAFF

Dapat:

- melihat ticket yang tersedia
- claim task
- mengerjakan task
- melihat timer
- upload bukti
- komentar
- menyelesaikan task
- melihat tugas sendiri
- melihat histori pekerjaan
- melihat productivity sendiri

---

## 7. LEADER

Semua hak Inventory Staff.

Tambahan:

- melihat seluruh task team
- assign task
- reassign task
- monitoring SLA
- melihat productivity team
- monitoring pekerjaan staff

---

## 8. SUPERVISOR

Semua hak Leader.

Tambahan:

- KPI
- Productivity
- seluruh report
- export
- monitoring performa team

---

## 9. ADMIN

Memiliki akses administrasi:

- User Management
- Role
- Warehouse
- Area
- Master Data
- Configuration

---

## 10. SUPER USER

Full access. Termasuk:

- User
- Role
- Permission
- Master Data
- KPI Configuration
- Productivity Rules
- SLA
- System Configuration

---

## 11. AUTHENTICATION

Authentication menggunakan:

**Primary:** Email + Password

**Optional:** Google OAuth

User session harus persistent.

Setelah refresh browser: **User tetap login**

Logout: **Session dihancurkan → kembali Login**

---

## 12. ROLE-BASED ACCESS CONTROL

RBAC harus diterapkan pada:

**UI** — Menu yang tidak boleh diakses tidak ditampilkan.

**Route** — User tidak dapat membuka URL secara manual.

**Backend** — Database/API tetap harus menolak request yang tidak memiliki permission.

> UI hiding bukan security.

---

## 13. MAIN MODULES

```
WIPMS
│
├── Authentication
├── Dashboard
├── Ticketing
├── My Tasks
├── Productivity
├── KPI
├── Daily Reports
├── Report Center
├── Master Data
├── Excel Center
├── Notifications
├── User Management
├── Configuration
└── Audit Trail
```

Tidak semuanya harus dibuat pada Phase 1.

---

## 14. TICKETING

Ticket adalah pusat aktivitas operasional.

Ticket dapat dibuat oleh: semua Warehouse User.

---

## 15. CREATE TICKET

Field:

- Ticket Number
- Title
- Description
- Reporter
- Warehouse
- Area
- Task Type
- Priority
- Attachment
- Created At
- SLA Target

---

## 16. TASK TYPE

Default:

- Tambah BIN
- Hapus BIN
- Update BIN
- Relokasi Barang
- Cycle Count
- Stock Opname
- Mark Out
- Investigasi Selisih
- Label BIN
- Update Master
- Lainnya

Task Type harus berasal dari **Master Data**.

Jika `Lainnya` → munculkan **Custom Task Name**.

---

## 17. PRIORITY

- LOW
- MEDIUM
- HIGH
- CRITICAL

Priority dapat dikonfigurasi Super User.

---

## 18. TICKET NUMBER

Format:

```
WIP-YYYYMMDD-0001
```

Contoh:

```
WIP-20260808-0001
WIP-20260808-0002
WIP-20260808-0003
```

Harus unique.

---

## 19. TICKET WORKFLOW

```
OPEN
  │
  │ Claim
  ▼
PROCESS
  │
  │ Complete
  ▼
DONE
```

Tidak boleh lompat status sembarangan.

---

## 20. CLAIM TASK

Ticket OPEN: `PIC = NULL`

Inventory Staff melihat: **AMBIL TUGAS**

Ketika diambil:

```
assigned_to = current user
claimed_at  = NOW()
started_at  = NOW()
status      = PROCESS
```

---

## 21. ONE TASK = ONE PIC

Satu ticket hanya memiliki satu PIC aktif.

Jika `assigned_to != NULL` staff lain tidak dapat mengambilnya.

Database harus menangani **race condition**.

---

## 22. TIMER

Timer dimulai saat `PROCESS` berdasarkan `started_at`.

Timer tidak boleh bergantung hanya pada JavaScript memory.

Jika browser: refresh / ditutup / login kembali → durasi tetap benar.

---

## 23. COMPLETE TASK

Saat PIC menyelesaikan:

```
completed_at = NOW()
status       = DONE
```

Hitung:

```
processing_duration_seconds = completed_at - started_at
```

Simpan hasilnya.

---

## 24. PRODUCTIVITY DATA

Setiap pekerjaan selesai minimal menghasilkan:

- User
- Task Type
- Quantity
- Start Time
- Finish Time
- Duration
- Warehouse
- Area
- Priority
- SLA
- Status

Quantity penting karena `Cycle Count 100 lokasi` berbeda nilainya dengan `Cycle Count 20 lokasi`.

---

## 25. OPTIONAL COMPLETION EVIDENCE

Foto bukti tidak wajib.

Namun Inventory Staff dapat upload: foto, screenshot, dokumen — setelah pekerjaan selesai.

---

## 26. COMMENTS

Ticket memiliki comment thread.

Setiap comment: User, Message, Timestamp, Attachment.

---

## 27. TIMELINE

Semua aktivitas ticket dicatat.

```
08:47  Panji membuat ticket        OPEN
09:05  Budi mengambil ticket       OPEN → PROCESS
09:32  Budi menyelesaikan ticket   PROCESS → DONE
```

---

## 28. AUDIT TRAIL

Audit system mencatat:

CREATE, UPDATE, CLAIM, ASSIGN, REASSIGN, STATUS_CHANGE, COMMENT, UPLOAD, COMPLETE, LOGIN, LOGOUT

Data: User, Action, Entity, Entity ID, Old Value, New Value, Timestamp

---

## 29. SLA

SLA configurable. Contoh default:

```
LOW       4 jam
MEDIUM    2 jam
HIGH      1 jam
CRITICAL  30 menit
```

SLA harus dapat diubah tanpa mengubah source code.

---

## 30. OVERDUE

Jika `NOW > SLA Target` dan `status != DONE` maka `OVERDUE = TRUE`.

---

## 31. NOTIFICATION

Notification system disiapkan sejak awal.

Event: Ticket Created, Ticket Assigned, Ticket Claimed, Comment Added, Ticket Completed, Ticket Overdue

Channel awal: **In-App Notification**

Arsitektur harus memungkinkan penambahan: Email, Push Notification, Telegram di masa depan.

---

## 32. MASTER DATA

Warehouse, Area, Zone, Rack, BIN, Item, Department, Task Type, Priority, SLA, Report Type

---

## 33. PRODUCTIVITY ENGINE

Productivity engine harus configurable. Contoh:

```
Ticket selesai       = 1 point
Cycle Count          1 lokasi = 1 point
Mark Out             1 item   = 0.5 point
Relocation           1 lokasi = 2 point
Tambah BIN           1 BIN    = 1 point
```

> Bobot tidak boleh hardcoded.

---

## 34. KPI ENGINE

KPI berasal dari productivity. Contoh:

```
Target Monthly  500 point
Actual          575 point
Achievement     115%
```

Formula KPI harus configurable.

---

## 35. LEADERBOARD

Ranking berdasarkan: Daily, Weekly, Monthly, Yearly

Metric: Total Point, Ticket Completed, Average Completion Time, KPI Achievement, SLA Achievement

---

## 36. DAILY REPORTS

Report operasional: Cycle Count, Stock Opname, Mark Out, Relocation, Adjustment, Investigation, Bin Creation, Bin Deletion

Setiap report harus bisa menghasilkan data productivity.

---

## 37. REPORT CENTER

Report: Ticket Report, Productivity Report, KPI Report, Cycle Count Report, Mark Out Report, Relocation Report, Stock Opname Report, Adjustment Report, User Performance, Warehouse Performance, SLA Report, Audit Report

Filter: Date, Warehouse, Area, User, Task Type, Status, Priority

---

## 38. EXCEL CENTER

**Import:** Master BIN, Master Item, Cycle Count, Daily Report, Task, Warehouse, Area, User

**Export:** Ticket, Productivity, KPI, Reports, Dashboard Data

Import harus memiliki: Template, Upload, Validation, Preview, Error Report, Confirm Import, Import History

---

## 39. DASHBOARD

**Cards:** Total Ticket, Open, Process, Done, Overdue, Average Completion Time, Productivity Today, Productivity This Month, KPI Achievement

**Charts:** Ticket Trend, Productivity Trend, Cycle Count, Task Type Distribution, SLA Performance, KPI Achievement

**Leaderboard:** Top Performer, Bottom Performer

---

## 40. PERSONAL DASHBOARD

Inventory Staff memiliki dashboard:

My Open Tasks, My Completed Tasks, My Productivity, My KPI, My Ranking, Average Completion Time, SLA Achievement

---

## 41. DATABASE ARCHITECTURE

Initial entities:

```
profiles
roles
permissions
role_permissions

warehouses
areas
zones
racks
bins
items

task_types
priorities
sla_rules

tickets
ticket_attachments
ticket_comments
ticket_activities

notifications
audit_logs

productivity_rules
productivity_records

kpi_rules
kpi_records

daily_reports
daily_report_items

import_jobs
import_errors
```

---

## 42. IMPORTANT DATABASE PRINCIPLE

Jangan membuat `productivity_points` sebagai satu-satunya sumber data.

Simpan **Operational Fact** dan **Calculated Result** secara terpisah.

Contoh:

```
Operational   Cycle Count 100 locations
Rule          1 location = 1 point
Result        100 points
```

Jika rule berubah menjadi `1 location = 1.5 point`, hasil dapat dihitung ulang.

---

## 43. ARCHITECTURE

Gunakan modular architecture.

```
lib/
│
├── core/
│   ├── config/
│   ├── theme/
│   ├── routing/
│   ├── error/
│   ├── utils/
│   └── constants/
│
├── features/
│   ├── auth/
│   ├── dashboard/
│   ├── tickets/
│   ├── productivity/
│   ├── kpi/
│   ├── reports/
│   ├── master_data/
│   ├── notifications/
│   ├── users/
│   └── settings/
│
├── data/
│   ├── models/
│   ├── repositories/
│   └── services/
│
└── shared/
    ├── widgets/
    └── components/
```

Jangan membuat satu file besar berisi seluruh aplikasi.

---

## 44. API / DATA ACCESS

UI tidak boleh langsung mencampur UI + SQL + business logic.

Pisahkan:

```
UI
 ↓
Controller / State
 ↓
Service
 ↓
Repository
 ↓
Supabase
```

---

## 45. BUSINESS LOGIC

Contoh: **Claim Ticket** bukan sekadar `UPDATE tickets`, tetapi:

```
Validate Permission
↓
Validate Status
↓
Validate PIC
↓
Atomic Claim
↓
Create Activity
↓
Create Notification
```

---

## 46. ERROR HANDLING

Semua error harus user-friendly.

✅ `Ticket sudah diambil user lain.`

❌ `PostgrestException...`

---

## 47. OFFLINE CONSIDERATION

Karena digunakan di warehouse, arsitektur harus siap untuk kondisi koneksi buruk.

**Phase awal:** network detection, retry, loading state, error state

**Future:** offline ticket creation, offline scan, sync queue

Jangan implementasi offline penuh pada Phase 1.

---

## 48. RESPONSIVE

**Desktop:** Dashboard, Tables, Reports, KPI, Configuration

**Mobile:** Ticket, Claim, Comment, Photo, Complete, Notification

---

## 49. UI DESIGN

Pertahankan identitas dari prototype WIPMS:

- Navy Blue
- White
- Light Gray
- Orange Accent

Style: Clean, Enterprise, Warehouse/Operations oriented, tidak terlalu banyak dekorasi, mudah dibaca, tombol besar pada mobile, status jelas.

---

## 50. GLOBAL NAVIGATION

```
WIPMS

Dashboard

Operations
 ├── Tickets
 ├── My Tasks
 └── Daily Report

Performance
 ├── Productivity
 ├── KPI
 └── Leaderboard

Reports
 ├── Ticket Report
 ├── Productivity Report
 ├── KPI Report
 ├── Cycle Count
 ├── Mark Out
 ├── Relocation
 └── Other Reports

Master Data
 ├── Warehouse
 ├── Area
 ├── BIN
 ├── Item
 └── Task Type

Administration
 ├── Users
 ├── Roles
 ├── Configuration
 └── Audit Trail
```

Menu ditampilkan berdasarkan permission.

---

## 51. NON-FUNCTIONAL REQUIREMENTS

| Aspek | Requirement |
|---|---|
| Secure | RBAC + RLS |
| Scalable | Tidak bergantung pada hardcoded data |
| Maintainable | Modular architecture |
| Auditable | Semua aktivitas penting tercatat |
| Responsive | Desktop + Mobile |
| Performant | Pagination dan query teroptimasi |
| Reliable | Error handling + retry |

---

## 52. DEVELOPMENT PRINCIPLES

AI Developer Agent wajib mengikuti prinsip:

1. Jangan mengubah fitur yang tidak berhubungan dengan task.
2. Jangan menghapus file tanpa alasan.
3. Jangan membuat dummy data untuk menggantikan backend.
4. Jangan hardcode user.
5. Jangan hardcode role.
6. Jangan hardcode KPI.
7. Jangan hardcode SLA.
8. Jangan menaruh business logic berat di UI.
9. Jangan membuat duplicate component jika reusable component sudah tersedia.
10. Setiap perubahan harus bisa dijelaskan.
11. Jalankan test setelah perubahan.
12. Perbaiki error sebelum lanjut ke task berikutnya.
13. Jangan mengimplementasikan banyak modul sekaligus.
14. Satu task = satu perubahan terkontrol.

---

## 53. DEVELOPMENT PHASES

### PHASE 0 — PROJECT FOUNDATION
Flutter, Supabase, Git, GitHub, Environment, Architecture, Theme, Routing

### PHASE 1 — AUTH + RBAC
Login, Logout, Session, Forgot Password, Profiles, Roles, Permissions, Protected Routes, RLS

### PHASE 2 — TICKETING CORE
Create Ticket, Ticket List, Ticket Detail, Task Type, Priority, Attachment, Comment, Timeline

### PHASE 3 — WORKFLOW ENGINE
Claim, PIC, Open, Process, Done, Timer, Duration, SLA, Overdue, Audit Trail

### PHASE 4 — MASTER DATA
Warehouse, Area, Zone, Rack, BIN, Item, Task Type, SLA, Priority

### PHASE 5 — PRODUCTIVITY ENGINE
Quantity, Productivity Rules, Productivity Calculation, Daily Productivity, Monthly Productivity, User Productivity

### PHASE 6 — KPI ENGINE
Target, Achievement, KPI Rules, KPI Calculation, KPI History

### PHASE 7 — DASHBOARD
Operational Dashboard, Productivity Dashboard, KPI Dashboard, Leaderboard, Charts

### PHASE 8 — DAILY REPORT
Cycle Count, Mark Out, Relocation, Stock Opname, Adjustment, Investigation

### PHASE 9 — EXCEL
Import, Template, Validation, Preview, Export, Import History

### PHASE 10 — NOTIFICATION
In-App, Email, Push, Telegram

### PHASE 11 — MOBILE / APK
Android Build, Camera, Gallery, Barcode, QR Scanner, Push Notification

### PHASE 12 — ADVANCED (Future)
SAP Integration, ERP Integration, Power BI, Barcode, QR, RFID, Offline Mode, Advanced Analytics, AI Assistant

---

## 54. PHASE 1 ACCEPTANCE CRITERIA

> Jangan lanjut Phase 2 sebelum semua ini berhasil.

**Authentication**
- [ ] User dapat login.
- [ ] User dapat logout.
- [ ] Session persistent.
- [ ] Role berasal dari database.

**RBAC**
- [ ] Warehouse User tidak dapat membuka management.
- [ ] Inventory Staff dapat melihat task.
- [ ] Leader dapat melihat team.
- [ ] Admin dapat mengelola user.
- [ ] Super User memiliki full access.

**Ticket**
- [ ] Warehouse User membuat ticket.
- [ ] Ticket tersimpan di PostgreSQL.
- [ ] Ticket memiliki nomor unique.
- [ ] Ticket memiliki status OPEN.

**Claim**
- [ ] Inventory Staff melihat ticket OPEN.
- [ ] Inventory Staff dapat Claim.
- [ ] PIC otomatis terisi.
- [ ] Status menjadi PROCESS.
- [ ] Staff kedua tidak dapat mengambil ticket yang sama.

**Timer**
- [ ] Timer mulai saat Claim.
- [ ] Refresh tidak mereset timer.
- [ ] Start timestamp tersimpan.

**Completion**
- [ ] PIC dapat menyelesaikan.
- [ ] Status menjadi DONE.
- [ ] Completion timestamp tersimpan.
- [ ] Duration tersimpan.

**Audit**
- [ ] Create tercatat.
- [ ] Claim tercatat.
- [ ] Complete tercatat.
- [ ] Comment tercatat.
- [ ] Attachment tercatat.

---

## 55. DEFINITION OF DONE

Sebuah fitur dianggap selesai hanya jika:

```
Code selesai
      ↓
Database selesai
      ↓
Security selesai
      ↓
UI selesai
      ↓
Error handling
      ↓
Test
      ↓
Manual verification
      ↓
Git commit
```

Bukan sekadar: _"halamannya sudah terlihat."_

---

## 56. PERAN AI DEVELOPER

AI yang bekerja di VS Code harus diperlakukan sebagai **Software Engineer**, bukan sekadar generator kode.

AI wajib:

- membaca repository sebelum mengubahnya,
- memahami architecture,
- membuat implementation plan,
- mengerjakan task,
- menjalankan test,
- membaca error,
- memperbaiki error,
- memeriksa regression,
- memberikan summary,
- menunggu task berikutnya.

AI tidak boleh langsung membangun seluruh roadmap sekaligus.

---

## 57. PERAN SYSTEM ARCHITECT

Saya akan membantu mengontrol:

```
Architecture
↓
Database Design
↓
Business Logic
↓
Development Order
↓
AI Prompts
↓
Code Review
↓
Bug Investigation
↓
Acceptance Test
```

Sedangkan AI di VS Code bertugas sebagai **implementer**.

---

## 58. GOLDEN RULE

Jangan mengejar banyak fitur terlebih dahulu.

**Prioritas:**

```
CORRECT
↓
SECURE
↓
STABLE
↓
SCALABLE
↓
FAST
↓
BEAUTIFUL
```

**Bukan:**

```
Banyak fitur
↓
UI bagus
↓
Backend belakangan
```

---

## STRUKTUR AKHIR YANG KITA TUJU

```
                         WIPMS
                          │
              ┌───────────┴───────────┐
              │                       │
          WAREHOUSE                INVENTORY
             USER                     TEAM
              │                       │
              │                       │
         CREATE TICKET          CLAIM TASK
              │                       │
              └───────────┬───────────┘
                          ↓
                         OPEN
                          ↓
                        PROCESS
                          ↓
                     TIMER RUNNING
                          ↓
                         DONE
                          ↓
                  OPERATIONAL DATA
                          │
             ┌────────────┼────────────┐
             ↓            ↓            ↓
        PRODUCTIVITY     REPORT        KPI
             │            │            │
             └────────────┼────────────┘
                          ↓
                     DASHBOARD
                          ↓
                     MANAGEMENT
```
