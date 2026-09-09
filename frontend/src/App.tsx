import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileText,
  Inbox,
  KeyRound,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { connectTicketEvents, disconnectTicketEvents } from './lib/notify';
import TicketToast from './components/notifications/TicketToast';
import ChangePasswordModal from './components/auth/ChangePasswordModal';
import ChatWidget from './components/chat/ChatWidget';
import { ThemeProvider, useTheme } from './lib/theme';
import { I18nProvider, useI18n } from './lib/i18n';
import { Button } from './components/ui/button';
import { cn } from './lib/utils';
import LoginView from './components/auth/LoginView';
import Dashboard from './components/Dashboard';
import MasterDataView from './components/master/MasterDataView';
import ImportWizard from './components/import/ImportWizard';
import ExportButtons from './components/export/ExportButtons';
import TicketsView from './components/tickets/TicketsView';
import TicketDetail from './components/tickets/TicketDetail';
import ProductivityView from './components/productivity/ProductivityView';
import LeaderboardView from './components/leaderboard/LeaderboardView';
import ReportsView from './components/reports/ReportsView';
import TeamView from './components/team/TeamView';
import TemplatesView from './components/templates/TemplatesView';
import SettingsView from './components/settings/SettingsView';
import DailyReportPage from './components/reports/DailyReportPage';
import { useRoute, normalizeInitialRoute } from './router';

type RouteKey =
  | 'dashboard' | 'daily-report' | 'tickets' | 'productivity' | 'leaderboard' | 'reports'
  | 'master' | 'import' | 'export' | 'team' | 'templates' | 'settings' | 'tickets/new';

interface NavItem {
  key: RouteKey;
  labelKey: string;
  icon: typeof Ticket;
  perms: string[];
  tab?: 'available' | 'mine';
}

const NAV: NavItem[] = [
  { key: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, perms: ['dashboard:view', 'kpi:view_all'] },
  { key: 'daily-report', labelKey: 'nav.dailyReport', icon: FileSpreadsheet, perms: ['report:view'] },
  { key: 'tickets', labelKey: 'nav.tickets', icon: Ticket, perms: ['ticket:view_own', 'ticket:view_all'] },
  { key: 'tickets', labelKey: 'nav.available', icon: Inbox, perms: ['ticket:claim'], tab: 'available' },
  { key: 'tickets', labelKey: 'nav.myTasks', icon: ClipboardList, perms: ['ticket:claim'], tab: 'mine' },
  { key: 'tickets/new', labelKey: 'nav.newTicket', icon: Plus, perms: ['ticket:create'] },
  { key: 'productivity', labelKey: 'nav.productivity', icon: BarChart3, perms: ['kpi:view_own', 'productivity:view'] },
  { key: 'reports', labelKey: 'nav.reports', icon: FileSpreadsheet, perms: ['report:view'] },
  { key: 'team', labelKey: 'nav.users', icon: Users, perms: ['user:manage'] },
  { key: 'master', labelKey: 'nav.masterData', icon: Database, perms: ['master:view'] },
  { key: 'templates', labelKey: 'nav.templates', icon: FileText, perms: ['template:view'] },
  { key: 'settings', labelKey: 'nav.settings', icon: Settings, perms: ['config:system'] },
];

