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

/**
 * Bunyi chat "TING" (Panji): BERBEDA dari tiket — satu nada tinggi tajam
 * (G6 1568Hz, square, gain 0.95) + harmonic oktaf. Dipanggil SEKALI per
 * pesan yang belum dibaca (bukan berulang).
 */
export function playChatAlert() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime;
    // nada utama TING: G6 1568Hz — tajam & kencang
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.value = 1568;
    gain.gain.setValueAtTime(0.95, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.4);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.4);
    // harmonic +1 oktaf (3136Hz) tipis — bikin "TING" lebih cerah
    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.type = 'sine';
    osc2.frequency.value = 3136;
    gain2.gain.setValueAtTime(0.35, t0);
    gain2.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
    osc2.connect(gain2).connect(audioCtx.destination);
    osc2.start(t0);
    osc2.stop(t0 + 0.3);
  } catch {
    /* audio tidak tersedia — pesan tetap tampil */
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
