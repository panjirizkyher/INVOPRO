import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';

// Presentation-only semantic badges — visual language ported from WIPMS-LOVA.
// Colors map status/priority strings to the Lovable token palette.
// No business logic; labels come from the shared i18n dictionary.

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-info/12 text-info border-info/30',
  claimed: 'bg-accent-soft text-accent border-accent/35',
  process: 'bg-warning/15 text-warning-foreground border-warning/40 dark:text-warning',
  done: 'bg-success/12 text-success border-success/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-muted text-muted-foreground border-border',
  medium: 'bg-info/12 text-info border-info/30',
  high: 'bg-accent-soft text-accent border-accent/35',
  critical: 'bg-destructive/12 text-destructive border-destructive/30',
};

function Pill({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  return <Pill className={STATUS_STYLES[status] ?? STATUS_STYLES['cancelled']}>{t(`status.${status}`)}</Pill>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  const { t } = useI18n();
  return (
    <Pill className={PRIORITY_STYLES[priority] ?? PRIORITY_STYLES['low']}>
      {priority === 'critical' ? <span className="size-1.5 rounded-full bg-destructive" /> : null}
      {t(`priority.${priority}`)}
    </Pill>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const { t } = useI18n();
  return <Pill className="bg-primary-soft text-primary border-primary/25">{t(`role.${role}`)}</Pill>;
}

export function SlaBadge({ overdue }: { overdue: boolean }) {
  const { t } = useI18n();
  return (
    <Pill
      className={
        overdue
          ? 'bg-destructive/12 text-destructive border-destructive/30'
          : 'bg-success/12 text-success border-success/30'
      }
    >
      {overdue ? t('ticket.overdue') : t('ticket.onTime')}
    </Pill>
  );
}
