import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type StatTone = 'primary' | 'accent' | 'success' | 'destructive' | 'neutral';

const TONES: Record<StatTone, string> = {
  primary: 'bg-primary-soft text-primary',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success/12 text-success',
  destructive: 'bg-destructive/12 text-destructive',
  neutral: 'bg-muted text-muted-foreground',
};

/** Reusable KPI/metric card — visual port from WIPMS-LOVA. Renders whatever value it is given. */
export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'primary',
  progress,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  hint?: string;
  tone?: StatTone;
  progress?: number;
}) {
  return (
    <div className="panel p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-2 truncate font-mono text-2xl font-bold tabular-nums sm:text-3xl">{value}</p>
          {hint ? <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <div className={cn('grid size-10 shrink-0 place-items-center rounded-md', TONES[tone])}>
          <Icon className="size-5" />
        </div>
      </div>
      {typeof progress === 'number' ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
