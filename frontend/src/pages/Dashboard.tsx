import { useEffect,useState } from 'react';
import type { DashStats } from '../types';
import { api } from '../services/api';
export default function Dashboard(){
  const [s,setS] = useState<DashStats|null>(null);
  const [lb,setLb] = useState<any[]>([]);
  useEffect(()=>{ api.get('/dashboard').then(r=>{ setS(r.data.stats); setLb(r.data.leaderboard); }); },[]);
  if(!s) return <div>Loading...</div>;
  return (
    <>
      <div className='topbar'><h1>Dashboard</h1></div>
      <div className='grid grid-4'>
        {[['Total Hari Ini',s.total],['Open',s.open],['Process',s.process],['Done',s.done],['Overdue',s.overdue]].map(([l,n])=>(
          <div className='card stat' key={l}><div className='n'>{n}</div><div className='l'>{l}</div></div>
        ))}
      </div>
      <div className='grid grid-2' style={{marginTop:16}}>
        <div className='card'><h3 style={{marginBottom:12,color:'#0f2741'}}>Leaderboard</h3>
          <table><thead><tr><th>#</th><th>Nama</th><th>Point</th><th>Ticket</th></tr></thead>
          <tbody>{lb.map((u,i)=>(<tr key={i}><td>{i+1}</td><td>{u.full_name}</td><td>{u.pts}</td><td>{u.tickets}</td></tr>))}</tbody></table>
        </div>
        <div className='card'><h3 style={{marginBottom:12,color:'#0f2741'}}>Quick Actions</h3>
          <button className='btn' onClick={()=>location.href='#/tickets'}>🎫 Buka Tickets</button>
        </div>
      </div>
    </>
  );
}
