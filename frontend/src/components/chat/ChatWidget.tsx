import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, ChevronLeft, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { connectTicketEvents, disconnectTicketEvents, playChatAlert } from '../../lib/notify';
import EmojiPicker from './EmojiPicker';

interface Contact { id: number; full_name: string; email: string; can_chat?: number | boolean; }
interface Conv { partner_id: number; partner_name: string; partner_email: string; last_body: string | null; last_at: string | null; unread: number; }
interface Msg { id: number; sender_id: number; body: string; is_system: number; created_at: string; }

function fmtTime(ts: string | null) {
  if (!ts) return '';
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}
function fmtDay(ts: string | null) {
  if (!ts) return '';
  return String(ts).slice(0, 10);
}

/** Floating chat internal (Panji, ala Chatwoot). */
export default function ChatWidget() {
  const { user, hasPerm, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'conv' | 'contact' | 'thread' | 'general'>('conv');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [partner, setPartner] = useState<Contact | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [general, setGeneral] = useState<any[]>([]);
  const [draft, setDraft] = useState('');
  const [generalDraft, setGeneralDraft] = useState('');
  const [search, setSearch] = useState('');
  const [sendErr, setSendErr] = useState('');
  const [emojiFor, setEmojiFor] = useState<'dm' | 'forum' | null>(null);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [generalUnread, setGeneralUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const generalRef = useRef<HTMLDivElement | null>(null);

  const loadConvs = () => {
    api.chatConversations().then((d) => {
      const arr = Array.isArray(d) ? d : [];
      setConvs(arr);
      setUnreadTotal(arr.reduce((s: number, c: any) => s + Number(c.unread || 0), 0));
    }).catch(() => {});
  };

  useEffect(() => { loadConvs(); }, []);

  const loadGeneral = () => {
    api.chatGeneralMessages().then((d) => {
      const arr = Array.isArray(d) ? d : [];
      setGeneral(arr);
      setGeneralUnread(0);
      localStorage.setItem('wipms.generalLast', String(arr.length ? arr[arr.length - 1].id : 0));
      setTimeout(() => generalRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }).catch(() => {});
  };

  const openGeneral = () => {
    setTab('general');
    loadGeneral();
  };

  const sendGeneral = async () => {
    const t = generalDraft.trim();
    if (!t) return;
    setGeneralDraft('');
    const m = await api.chatGeneralSend(t).catch(() => null);
    if (m) {
      // guard id: SSE broadcast sudah menambah pesan ini — jangan dobel (Panji)
      setGeneral((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setGeneralUnread(0);
      localStorage.setItem('wipms.generalLast', String(m.id || 0));
      setTimeout(() => generalRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  };

  // SSE: terima chat-message real-time
  useEffect(() => {
    if (!user || !token) return;
    connectTicketEvents(token, (ev: any) => { /* ticket — bukan chat */ });
    const onChat = (e: Event) => {
      const m = (e as CustomEvent).detail as Msg;
      if (m && m.sender_id !== user.id) {
        if (open && partner && m.sender_id === partner.id) {
          setMsgs((prev) => [...prev, m]);
          api.chatMarkRead(m.sender_id).catch(() => {});
          loadConvs();
        } else {
          // pesan belum dibaca (thread partner tidak terbuka) — TING 1x (Panji)
          playChatAlert();
          loadConvs(); // unread badge update
        }
      }
    };
    window.addEventListener('invopro:chat-message', onChat);
    const onGeneral = (e: Event) => {
      const m = (e as CustomEvent).detail as any;
      if (!m) return;
      const last = Number(localStorage.getItem('wipms.generalLast') || 0);
      const isMine = m.user_id === user.id;
      setGeneral((prev) => {
        if (prev.some((x) => x.id === m.id)) return prev;
        return [...prev, m];
      });
      if (tab !== 'general' && !isMine) {
        // pesan forum belum dibaca (tab forum tidak terbuka) — TING 1x (Panji)
        playChatAlert();
        setGeneralUnread((u) => u + 1);
      } else if (tab === 'general' && !isMine) {
        localStorage.setItem('wipms.generalLast', String(m.id || 0));
        setTimeout(() => generalRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      }
      void last;
    };
    window.addEventListener('invopro:chat-general', onGeneral);
    return () => {
      window.removeEventListener('invopro:chat-message', onChat);
      window.removeEventListener('invopro:chat-general', onGeneral);
    };
  }, [user, open, partner, tab]);

  const openThread = async (c: Contact) => {
    setPartner(c);
    setTab('thread');
    setLoading(true);
    setSendErr('');
    const d = await api.chatMessages(c.id).catch(() => []);
    setMsgs(Array.isArray(d) ? d : []);
    setLoading(false);
    api.chatMarkRead(c.id).catch(() => {});
    loadConvs();
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  const send = async () => {
    const t = draft.trim();
    if (!t || !partner) return;
    setSendErr('');
    const m = await api.chatSend(partner.id, t).catch((e) => e);
    if (m && m.id != null) {
      setDraft('');
      // guard id: SSE broadcast (ke semua klien termasuk pengirim) sudah
      // menambah pesan ini — jangan tambah dua kali (Panji: duplikat)
      setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      loadConvs();
    } else {
      setDraft('');
      setSendErr((m as any)?.message || 'Gagal mengirim — penerima tidak punya akses chat.');
    }
  };

  const backHome = () => { setTab('conv'); setPartner(null); setSearch(''); setSendErr(''); };

  // Bersihkan percakapan DM utk diri sendiri (Panji) — soft delete
  const clearDm = async () => {
    if (!partner) return;
    if (!window.confirm(`Bersihkan seluruh chat dengan ${partner.full_name}? History akan hilang hanya untuk Anda.`)) return;
    await api.chatClearDm(partner.id).catch(() => {});
    setMsgs([]);
    loadConvs();
  };

  // Bersihkan forum (admin) — hard delete semua pesan
  const clearForum = async () => {
    if (!window.confirm('Bersihkan seluruh pesan Forum? Ini akan menghapus pesan untuk SEMUA user (tidak bisa dibatalkan).')) return;
    await api.chatClearForum().catch(() => {});
    setGeneral([]);
    setGeneralUnread(0);
  };

  if (!user || !hasPerm('chat:access')) return null;

  return (
    <>
      {/* Floating button */}
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); if (!open) loadConvs(); }}
        className="fixed bottom-5 right-5 z-[80] grid size-13 place-items-center rounded-full bg-primary p-3.5 text-white shadow-2xl shadow-black/30 transition-transform hover:scale-105"
        aria-label="Chat"
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
        {!open && unreadTotal > 0 && (
          <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-destructive text-[10px] font-bold text-white">{unreadTotal}</span>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div className="fixed bottom-20 right-5 z-[80] flex h-[480px] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
          {/* Header */}
          <div className="flex items-center gap-2.5 border-b border-border bg-sidebar px-4 py-3 text-sidebar-foreground">
            {tab !== 'conv' && (
              <button type="button" onClick={backHome} className="rounded p-1 hover:bg-sidebar-accent/60" aria-label="Kembali ke percakapan">
                <ChevronLeft className="size-4" />
              </button>
            )}
            <div className="grid size-8 place-items-center rounded-full bg-primary text-white">
              <MessageCircle className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">INVOPRO Chat</p>
              <p className="truncate text-[11px] opacity-60">
                {tab === 'thread' && partner ? partner.full_name : 'Komunikasi tim — terkait pekerjaan'}
              </p>
            </div>
            {tab === 'thread' && partner && (
              <button
                type="button"
                onClick={clearDm}
                className="rounded p-1 hover:bg-sidebar-accent/60"
                aria-label="Bersihkan chat"
                title="Bersihkan chat ini"
              >
                <Trash2 className="size-4 text-destructive" />
              </button>
            )}
            {tab === 'general' && hasPerm('config:system') && (
              <button
                type="button"
                onClick={clearForum}
                className="rounded p-1 hover:bg-sidebar-accent/60"
                aria-label="Bersihkan forum"
                title="Bersihkan semua pesan forum (admin)"
              >
                <Trash2 className="size-4 text-destructive" />
              </button>
            )}
            {tab === 'conv' && (
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={openGeneral} className="relative rounded-md border border-sidebar-primary/40 px-2 py-1 text-[11px] font-semibold hover:bg-sidebar-accent/60">
                  Forum
                  {generalUnread > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 grid size-4 place-items-center rounded-full bg-destructive text-[9px] font-bold text-white">{generalUnread}</span>
                  )}
                </button>
                <button type="button" onClick={() => { setTab('contact'); api.chatContacts().then((d) => setContacts(Array.isArray(d) ? d : [])).catch(() => {}); }} className="rounded-md border border-sidebar-primary/40 px-2 py-1 text-[11px] font-semibold hover:bg-sidebar-accent/60">
                  + Kontak
                </button>
              </div>
            )}
          </div>

          {/* Body */}
          {tab === 'conv' && (
            <div className="flex-1 overflow-y-auto">
              {convs.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">Belum ada percakapan.<br />Klik "+ Kontak" untuk mulai chat.</p>
              ) : (
                convs.map((c) => (
                  <button key={c.partner_id} type="button" onClick={() => openThread({ id: c.partner_id, full_name: c.partner_name, email: c.partner_email })} className="flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left hover:bg-muted/50">
                    <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                      {String(c.partner_name || '?').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-semibold">{c.partner_name}</p>
                        <span className="shrink-0 text-[10px] text-muted-foreground">{fmtTime(c.last_at)}</span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{c.last_body || '—'}</p>
                    </div>
                    {c.unread > 0 && (
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[10px] font-bold text-white">{c.unread}</span>
                    )}
                  </button>
                ))
              )}
            </div>
          )}

          {tab === 'contact' && (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="border-b border-border p-2.5">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari user…"
                  className="w-full rounded-full border border-border bg-muted px-3.5 py-1.5 text-sm outline-none focus:border-primary"
                />
              </div>
              <div className="flex-1 overflow-y-auto">
                <p className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Kontak ({contacts.length})</p>
                {contacts
                  .filter((c) => !search || (c.full_name || '').toLowerCase().includes(search.toLowerCase()) || (c.email || '').toLowerCase().includes(search.toLowerCase()))
                  .map((c) => (
                    <button key={c.id} type="button" onClick={() => openThread(c)} className="flex w-full items-center gap-3 border-b border-border px-4 py-2.5 text-left hover:bg-muted/50">
                      <div className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                        {String(c.full_name || '?').slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{c.full_name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{c.email}</p>
                      </div>
                      {c.can_chat ? (
                        <span className="shrink-0 rounded-full bg-success/12 px-2 py-0.5 text-[9px] font-bold uppercase text-success">Akses</span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[9px] font-bold uppercase text-muted-foreground">Tanpa akses</span>
                      )}
                    </button>
                  ))}
                {contacts.length === 0 && <p className="py-10 text-center text-xs text-muted-foreground">Tidak ada user terdaftar.</p>}
              </div>
            </div>
          )}

          {tab === 'general' && (
            <>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                <p className="py-2 text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Forum Bersama — semua user dengan akses
                </p>
                {general.length === 0 && <p className="py-10 text-center text-xs text-muted-foreground">Belum ada pesan di forum. Mulai diskusi!</p>}
                {general.map((m, i) => {
                  const mine = m.user_id === user.id;
                  const showDay = i === 0 || fmtDay(general[i - 1]?.created_at) !== fmtDay(m.created_at);
                  return (
                    <div key={m.id}>
                      {showDay && <p className="my-2 text-center text-[10px] text-muted-foreground">{fmtDay(m.created_at)}</p>}
                      <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted'}`}>
                          {!mine && (
                            <p className="mb-0.5 text-[10px] font-bold text-primary">{m.sender_name}</p>
                          )}
                          <p className="whitespace-pre-wrap break-words">{m.body}</p>
                          <p className={`mt-0.5 text-right text-[9px] ${mine ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                            {fmtTime(m.created_at)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={generalRef} />
              </div>
              <div className="flex items-center gap-2 border-t border-border p-3">
                <div className="relative flex-1">
                  {emojiFor === 'forum' && (
                    <EmojiPicker
                      onPick={(e) => setGeneralDraft((d) => d + e)}
                      onClose={() => setEmojiFor(null)}
                    />
                  )}
                  <input
                    value={generalDraft}
                    onChange={(e) => setGeneralDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') sendGeneral(); }}
                    placeholder="Tulis ke forum…"
                    className="w-full rounded-full border border-border bg-muted px-3.5 py-2 pr-9 text-sm outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setEmojiFor((v) => (v === 'forum' ? null : 'forum'))}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-lg hover:bg-muted"
                    aria-label="Pilih emoji forum"
                  >
                    😊
                  </button>
                </div>
                <button type="button" onClick={sendGeneral} className="grid size-9 place-items-center rounded-full bg-primary text-white" aria-label="Kirim forum">
                  <Send className="size-4" />
                </button>
              </div>
            </>
          )}

          {tab === 'thread' && partner && (
            <>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {loading && <p className="py-6 text-center text-xs text-muted-foreground">Memuat…</p>}
                {!loading && msgs.length === 0 && <p className="py-10 text-center text-xs text-muted-foreground">Belum ada pesan. Mulai percakapan!</p>}
                {msgs.map((m, i) => {
                  const mine = m.sender_id === user.id;
                  const showDay = i === 0 || fmtDay(msgs[i - 1]?.created_at) !== fmtDay(m.created_at);
                  return (
                    <div key={m.id}>
                      {showDay && <p className="my-2 text-center text-[10px] text-muted-foreground">{fmtDay(m.created_at)}</p>}
                      <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted'}`}>
                          <p className="whitespace-pre-wrap break-words">{m.body}</p>
                          <p className={`mt-0.5 text-right text-[9px] ${mine ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                            {fmtTime(m.created_at)}{mine ? ' ✓' : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              <div className="flex items-center gap-2 border-t border-border p-3">
                {sendErr && <p className="mb-0.5 w-full text-center text-[10px] font-semibold text-destructive">{sendErr}</p>}
                <div className="relative flex-1">
                  {emojiFor === 'dm' && (
                    <EmojiPicker
                      onPick={(e) => setDraft((d) => d + e)}
                      onClose={() => setEmojiFor(null)}
                    />
                  )}
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
                    placeholder="Tulis pesan…"
                    className="w-full rounded-full border border-border bg-muted px-3.5 py-2 pr-9 text-sm outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setEmojiFor((v) => (v === 'dm' ? null : 'dm'))}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-lg hover:bg-muted"
                    aria-label="Pilih emoji"
                  >
                    😊
                  </button>
                </div>
                <button type="button" onClick={send} className="grid size-9 place-items-center rounded-full bg-primary text-white" aria-label="Kirim">
                  <Send className="size-4" />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
