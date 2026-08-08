import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { MessageCircle, Clock, ListChecks, ChevronLeft, User } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import type { Ticket } from '../types';

interface TicketHistoryItem {
  id: number;
  ticket_id: number;
  user_id: number;
  action: string;
  from_val: string | null;
  to_val: string | null;
  created_at: string;
}

interface TicketComment {
  id: number;
  ticket_id: number;
  user_id: number;
  text: string;
  created_at: string;
  user_name?: string;
}

export default function TicketDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [history, setHistory] = useState<TicketHistoryItem[]>([]);
  const [comments, setComments] = useState<TicketComment[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (!id) return;
    try {
      const res = await api.get(`/tickets/${id}`);
      setTicket(res.data.ticket);
      setHistory(res.data.history || []);
      setComments((res.data.comments || []).map((item: any) => ({ ...item, user_name: item.user_name || item.user_id })));
    } catch (e) {
      setError('Gagal memuat detail ticket.');
    }
  };

  useEffect(() => { load(); }, [id]);

  const submitComment = async () => {
    if (!message.trim()) return setError('Komentar tidak boleh kosong.');
    if (!id) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/tickets/${id}/comments`, { text: message });
      setMessage('');
      load();
    } catch (e:any) {
      setError(e.response?.data?.msg || 'Gagal mengirim komentar.');
    } finally {
      setBusy(false);
    }
  };

  if (!ticket) return <div className='page-panel'><div className='loading-card'>Memuat detail ticket...</div></div>;

  return (
    <div className='page-panel'>
      <div className='page-title-group'>
        <div>
          <div className='eyebrow'>Ticket Detail</div>
          <h1>{ticket.ticket_no}</h1>
          <p className='page-subtitle'>Lihat status, timeline, dan komentar terkait pekerjaan gudang ini.</p>
        </div>
        <button className='button secondary' onClick={() => navigate('/tickets')}><ChevronLeft size={16} /> Kembali</button>
      </div>

      <div className='content-grid'>
        <div className='panel-card detail-card'>
          <div className='panel-header'>
            <div>
              <h2>{ticket.task_name || 'Task'}</h2>
              <span>{ticket.priority_name} · {ticket.status_name}</span>
            </div>
            <div className='status-pill'>{ticket.status_name}</div>
          </div>

          <div className='detail-grid'>
            <div>
              <div className='detail-label'>Deskripsi</div>
              <div className='detail-value'>{ticket.description || 'Tidak ada deskripsi tambahan.'}</div>
            </div>
            <div>
              <div className='detail-label'>PIC</div>
              <div className='detail-value'>{ticket.pic_name || 'Belum ditugaskan'}</div>
            </div>
            <div>
              <div className='detail-label'>SLA</div>
              <div className='detail-value'>{ticket.sla_minutes ? `${ticket.sla_minutes} menit` : 'Standar'}</div>
            </div>
            <div>
              <div className='detail-label'>Dibuat pada</div>
              <div className='detail-value'>{new Date(ticket.created_at).toLocaleString()}</div>
            </div>
          </div>

          <div className='panel-section'>
            <h3>Ringkasan KPI</h3>
            <div className='stat-row'>
              <div className='stat-box'>
                <span>Processing</span>
                <strong>{ticket.processing_seconds ? `${ticket.processing_seconds}s` : '—'}</strong>
              </div>
              <div className='stat-box'>
                <span>Area</span>
                <strong>{ticket.area_name || '-'}</strong>
              </div>
              <div className='stat-box'>
                <span>Warehouse</span>
                <strong>{ticket.warehouse_name || '-'}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className='panel-card timeline-card'>
          <div className='panel-header'>
            <h2>Timeline & Komentar</h2>
            <div className='timeline-meta'><Clock size={16} /> {history.length} aktivitas</div>
          </div>

          <div className='timeline-list'>
            {history.length === 0 ? (
              <div className='timeline-empty'>Belum ada riwayat.</div>
            ) : (
              history.map((item) => (
                <div key={item.id} className='timeline-item'>
                  <div>
                    <strong>{item.action}</strong>
                    <div>{item.to_val || item.from_val || '-'} • oleh {item.user_id}</div>
                  </div>
                  <div>{new Date(item.created_at).toLocaleString()}</div>
                </div>
              ))
            )}
          </div>

          <div className='panel-section'>
            <h3>Diskusi Ticket</h3>
            {comments.length === 0 ? <div className='timeline-empty'>Belum ada komentar.</div> : null}
            <div className='comments-list'>
              {comments.map((comment) => (
                <div key={comment.id} className='comment-card'>
                  <div className='comment-head'>
                    <div><User size={16} /> <strong>{comment.user_name}</strong></div>
                    <span>{new Date(comment.created_at).toLocaleString()}</span>
                  </div>
                  <p>{comment.text}</p>
                </div>
              ))}
            </div>
            <div className='comment-form'>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder='Tulis komentar atau instruksi di sini...'
                rows={4}
              />
              {error && <div className='form-error'>{error}</div>}
              <div className='form-actions'>
                <button className='button primary' onClick={submitComment} disabled={busy}>Kirim Komentar</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
