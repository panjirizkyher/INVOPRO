import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Lang = "id" | "en";

type Dict = Record<string, { id: string; en: string }>;

export const dict: Dict = {
  "app.name": { id: "INVOPRO", en: "INVOPRO" },
  "app.tagline": {
    id: "Inventory Productivity & Operations",
    en: "Inventory Productivity & Operations",
  },
  "app.heroTitle": {
    id: "Setiap pekerjaan tercatat. Setiap menit terukur.",
    en: "Every task recorded. Every minute measured.",
  },
  "app.heroDesc": {
    id: "Ticketing warehouse, SLA otomatis, dan audit trail untuk tim Inventory.",
    en: "Warehouse ticketing, automated SLA, and audit trail for the Inventory team.",
  },
  "app.fullName": {
    id: "Warehouse Inventory Productivity & Operations",
    en: "Warehouse Inventory Productivity & Operations",
  },

  "nav.dashboard": { id: "Dashboard", en: "Dashboard" },
  "nav.dailyReport": { id: "Daily Report Inventory", en: "Daily Report Inventory" },
  "nav.tickets": { id: "Ticket", en: "Tickets" },
  "nav.newTicket": { id: "Buat Ticket", en: "New Ticket" },
  "nav.myWork": { id: "Pekerjaan Saya", en: "My Work" },
  "nav.team": { id: "Tim", en: "Team" },
  "nav.masterData": { id: "Master Data", en: "Master Data" },
  "nav.templates": { id: "Template", en: "Templates" },
  "nav.operations": { id: "Operasional", en: "Operations" },
  "nav.settings": { id: "Pengaturan", en: "Settings" },

  "auth.signIn": { id: "Masuk", en: "Sign in" },
  "auth.signUp": { id: "Daftar", en: "Sign up" },
  "auth.signOut": { id: "Keluar", en: "Sign out" },
  "auth.email": { id: "Email", en: "Email" },
  "auth.password": { id: "Kata Sandi", en: "Password" },
  "auth.fullName": { id: "Nama Lengkap", en: "Full Name" },
  "auth.department": { id: "Departemen", en: "Department" },
  "auth.google": { id: "Lanjut dengan Google", en: "Continue with Google" },
  "auth.or": { id: "atau", en: "or" },
  "auth.haveAccount": { id: "Sudah punya akun?", en: "Already have an account?" },
  "auth.noAccount": { id: "Belum punya akun?", en: "Don't have an account?" },
  "auth.welcome": { id: "Selamat datang kembali", en: "Welcome back" },
  "auth.createAccount": { id: "Buat akun baru", en: "Create your account" },
  "auth.checkEmail": {
    id: "Cek email Anda untuk konfirmasi pendaftaran.",
    en: "Check your email to confirm your registration.",
  },

  "dash.title": { id: "Dashboard Operasional", en: "Operations Dashboard" },
  "dash.subtitle": {
    id: "Ringkasan pekerjaan tim Inventory hari ini",
    en: "Today's snapshot of the Inventory team",
  },
  "dash.todayTickets": { id: "Ticket Hari Ini", en: "Tickets Today" },
  "dash.open": { id: "Open", en: "Open" },
  "dash.process": { id: "Process", en: "In Process" },
  "dash.done": { id: "Done", en: "Done" },
  "dash.overdue": { id: "Overdue SLA", en: "Overdue SLA" },
  "dash.avgCompletion": { id: "Rata-rata Penyelesaian", en: "Avg. Completion" },
  "dash.trend": { id: "Tren Ticket 14 Hari", en: "Ticket Trend (14 days)" },
  "dash.byTask": { id: "Ticket per Jenis Task", en: "Tickets by Task Type" },
  "dash.heatmap": { id: "Beban per Area", en: "Load per Area" },
  "dash.recent": { id: "Aktivitas Terbaru", en: "Recent Activity" },
  "dash.myOpenWork": { id: "Pekerjaan Saya", en: "My Active Work" },
  "dash.noData": { id: "Belum ada data", en: "No data yet" },

  "ticket.list": { id: "Daftar Ticket", en: "Ticket List" },
  "ticket.listSub": {
    id: "Semua permintaan pekerjaan inventory",
    en: "All inventory work requests",
  },
  "ticket.no": { id: "No. Ticket", en: "Ticket No." },
  "ticket.date": { id: "Tanggal", en: "Date" },
  "ticket.reporter": { id: "Pelapor", en: "Reporter" },
  "ticket.warehouse": { id: "Warehouse", en: "Warehouse" },
  "ticket.area": { id: "Area", en: "Area" },
  "ticket.taskType": { id: "Jenis Task", en: "Task Type" },
  "ticket.customTask": { id: "Jenis Task Lainnya", en: "Other Task" },
  "ticket.description": { id: "Deskripsi", en: "Description" },
  "ticket.priority": { id: "Prioritas", en: "Priority" },
  "ticket.status": { id: "Status", en: "Status" },
  "ticket.pic": { id: "PIC", en: "PIC" },
  "ticket.duration": { id: "Durasi", en: "Duration" },
  "ticket.sla": { id: "Target SLA", en: "SLA Target" },
  "ticket.photos": { id: "Foto", en: "Photos" },
  "ticket.upload": { id: "Upload Foto (maks. 10)", en: "Upload Photos (max 10)" },
  "ticket.create": { id: "Buat Ticket", en: "Create Ticket" },
  "ticket.createSub": {
    id: "Isi detail pekerjaan yang dibutuhkan",
    en: "Describe the work you need",
  },
  "ticket.claim": { id: "Ambil Pekerjaan", en: "Claim" },
  "ticket.start": { id: "Mulai Proses", en: "Start Process" },
  "ticket.finish": { id: "Selesaikan", en: "Complete" },
  "ticket.reopen": { id: "Buka Kembali", en: "Reopen" },
  "ticket.timeline": { id: "Timeline & Riwayat", en: "Timeline & History" },
  "ticket.comments": { id: "Komentar", en: "Comments" },
  "ticket.writeComment": { id: "Tulis komentar...", en: "Write a comment..." },
  "ticket.send": { id: "Kirim", en: "Send" },
  "ticket.empty": { id: "Tidak ada ticket ditemukan", en: "No tickets found" },
  "ticket.claimedBy": { id: "Diambil oleh", en: "Claimed by" },
  "ticket.unassigned": { id: "Belum ada PIC", en: "Unassigned" },
  "ticket.overdue": { id: "Melewati SLA", en: "Past SLA" },
  "ticket.onTime": { id: "Dalam SLA", en: "Within SLA" },

  "common.search": { id: "Cari...", en: "Search..." },
  "common.filter": { id: "Filter", en: "Filter" },
  "common.all": { id: "Semua", en: "All" },
  "common.save": { id: "Simpan", en: "Save" },
  "common.cancel": { id: "Batal", en: "Cancel" },
  "common.back": { id: "Kembali", en: "Back" },
  "common.loading": { id: "Memuat...", en: "Loading..." },
  "common.of": { id: "dari", en: "of" },
  "common.page": { id: "Halaman", en: "Page" },
  "common.role": { id: "Role", en: "Role" },
  "common.theme": { id: "Tema", en: "Theme" },
  "common.language": { id: "Bahasa", en: "Language" },
  "common.profile": { id: "Profil", en: "Profile" },
  "common.department": { id: "Departemen", en: "Department" },
  "common.required": { id: "Wajib diisi", en: "Required" },
  "common.saved": { id: "Berhasil disimpan", en: "Saved successfully" },

  "status.open": { id: "Open", en: "Open" },
  "status.claimed": { id: "Diambil", en: "Claimed" },
  "status.process": { id: "Proses", en: "Process" },
  "status.done": { id: "Selesai", en: "Done" },
  "status.cancelled": { id: "Dibatalkan", en: "Cancelled" },

  "priority.low": { id: "Rendah", en: "Low" },
  "priority.medium": { id: "Sedang", en: "Medium" },
  "priority.high": { id: "Tinggi", en: "High" },
  "priority.critical": { id: "Kritis", en: "Critical" },

  "role.warehouse_user": { id: "Warehouse User", en: "Warehouse User" },
  "role.inventory_staff": { id: "Inventory Staff", en: "Inventory Staff" },
  "role.leader": { id: "Leader Inventory", en: "Inventory Leader" },
  "role.supervisor": { id: "Supervisor", en: "Supervisor" },
  "role.admin": { id: "Admin", en: "Admin" },
  "role.super_user": { id: "Super User", en: "Super User" },

  "settings.title": { id: "Pengaturan", en: "Settings" },
  "settings.appearance": { id: "Tampilan", en: "Appearance" },
  "settings.light": { id: "Terang", en: "Light" },
  "settings.dark": { id: "Gelap", en: "Dark" },

  "kpi.config": { id: "Konfigurasi KPI", en: "KPI Configuration" },
  "kpi.configHint": {
    id: "Target dan bobot perhitungan KPI untuk seluruh tim",
    en: "Targets and weights used to compute team KPI",
  },
  "kpi.dailyTarget": { id: "Target Poin Harian", en: "Daily Point Target" },
  "kpi.onTimeBonus": { id: "Bonus Tepat Waktu", en: "On-time Bonus" },
  "kpi.latePenalty": { id: "Penalti Terlambat", en: "Late Penalty" },
  "kpi.workingHours": { id: "Jam Kerja / Hari", en: "Working Hours / Day" },
  "kpi.score": { id: "Skor KPI", en: "KPI Score" },
  "kpi.attainment": { id: "Pencapaian Target", en: "Target Attainment" },
  "kpi.onTimeRate": { id: "Ketepatan SLA", en: "SLA On-time Rate" },
  "dash.live": { id: "Realtime", en: "Live" },
  "team.manageRoles": { id: "Kelola Role", en: "Manage Roles" },
  "team.roleUpdated": { id: "Role diperbarui", en: "Role updated" },
  "team.roleNoAccess": {
    id: "Hanya admin yang dapat mengubah role",
    en: "Only admins can change roles",
  },
  "master.title": { id: "Master Data", en: "Master Data" },
  "master.sub": {
    id: "Warehouse, area, dan jenis task beserta target SLA",
    en: "Warehouses, areas and task types with SLA targets",
  },
  "master.warehouses": { id: "Warehouse", en: "Warehouses" },
  "master.areas": { id: "Area", en: "Areas" },
  "master.taskTypes": { id: "Jenis Task", en: "Task Types" },
  "master.points": { id: "Bobot Poin", en: "Point Weight" },
  "master.slaMinutes": { id: "SLA (menit)", en: "SLA (minutes)" },
  "master.slaRules": { id: "Aturan SLA", en: "SLA Rules" },
  "master.slaRulesHint": {
    id: "Ubah target SLA dan bobot poin per jenis task. Berlaku untuk ticket baru.",
    en: "Adjust SLA target and point weight per task type. Applies to new tickets.",
  },
  "master.slaReadOnly": {
    id: "Hanya admin yang dapat mengubah aturan SLA.",
    en: "Only admins can change SLA rules.",
  },

  "dash.overdueList": { id: "Ticket Overdue SLA", en: "SLA Overdue Tickets" },
  "dash.overdueNone": {
    id: "Tidak ada ticket yang melewati SLA. Kerja bagus!",
    en: "No tickets past SLA. Nice work!",
  },
  "dash.lateBy": { id: "Terlambat", en: "Late by" },
  "dash.total": { id: "Total Ticket", en: "Total Tickets" },
  "dash.avgTime": { id: "Rata-rata Waktu", en: "Average Time" },

  "nav.productivity": { id: "Produktivitas", en: "Productivity" },
  "prod.title": { id: "Productivity Engine", en: "Productivity Engine" },
  "prod.sub": {
    id: "Skor KPI, leaderboard, dan analisis SLA tim inventory",
    en: "KPI scoring, leaderboard and SLA analytics for the inventory team",
  },
  "prod.leaderboard": { id: "Leaderboard KPI", en: "KPI Leaderboard" },
  "prod.bottom": { id: "Perlu Pendampingan", en: "Needs Coaching" },
  "prod.rank": { id: "Peringkat", en: "Rank" },
  "prod.member": { id: "Anggota", en: "Member" },
  "prod.points": { id: "Poin", en: "Points" },
  "prod.today": { id: "Produktivitas Hari Ini", en: "Today's Productivity" },
  "prod.month": { id: "Produktivitas Bulan Ini", en: "Monthly Productivity" },
  "prod.topPerformer": { id: "Top Performer", en: "Top Performer" },
  "prod.bottomPerformer": { id: "Bottom Performer", en: "Bottom Performer" },

  "chart.trend": { id: "Tren Ticket", en: "Ticket Trend" },
  "chart.productivity": { id: "Tren Produktivitas", en: "Productivity Trend" },
  "chart.kpi": { id: "Poin KPI per Jenis Task", en: "KPI Points by Task Type" },
  "chart.sla": { id: "Kepatuhan SLA", en: "SLA Compliance" },
  "chart.created": { id: "Dibuat", en: "Created" },
  "chart.completed": { id: "Selesai", en: "Completed" },




  "team.title": { id: "Tim Inventory", en: "Inventory Team" },
  "team.sub": { id: "Anggota dan role mereka", en: "Members and their roles" },
  "team.noAccess": {
    id: "Anda tidak memiliki akses ke halaman ini.",
    en: "You don't have access to this page.",
  },

  "nav.users": { id: "Pengguna", en: "Users" },
  "nav.available": { id: "Tugas Tersedia", en: "Available Tasks" },
  "nav.myTasks": { id: "Tugas Saya", en: "My Tasks" },

  "tab.all": { id: "Semua", en: "All" },
  "tab.available": { id: "Tugas Tersedia", en: "Available" },
  "tab.mine": { id: "Tugas Saya", en: "My Tasks" },
  "tab.done": { id: "Selesai", en: "Completed" },

  "ticket.claimAction": { id: "AMBIL TUGAS", en: "CLAIM TASK" },
  "ticket.completeAction": { id: "SELESAIKAN TUGAS", en: "COMPLETE TASK" },
  "ticket.confirmComplete": {
    id: "Apakah Anda yakin ingin menyelesaikan tugas ini?",
    en: "Are you sure you want to complete this task?",
  },
  "ticket.confirmCompleteHint": {
    id: "Foto bukti bersifat opsional. Durasi akan disimpan permanen.",
    en: "Proof photo is optional. Duration will be stored permanently.",
  },
  "ticket.elapsed": { id: "Berjalan", en: "Elapsed" },
  "ticket.startedAt": { id: "Mulai", en: "Started At" },
  "ticket.completedAt": { id: "Selesai", en: "Completed At" },
  "ticket.claimedAt": { id: "Diambil", en: "Claimed At" },
  "ticket.attachments": { id: "Lampiran", en: "Attachments" },
  "ticket.attachmentAdd": { id: "Tambah Lampiran", en: "Add Attachment" },
  "ticket.attachmentLimit": {
    id: "Maksimal 10 lampiran (jpg, png, webp, pdf)",
    en: "Max 10 attachments (jpg, png, webp, pdf)",
  },
  "ticket.claimed": { id: "Tugas berhasil diambil", en: "Task claimed" },
  "ticket.completed": { id: "Tugas selesai", en: "Task completed" },
  "ticket.filters": { id: "Filter", en: "Filters" },
  "ticket.noClaimPermission": {
    id: "Hanya Inventory Staff ke atas yang dapat mengambil tugas.",
    en: "Only Inventory Staff and above can claim tasks.",
  },

  "activity.ticket_created": { id: "membuat ticket", en: "created the ticket" },
  "activity.ticket_claimed": { id: "mengambil ticket", en: "claimed the ticket" },
  "activity.ticket_completed": { id: "menyelesaikan ticket", en: "completed the ticket" },
  "activity.status_change": { id: "mengubah status", en: "changed the status" },
  "activity.comment_added": { id: "menambahkan komentar", en: "added a comment" },
  "activity.attachment_uploaded": { id: "mengunggah lampiran", en: "uploaded an attachment" },
  "activity.ticket_assigned": { id: "menugaskan PIC", en: "assigned a PIC" },
  "activity.ticket_reassigned": { id: "mengganti PIC", en: "reassigned the PIC" },

  "users.title": { id: "Manajemen Pengguna", en: "User Management" },
  "users.create": { id: "Buat Pengguna", en: "Create User" },
  "users.createHint": {
    id: "Hanya Admin / Super User yang dapat membuat akun baru.",
    en: "Only Admin / Super User can create new accounts.",
  },
  "users.created": { id: "Pengguna dibuat", en: "User created" },
  "users.employeeId": { id: "NIK / Employee ID", en: "Employee ID" },

  "auth.forgot": { id: "Lupa kata sandi?", en: "Forgot password?" },
  "auth.resetSent": {
    id: "Tautan reset kata sandi telah dikirim ke email Anda.",
    en: "A password reset link has been sent to your email.",
  },
  "auth.resetTitle": { id: "Atur Kata Sandi Baru", en: "Set a New Password" },
  "auth.newPassword": { id: "Kata Sandi Baru", en: "New Password" },
  "auth.resetDone": { id: "Kata sandi berhasil diperbarui", en: "Password updated" },
  "auth.adminOnly": {
    id: "Pendaftaran ditutup. Hubungi Admin untuk membuat akun.",
    en: "Sign-ups are closed. Contact your Admin to get an account.",
  },
  "auth.invalid": {
    id: "Email atau password salah.",
    en: "Invalid email or password.",
  },
  "auth.resetSoon": {
    id: "Fitur reset kata sandi tersedia di rilis berikutnya.",
    en: "Password reset is coming in the next release.",
  },
  "auth.googleSoon": {
    id: "Login Google tersedia di rilis berikutnya — gunakan email & password.",
    en: "Google sign-in is coming in the next release — use email & password.",
  },

  "master.slaPriority": { id: "SLA per Prioritas", en: "SLA per Priority" },
  "master.slaPriorityHint": {
    id: "Target penyelesaian (menit) berdasarkan prioritas ticket.",
    en: "Completion target (minutes) based on ticket priority.",
  },

  "nav.reports": { id: "Laporan", en: "Reports" },
  "report.title": { id: "Report Center", en: "Report Center" },
  "report.sub": {
    id: "Laporan ticket, produktivitas, dan SLA dengan filter periode serta ekspor data",
    en: "Ticket, productivity and SLA reports with period filters and data export",
  },
  "report.from": { id: "Dari Tanggal", en: "From Date" },
  "report.to": { id: "Sampai Tanggal", en: "To Date" },
  "report.group": { id: "Kelompokkan", en: "Group By" },
  "report.group.day": { id: "Per Hari", en: "By Day" },
  "report.group.warehouse": { id: "Per Warehouse", en: "By Warehouse" },
  "report.group.area": { id: "Per Area", en: "By Area" },
  "report.group.taskType": { id: "Per Jenis Task", en: "By Task Type" },
  "report.group.priority": { id: "Per Prioritas", en: "By Priority" },
  "report.group.pic": { id: "Per PIC", en: "By PIC" },
  "report.exportSummary": { id: "Ekspor Ringkasan", en: "Export Summary" },
  "report.exportDetail": { id: "Ekspor Detail Ticket", en: "Export Ticket Detail" },
  "report.reset": { id: "Reset Filter", en: "Reset Filters" },
};


type I18nValue = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: keyof typeof dict | string) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

const STORAGE_KEY = "wipms.lang";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("id");

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "id" || stored === "en") setLangState(stored);
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    window.localStorage.setItem(STORAGE_KEY, l);
    document.documentElement.lang = l;
  }, []);

  const t = useCallback(
    (key: string) => {
      const entry = dict[key];
      if (!entry) return key;
      return entry[lang];
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
