import { useEffect, useState, useCallback } from 'react';
import { ArrowLeft, MessageSquare, Paperclip, Clock, User, AlertTriangle, CheckCircle2, PlayCircle, X, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../lib/i18n';
import { formatWIB } from '../../lib/format';
import api from '../../lib/api';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';
import { StatusBadge, PriorityBadge, SlaBadge, RoleBadge } from '../Badges';

function logicalState(statusName?: string): 'OPEN' | 'PROCESS' | 'DONE' | null {
  const n = String(statusName || '').toLowerCase();
  if (n === 'open') return 'OPEN';
  if (n === 'claimed' || n === 'process') return 'PROCESS';
  if (n === 'done') return 'DONE';
  return null;
}

function fmtDuration(seconds?: number | null): string {
  if (seconds == null) return '—';
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}j ${m}m ${sec}s`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export default function TicketDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { t } = useI18n();
  const { hasPerm, user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  // Lightbox lampiran (Panji): preview gambar besar + tombol close X
  const [lightbox, setLightbox] = useState<string | null>(null);
  // Kirim tugas ke user (Panji): assign oleh supervisor/admin/super/leader
  const [users, setUsers] = useState<any[]>([]);
  const [assignTo, setAssignTo] = useState<number | null>(null);
  const [assignBusy, setAssignBusy] = useState(false);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);
  const [comment, setComment] = useState('');
  const [posting, setPosting] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [actionBusy, setActionBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api
      .getTicket(id)
      .then((r) => setData(r?.ticket ? r : r?.data ?? r))
      .catch((e) => setErr(e?.message || 'Gagal memuat ticket'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const ticket = data?.ticket ?? data;
  const state = logicalState(ticket?.status_name);

  async function doAction(kind: 'claim' | 'complete') {
    setActionBusy(true);
    setErr(null);
    try {
      if (kind === 'claim') await api.claimTicket(id);
      else await api.completeTicket(id);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Gagal');
    } finally {
      setActionBusy(false);
    }
  }

  // Kirim tugas ke user (Panji) — assign langsung
  async function doAssign() {
    if (!assignTo) return;
    setAssignBusy(true);
    setErr(null);
    try {
      await api.assignTicket(id, assignTo);
      await load();
      setAssignTo(null);
    } catch (e: any) {
      setErr(e?.message || 'Gagal mengirim tugas');
    } finally {
      setAssignBusy(false);
    }
  }

  // daftar user utk dropdown kirim tugas (hanya utk yg punya ticket:assign)
  useEffect(() => {
    if (!hasPerm('ticket:assign')) return;
    api.listUsers({ perPage: 200, active: 1 }).then((u) => setUsers(Array.isArray(u) ? u : [])).catch(() => {});
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  async function postComment() {
    const text = comment.trim();
    if (!text) return;
    setPosting(true);
    try {
      await api.commentTicket(id, text);
      setComment('');
      load();
    } catch (e: any) {
      setErr(e?.message || 'Komentar gagal');
    } finally {
      setPosting(false);
    }
  }

  async function uploadFiles() {
    if (!files.length) return;
    setPosting(true);
    try {
      await Promise.all(files.map((f) => api.uploadTicketImage(id, f)));
      setFiles([]);
      load();
    } catch (e: any) {
      setErr(e?.message || 'Upload gagal');
    } finally {
      setPosting(false);
    }
  }

  if (loading) return <div className="flex h-40 items-center justify-center text-muted-foreground">Memuat…</div>;
  if (err && !ticket) return <div className="panel p-4 text-sm text-destructive">{err}</div>;
  if (!ticket) return <div className="panel p-4 text-sm text-muted-foreground">Ticket tidak ditemukan.</div>;

  const showClaim = state === 'OPEN' && hasPerm('ticket:claim');
  const showComplete = state === 'PROCESS' && hasPerm('ticket:complete');
  const showAssign = state === 'OPEN' && hasPerm('ticket:assign');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <button onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> {t('common.back')}
          </button>
          <h1 className="truncate font-mono text-xl font-extrabold tracking-tight">{ticket.ticket_no}</h1>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            {ticket.task_type_name || ticket.custom_task || '—'} · {ticket.warehouse_name || '—'}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {showAssign && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Kirim tugas ke user"
                className="h-9 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-accent"
                value={assignTo || ''}
                onChange={(e) => setAssignTo(Number(e.target.value))}
              >
                <option value="">Kirim ke user…</option>
                {users.filter((u: any) => u.id !== user?.id && u.is_active !== 0).map((u: any) => (
                  <option key={u.id} value={u.id}>{u.full_name || u.email}</option>
                ))}
              </select>
              <Button variant="outline" disabled={!assignTo || assignBusy} onClick={doAssign}>
                <Send className="size-4" /> Kirim Tugas
              </Button>
            </div>
          )}
          {showClaim && (
            <Button onClick={() => doAction('claim')} disabled={actionBusy}>
              <PlayCircle className="size-4" /> {t('ticket.claimAction')}
            </Button>
          )}
          {showComplete && (
            <Button onClick={() => doAction('complete')} disabled={actionBusy}>
              <CheckCircle2 className="size-4" /> {t('ticket.completeAction')}
            </Button>
          )}
        </div>
      </div>

      {err && <div className="panel p-3 text-sm text-destructive">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="panel space-y-4 p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={String(ticket.status_name || '').toLowerCase()} />
            <PriorityBadge priority={String(ticket.priority_name || '').toLowerCase()} />
            <SlaBadge overdue={!!ticket.is_overdue} />
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.description')}</p>
            <p className="whitespace-pre-wrap text-sm">{ticket.description || '—'}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{t('ticket.pic')}</p>
              <p className="mt-0.5 flex items-center gap-1.5"><User className="size-3.5" /> {ticket.pic_name || t('ticket.unassigned')}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{t('ticket.reporter')}</p>
              <p className="mt-0.5">{ticket.reporter_name || '—'}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">SLA</p>
              <p className="mt-0.5 flex items-center gap-1.5"><AlertTriangle className="size-3.5" /> {ticket.sla_minutes ? `${ticket.sla_minutes}m` : '—'}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{t('ticket.duration')}</p>
              <p className="mt-0.5 flex items-center gap-1.5"><Clock className="size-3.5" /> {fmtDuration(ticket.processing_seconds)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Qty</p>
              <p className="mt-0.5">{ticket.quantity ?? '—'} {ticket.unit || ''}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{t('ticket.date')}</p>
              <p className="mt-0.5">{formatWIB(ticket.created_at)}</p>
            </div>
          </div>
        </div>

        <div className="panel space-y-3 p-5">
          <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">{t('ticket.timeline')}</h3>
          <ol className="space-y-2 text-sm">
            {(data?.history || []).map((h: any) => (
              <li key={h.id} className="border-l-2 border-border pl-3">
                <p className="font-medium">{h.action}</p>
                <p className="text-xs text-muted-foreground">{h.user_name || ''} · {formatWIB(h.created_at)}</p>
              </li>
            ))}
            {(!data?.history || data.history.length === 0) && (
              <li className="text-xs text-muted-foreground">Belum ada aktivitas.</li>
            )}
          </ol>
        </div>
      </div>

      {/* Comments */}
      <div className="panel space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
          <MessageSquare className="size-4" /> {t('ticket.comments')}
        </h3>
        <div className="space-y-2">
          {(data?.comments || []).map((c: any) => (
            <div key={c.id} className="rounded-md border bg-muted/40 p-3 text-sm">
              <p className="text-xs text-muted-foreground">{c.user_name} · {formatWIB(c.created_at)}</p>
              <p className="mt-1 whitespace-pre-wrap">{c.message}</p>
            </div>
          ))}
          {(!data?.comments || data.comments.length === 0) && (
            <p className="text-xs text-muted-foreground">Belum ada komentar.</p>
          )}
        </div>
        {hasPerm('ticket:comment') && (
          <div className="space-y-2">
            <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('ticket.writeComment')} />
            <div className="flex justify-end">
              <Button onClick={postComment} disabled={posting || !comment.trim()}>{t('ticket.send')}</Button>
            </div>
          </div>
        )}
      </div>

      {/* Images / attachments */}
      <div className="panel space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
          <Paperclip className="size-4" /> {t('ticket.attachments')}
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {(data?.images || []).map((img: any) =>
            String(img.file_type || '').includes('pdf') ? (
              <a key={img.id} href={api.ticketImageUrl(id, img.file_path)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border">
                <div className="flex h-24 items-center justify-center bg-muted text-xs text-muted-foreground">PDF</div>
              </a>
            ) : (
              <button
                key={img.id}
                type="button"
                onClick={() => setLightbox(api.ticketImageUrl(id, img.file_path))}
                className="block cursor-zoom-in overflow-hidden rounded-md border p-0"
                title="Klik utk perbesar"
              >
                <img src={api.ticketImageUrl(id, img.file_path)} alt={img.file_path} className="h-24 w-full object-cover" />
              </button>
            )
          )}
          {(!data?.images || data.images.length === 0) && (
            <p className="col-span-full text-xs text-muted-foreground">Belum ada lampiran.</p>
          )}
        </div>
        {hasPerm('ticket:upload') && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept="image/*,.pdf"
              multiple
              className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-primary-foreground"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 10))}
            />
            {files.length > 0 && (
              <Button onClick={uploadFiles} disabled={posting}>{t('ticket.upload')}</Button>
            )}
          </div>
        )}
      </div>

      {/* Lightbox lampiran (Panji): preview besar + tombol close X */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setLightbox(null); }}
            className="absolute right-4 top-4 rounded-full bg-black/60 p-2 text-white transition-colors hover:bg-black/80"
            aria-label="Tutup gambar"
            title="Tutup (Esc)"
          >
            <X className="size-6" />
          </button>
          <img
            src={lightbox}
            alt="Lampiran"
            className="max-h-full max-w-full rounded-md object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
