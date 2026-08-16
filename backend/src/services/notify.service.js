/**
 * Notify service — Server-Sent Events (SSE) broadcast untuk notifikasi
 * real-time ticket baru (Panji: bunyi + popup saat ada ticket baru).
 * Satu arah (server -> client), native browser EventSource.
 */
import jwt from 'jsonwebtoken';
import config from '../config/index.js';

/** Connected SSE clients: Set<res> */
const clients = new Set();

/** SSE heartbeat — jaga koneksi tetap hidup (nginx buffering, dsb). */
const HEARTBEAT_MS = 25_000;

/** Verify token dari query string (EventSource tidak bisa set header). */
export function verifySseToken(token) {
  try {
    const dec = jwt.verify(token, config.jwt.secret);
    // layered API menandatangani { id, role_id, email }; auth lama pakai { uid }
    const userId = dec?.uid ?? dec?.id;
    return userId ? { id: userId } : null;
  } catch {
    return null;
  }
}

/** Register a connected SSE client. Returns cleanup fn. */
export function addClient(res) {
  clients.add(res);
  const hb = setInterval(() => {
    try {
      res.write(`: hb ${Date.now()}\n\n`);
    } catch {
      /* client gone — cleanup below */
    }
  }, HEARTBEAT_MS);
  return () => {
    clearInterval(hb);
    clients.delete(res);
  };
}

/** Broadcast a `ticket-new` event to all connected clients. */
export function broadcastTicket(ticket) {
  if (!clients.size) return;
  const payload = JSON.stringify({
    id: ticket.id,
    ticket_no: ticket.ticket_no,
    description: ticket.description,
    task_type_name: ticket.task_type_name ?? null,
    priority_name: ticket.priority_name ?? null,
    warehouse_name: ticket.warehouse_name ?? null,
    created_at: ticket.created_at,
    reporter_name: ticket.reporter_name ?? null,
  });
  writeAll('ticket-new', payload);
}

/** Broadcast a `chat-message` event — semua klien terima, FE filter by recipient. */
export function broadcastChat(message) {
  if (!clients.size) return;
  writeAll('chat-message', JSON.stringify(message));
}

/** Broadcast a `chat-general` event — pesan forum bersama untuk semua klien. */
export function broadcastGeneral(message) {
  if (!clients.size) return;
  writeAll('chat-general', JSON.stringify(message));
}

function writeAll(event, payload) {
  for (const res of clients) {
    try {
      res.write(`event: ${event}\ndata: ${payload}\n\n`);
    } catch {
      clients.delete(res);
    }
  }
}

export default { verifySseToken, addClient, broadcastTicket, broadcastChat, broadcastGeneral };