function Shell() {
  const { user, permissions, hasPerm, logout, ready, token } = useAuth();
  const { route, navigate } = useRoute();
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  // tab ticket aktif dari sidebar (Panji): 'all' | 'available' | 'mine'
  const [ticketTab, setTicketTab] = useState<'all' | 'available' | 'mine'>('all');
  // notifikasi ticket baru (SSE)
  const [toast, setToast] = useState<any>(null);
  const toastId = useRef(0);
  // modal ganti password sendiri (Panji)
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => { normalizeInitialRoute(); }, []);

  // Connect SSE + popup/bunyi saat ada ticket baru (Panji)
  useEffect(() => {
    if (!user || !token) return;
    connectTicketEvents(token, (ev) => {
      setToast({ ...ev, key: ++toastId.current });
      // event bus: halaman ticket bisa refresh list seketika
      window.dispatchEvent(new CustomEvent('invopro:ticket-new', { detail: ev }));
    });
    return () => disconnectTicketEvents();
  }, [user, token]);

  // Panji: user tanpa perm halaman aktif -> redirect ke menu pertama yg diizinkan
  // (semua hook WAJIB sebelum conditional return — rules of hooks)
  useEffect(() => {
    if (!user || !ready) return;
    const vis = NAV.filter((n) => n.perms.every((p) => (permissions || []).includes(p)));
    const home = vis.find((n) => !n.tab)?.key || 'tickets';
    const raw = ((route as string) || 'dashboard') as string;
    const canSee = raw.startsWith('tickets/') || vis.some((n) => n.key === raw && !n.tab);
    if (!canSee) navigate(home);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [user, ready, route]);

  if (!ready) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Loading…</div>;
  if (!user) return <LoginView onAuthenticated={() => navigate('dashboard')} />;

  const visible = NAV.filter((n) => hasPerm(...n.perms));
  // Panji: user tanpa perm dashboard -> render menu pertama yg diizinkan
  const homeKey = visible.find((n) => !n.tab)?.key || 'tickets';
  const rawKey = (route as RouteKey) || 'dashboard';
  const canSee = (k: string) => k.startsWith('tickets/') || visible.some((n) => n.key === k && !n.tab);
  const activeKey = canSee(rawKey) ? rawKey : homeKey;

  const go = (item: NavItem) => {
    // tab dari sidebar langsung diteruskan ke halaman Ticket (Panji)
    setTicketTab(item.tab ?? 'all');
    navigate(item.key);
    setMobileOpen(false);
  };

  const isActive = (item: NavItem) =>
    item.tab ? false : activeKey === item.key;

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-sidebar-border px-5">
        <img src="/logo-mark.png" alt="INVOPRO" className="h-10 w-10 shrink-0 object-contain" />
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold tracking-tight">{t('app.name')}</p>
          <p className="truncate text-[10px] uppercase tracking-widest opacity-60">Inventory Ops</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {visible.map((item) => (
          <button
            key={`${item.key}${item.tab ?? ''}`}
            type="button"
            onClick={() => go(item)}
            className={cn(
              'flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              isActive(item)
                ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_2px_0_0_0_var(--sidebar-primary)]'
                : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
            )}
          >
            <item.icon className="size-4 shrink-0" />
            <span className="truncate">{t(item.labelKey)}</span>
          </button>
        ))}
      </nav>

      <div className="shrink-0 border-t border-sidebar-border p-3">
        <div className="rounded-md bg-sidebar-accent/50 p-3">
          <p className="truncate text-sm font-semibold">{user.full_name || user.email}</p>
          <p className="truncate text-[11px] opacity-60">{user.email}</p>
          <span className="mt-2 inline-flex items-center rounded-full bg-sidebar-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sidebar-primary-foreground">
            {user.role_name || user.role_label || user.role || '—'}
          </span>
          <button
            type="button"
            onClick={() => setPwOpen(true)}
            className="mt-2 flex w-full items-center gap-1.5 rounded-md border border-sidebar-primary/30 px-2 py-1 text-[11px] font-semibold text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent/60"
          >
            <KeyRound className="size-3" /> Ganti Password
          </button>
        </div>
      </div>
    </div>
  );

  const renderRoute = () => {
    if (activeKey.startsWith('tickets/') && activeKey !== 'tickets/new') {
      const tid = activeKey.split('/')[1];
      return <TicketDetail id={tid} onBack={() => navigate('tickets')} />;
    }
    switch (activeKey) {
      case 'dashboard': return <Dashboard />;
      case 'daily-report': return <DailyReportPage />;
      case 'tickets': return <TicketsView key={ticketTab} initialTab={ticketTab} />;
      case 'tickets/new': return <TicketsView create />;
      case 'productivity': return <ProductivityView />;
      case 'leaderboard': return <LeaderboardView />;
      case 'reports': return <ReportsView />;
      case 'master': return <MasterDataView />;
      case 'import': return <ImportWizard />;
      case 'export': return <ExportButtons />;
      case 'team': return <TeamView />;
      case 'templates': return <TemplatesView />;
      case 'settings': return <SettingsView />;
      default: return <Dashboard />;
    }
  };

  return (
    <>
      <div className="flex min-h-screen bg-background">
        <aside className="hidden w-64 shrink-0 border-r border-sidebar-border lg:block">
          <div className="sticky top-0 h-screen">{sidebar}</div>
        </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="absolute inset-0 bg-foreground/40" onClick={() => setMobileOpen(false)} aria-hidden />
          <div className="relative z-10 w-72 max-w-[80%]">{sidebar}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 grid h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border bg-card/85 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen((v) => !v)} aria-label="Menu">
              {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </Button>
            <img src="/logo-horizontal-sm.png" alt="INVOPRO" className="hidden h-12 w-auto object-contain sm:block" />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setLang(lang === 'id' ? 'en' : 'id')} className="gap-1.5">
              <Languages className="size-4" />
              <span className="text-xs font-bold uppercase">{lang}</span>
            </Button>
            <Button variant="ghost" size="icon" onClick={toggle} aria-label={t('common.theme')}>
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => { logout(); navigate('auth'); }} aria-label={t('auth.signOut')}>
              <LogOut className="size-4" />
            </Button>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">{renderRoute()}</div>
        </main>
      </div>
    </div>

      {/* Popup notifikasi ticket baru (Panji) */}
      {toast && (
        <TicketToast
          key={toast.key}
          event={toast}
          onClose={() => setToast(null)}
        />
      )}

      {/* Modal ganti password sendiri (Panji) */}
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}

      {/* Floating chat internal (Panji, ala Chatwoot) */}
      <ChatWidget />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <Shell />
      </I18nProvider>
    </ThemeProvider>
  );
}
