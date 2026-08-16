import { API_BASE } from './api';

export interface TicketEvent {
  id: number;
  ticket_no: string;
  description?: string;
  task_type_name?: string | null;
  priority_name?: string | null;
  warehouse_name?: string | null;
  reporter_name?: string | null;
}

type Handler = (t: TicketEvent) => void;

let es: EventSource | null = null;
let handlers: Handler[] = [];
let audioCtx: AudioContext | null = null;

/** Bunyi alert keras (Web Audio API — tanpa file eksternal). */
export function playTicketAlert() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    // 3 beep keras: 880Hz -> 1174Hz -> 880Hz, gain tinggi
    const seq = [
      { f: 880, at: 0, dur: 0.22 },
      { f: 1174, at: 0.28, dur: 0.22 },
      { f: 880, at: 0.56, dur: 0.3 },
    ];
    for (const s of seq) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'square'; // square = nyaring
      osc.frequency.value = s.f;
      gain.gain.setValueAtTime(0.9, audioCtx.currentTime + s.at);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + s.at + s.dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + s.at);
      osc.stop(audioCtx.currentTime + s.at + s.dur);
    }
  } catch {
    /* audio tidak tersedia — popup tetap jalan */
  }
}

/** Connect SSE ke backend; auto-reconnect oleh EventSource bawaan browser. */
export function connectTicketEvents(token: string | null | undefined, onTicket?: Handler) {
  if (onTicket) handlers.push(onTicket);
  if (!token) return;
  if (es && es.readyState !== EventSource.CLOSED) return;
  try {
    es = new EventSource(`${API_BASE}/events?token=${encodeURIComponent(token)}`);
    es.addEventListener('ticket-new', (ev: MessageEvent) => {
      try {
        const t = JSON.parse(ev.data) as TicketEvent;
        playTicketAlert();
        for (const h of handlers) h(t);
      } catch { /* ignore malformed */ }
    });
    es.addEventListener('chat-message', (ev: MessageEvent) => {
      try {
        const m = JSON.parse(ev.data);
        window.dispatchEvent(new CustomEvent('invopro:chat-message', { detail: m }));
      } catch { /* ignore malformed */ }
    });
    es.addEventListener('chat-general', (ev: MessageEvent) => {
      try {
        const m = JSON.parse(ev.data);
        window.dispatchEvent(new CustomEvent('invopro:chat-general', { detail: m }));
      } catch { /* ignore malformed */ }
    });
    es.onerror = () => { /* EventSource auto-reconnects */ };
  } catch {
    /* SSE tidak tersedia — app tetap jalan, polling/refresh manual saja */
  }
}

export function disconnectTicketEvents() {
  if (es) { es.close(); es = null; }
  handlers = [];
}
