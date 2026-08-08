import { useEffect,useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flag, ListChecks } from 'lucide-react';
import type { Ticket } from '../types';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';

export default function Tickets(){
  const { user } = useAuth();
  const navigate = useNavigate();
  const [list,setList] = useState<Ticket[]>([]);
  const [desc,setDesc] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  const load = () => api.get('/tickets').then(r=>setList(r.data.tickets)).catch(() => setList([]));

  useEffect(()=>{ load(); },[]);

  const create = async () => {
    if (!desc.trim()) return setError('Masukkan deskripsi ticket.');
    setBusy(true); setError('');
    try {
      await api.post('/tickets',{description:desc,task_type_id:5,priority_id:2,warehouse_id:1});
      setDesc(''); load();
    } catch (e:any) {
      setError(e.response?.data?.msg || 'Gagal membuat ticket.');
    } finally { setBusy(false); }
  };

  const claim = async (id:number) => {
    setBusy(true); setError('');
    try { await api.post(`/tickets/${id}/claim`); load(); }
    catch (e:any) { setError(e.response?.data?.msg||'Gagal klaim ticket.'); }
    finally { setBusy(false); }
  };

  const complete = async (id:number) => {
    setBusy(true); setError('');
    try { await api.post(`/tickets/${id}/complete`); load(); }
    catch (e:any) { setError(e.response?.data?.msg||'Gagal selesaikan ticket.'); }
    finally { setBusy(false); }
  };

  const canComplete = (ticket:Ticket) => ticket.pic_name === user?.full_name && ticket.status_name !== 'Done';
  const openCount = list.filter((t) => t.status_name === 'Open').length;
  const doneCount = list.filter((t) => t.status_name === 'Done').length;

  return (
    <div className='page-panel'>
      <div className='page-title-group'>
        <div>
          <div className='eyebrow'>Ticket Management</div>
          <h1>Daftar Ticket Gudang</h1>
          <p className='page-subtitle'>Kelola alur ticket dari Open hingga Done, lengkap dengan klaim dan penyelesaian.</p>
        </div>
        <div className='user-pill'>Total {list.length} tiket</div>
      </div>

      <div className='stats-grid'>
        <div className='stat-card'>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><ListChecks size={18} /><span>Total Ticket</span></div>
          <strong>{list.length}</strong>
        </div>
        <div className='stat-card accent'>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Flag size={18} /><span>Open</span></div>
          <strong>{openCount}</strong>
        </div>
        <div className='stat-card'>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Flag size={18} /><span>Done</span></div>
          <strong>{doneCount}</strong>
        </div>
      </div>

      <div className='card form-card'>
        <h2 style={{ marginBottom: 16 }}>Buat Ticket Cepat</h2>
        <textarea
          placeholder='Deskripsi ticket...'
          value={desc}
          onChange={e => setDesc(e.target.value)}
          style={{ width: '100%', minHeight: 140, padding: 18, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 18, background: 'rgba(255,255,255,0.04)', color: '#f8fafc' }}
        />
        {error && <div className='form-error'>{error}</div>}
        <div className='form-actions'>
          <button className='button secondary' onClick={() => setDesc('')} disabled={busy}>Batal</button>
          <button className='button primary' onClick={create} disabled={busy}>Buat Ticket</button>
        </div>
      </div>

      <div className='card'>
        <div className='panel-header'>
          <h2>Daftar Ticket</h2>
          <span>Semua ticket aktif dan statusnya</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>No</th>
                <th>Task</th>
                <th>Priority</th>
                <th>Status</th>
                <th>PIC</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id}>
                  <td>{t.ticket_no}</td>
                  <td>
                    <strong>{t.task_name}</strong>
                    <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 6 }}>{t.description || '-'}</div>
                  </td>
                  <td><span className='tag'>{t.priority_name}</span></td>
                  <td><span className={'tag ' + t.status_name.toLowerCase()}>{t.status_name}</span></td>
                  <td>{t.pic_name || '-'}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button className='button secondary' style={{ padding: '8px 12px', fontSize: 12 }} onClick={() => navigate(`/tickets/${t.id}`)} disabled={busy}>Detail</button>
                      {t.status_name === 'Open' && (
                        <button className='button secondary' style={{ padding: '8px 12px', fontSize: 12 }} onClick={() => claim(t.id)} disabled={busy}>Klaim</button>
                      )}
                      {canComplete(t) && (
                        <button className='button primary' style={{ padding: '8px 12px', fontSize: 12 }} onClick={() => complete(t.id)} disabled={busy}>Selesaikan</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
