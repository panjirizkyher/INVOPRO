import DailyInventoryPanel from './DailyInventoryPanel';

/** Halaman Daily Report Inventory (Panji) — menu utama sidebar. */
export default function DailyReportPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header>
        <h2 className="text-xl font-extrabold tracking-tight">Daily Report Inventory</h2>
        <p className="text-sm text-muted-foreground">Rangkuman report inventory harian — upload file, semua angka otomatis terupdate</p>
      </header>
      <DailyInventoryPanel />
    </div>
  );
}
