import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import type { TicketEvent } from '../../lib/notify';

/** Toast popup untuk ticket baru (Panji: bunyi + popup saat ticket masuk). */
export default function TicketToast({ event, onClose }: { event: TicketEvent; onClose: () => void }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // animasi masuk
    const t = setTimeout(() => setShow(true), 30);
    // auto-hide setelah 6 detik
    const h = setTimeout(() => { setShow(false); setTimeout(onClose, 300); }, 6000);
    return () => { clearTimeout(t); clearTimeout(h); };
  }, [onClose]);

  return (
    <div
      className={`pointer-events-auto fixed right-4 top-4 z-[100] w-80 max-w-[calc(100vw-2rem)] transition-all duration-300 ${show ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'}`}
      role="alert"
    >
      <div className="flex items-start gap-3 rounded-xl border border-primary/30 bg-card p-4 shadow-2xl shadow-black/20">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15">
          <Bell className="size-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Ticket Baru</p>
          <p className="mt-0.5 truncate font-mono text-sm font-bold">{event.ticket_no}</p>
          <p className="truncate text-xs text-muted-foreground">{event.description || event.task_type_name || '—'}</p>
          {event.warehouse_name && (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{event.warehouse_name}{event.priority_name ? ` · ${event.priority_name}` : ''}</p>
          )}
        </div>
        <button type="button" onClick={() => { setShow(false); setTimeout(onClose, 300); }} className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Tutup">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
