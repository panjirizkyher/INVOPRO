import { useEffect,useState } from 'react';
import { BarChart3, TrendingUp, Trophy, Clock as ClockIcon, Users, Activity } from 'lucide-react';
import type { DashStats } from '../types';
import { api } from '../services/api';
export default function Dashboard(){
  const [s,setS] = useState<DashStats|null>(null);
  const [lb,setLb] = useState<any[]>([]);
  const [top,setTop] = useState<any>(null);
  const [bottom,setBottom] = useState<any>(null);
  const [productivity,setProductivity] = useState({ today: 0, month: 0, avgCompletionTime: 0 });
  useEffect(()=>{
    api.get('/dashboard').then(r=>{
      setS(r.data.stats);
      setLb(r.data.leaderboard);
      setTop(r.data.topPerformer);
      setBottom(r.data.bottomPerformer);
      setProductivity({
        today: r.data.productivityToday || 0,
        month: r.data.productivityMonth || 0,
        avgCompletionTime: r.data.avgCompletionTime || 0
      });
    });
  },[]);
  if(!s) return <div>Loading...</div>;
  return (
    <div className='page-panel'>
      <div className='page-title-group'>
        <div>
          <div className='eyebrow'>Warehouse Operations</div>
          <h1>Dashboard Operational</h1>
          <p className='page-subtitle'>Ringkasan pekerjaan tim Inventory hari ini dengan metrik SLA, tiket, dan performa tim.</p>
        </div>
        <div className='user-pill'>Hari ini: {s.total} tiket</div>
      </div>

      <div className='dashboard-hero'>
        <div>
          <div className='eyebrow'>Ringkasan Hari Ini</div>
          <h2 style={{ margin: 0 }}>Kinerja Warehouse dalam satu tampilan</h2>
          <p className='hero-copy'>Pantau ticket open, penyelesaian, dan SLA secara real-time agar tim dapat bergerak lebih cepat dan lebih akurat.</p>
        </div>
        <div className='hero-badge'><Activity size={18} /> Real-time KPI</div>
      </div>

      <div className='stats-grid'>
        {[
          { label: 'Ticket Hari Ini', value: s.total, Icon: BarChart3 },
          { label: 'Open', value: s.open, Icon: ClockIcon },
          { label: 'Done', value: s.done, Icon: Trophy },
          { label: 'Overdue SLA', value: s.overdue, Icon: TrendingUp },
        ].map(({ label, value, Icon }, idx) => (
          <div className={`stat-card ${idx === 2 ? 'accent' : idx === 3 ? 'danger' : ''}`} key={label}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Icon size={18} />
              <span>{label}</span>
            </div>
            <strong>{value}</strong>
          </div>
        ))}
      </div>

      <div className='content-grid'>
        <div className='panel-card'>
          <div className='panel-header'>
            <h2>Aktivitas Terbaru</h2>
            <span>Ringkasan update ticket</span>
          </div>
          <div className='panel-body'>Belum ada aktivitas terbaru.</div>
        </div>

        <div className='panel-card'>
          <div className='panel-header'>
            <h2>Produktivitas & SLA</h2>
            <span>Target KPI harian</span>
          </div>
          <div className='panel-body' style={{ display: 'grid', gap: 16, color: 'rgba(255,255,255,0.85)' }}>
            <div><strong>{productivity.today}</strong> poin KPI hari ini</div>
            <div><strong>{productivity.month}</strong> poin KPI bulan ini</div>
            <div><strong>{productivity.avgCompletionTime}</strong> detik rata-rata penyelesaian</div>
          </div>
        </div>

        <div className='panel-card leaderboard-card'>
          <div className='panel-header'>
            <div>
              <h2>Leaderboard</h2>
              <span>Performa tim</span>
            </div>
            <Users size={20} />
          </div>

          {lb.length === 0 ? (
            <div className='leaderboard-empty'>Leaderboard belum tersedia.</div>
          ) : (
            <div className='leaderboard-list'>
              {lb.map((u, i) => (
                <div className='leaderboard-item' key={i}>
                  <div>
                    <strong>{u.full_name}</strong>
                    <div style={{ color: '#94a3b8', fontSize: 12 }}>{u.tickets} ticket</div>
                  </div>
                  <span>{u.pts} pts</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
