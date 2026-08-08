import { Globe, User2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export default function Settings() {
  const { user } = useAuth();
  return (
    <div className="page-panel">
      <div className="page-title-group">
        <div>
          <div className="eyebrow">Pengaturan</div>
          <h1>Pengaturan Akun</h1>
          <p className="page-subtitle">Kelola profil, bahasa, dan preferensi tampilan WIPMS.</p>
        </div>
      </div>
      <div className="card form-card">
        <div className="panel-header" style={{ marginBottom: 20 }}>
          <div>
            <h2>Pengaturan Akun</h2>
            <span>Sesuaikan profil, bahasa, dan tema tampilan</span>
          </div>
        </div>
        <div className="form-grid">
          <div className="field-group full-width">
            <label>Profil</label>
            <div className='info-chip'><User2 size={16} style={{ marginRight: 8 }} /> {user?.full_name || '-'}</div>
            <div style={{ color: '#94a3b8', marginTop: 8 }}>{user?.email || '-'}</div>
            <div style={{ color: '#94a3b8', marginTop: 6 }}><strong>Role:</strong> {user?.role || 'N/A'}</div>
          </div>
          <div className="field-group full-width">
            <label>Bahasa</label>
            <div className='button-grid'>
              <button className="button secondary"><Globe size={16} style={{ marginRight: 8 }} /> Bahasa Indonesia</button>
              <button className="button secondary"><Globe size={16} style={{ marginRight: 8 }} /> English</button>
            </div>
          </div>
          <div className="field-group full-width">
            <label>Tampilan</label>
            <div className='button-grid'>
              <button className="button secondary">Terang</button>
              <button className="button secondary">Gelap</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
