import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../lib/i18n';
import api from '../../lib/api';

export default function LeaderboardView() {
  const { t } = useI18n();
  const { hasPerm } = useAuth();
  const [board, setBoard] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .kpiLeaderboard({ period_type: 'MONTHLY' })
      .then((b) => {
        if (!alive) return;
        const data = (b && b.board) ? b.board : Array.isArray(b) ? b : [];
        setBoard(data);
      })
      .catch((e: any) => { if (alive) setErr(e?.message || 'Gagal memuat leaderboard'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  if (!hasPerm('kpi:view')) return <p className="panel p-4 text-sm text-destructive">Tidak ada akses leaderboard.</p>;
  if (loading) return <div className="flex h-40 items-center justify-center text-muted-foreground">Memuat…</div>;
  if (err) return <div className="panel p-4 text-sm text-destructive">{err}</div>;

  return (
    <div className="space-y-5">
      <h1 className="font-mono text-xl font-extrabold tracking-tight">{t('prod.leaderboard')}</h1>
      <div className="panel p-5">
        {board.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada data leaderboard.</p>
        ) : (
          <ol className="space-y-2">
            {board.map((r: any, i: number) => (
              <li key={r.user_id} className="flex items-center gap-3 rounded-md border bg-muted/30 px-4 py-3">
                <span className="num w-8 text-center text-lg font-extrabold text-accent">#{r.rank ?? i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.user_name}</p>
                  <p className="text-xs text-muted-foreground">{r.completedTasks ?? 0} tasks · {r.quantity ?? 0} unit</p>
                </div>
                <span className="num text-lg font-bold tabular-nums">{r.productivityPoints ?? 0}</span>
                <Trophy className="size-4 text-accent" />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
