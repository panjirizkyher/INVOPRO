import { useEffect,useState } from 'react';
import type { Ticket } from '../types';
import { api } from '../services/api';
export default function Tickets(){
  const [list,setList] = useState<Ticket[]>([]);
  const [desc,setDesc] = useState('');
  const load = () => api.get('/tickets').then(r=>setList(r.data.tickets));
  useEffect(()=>{ load(); },[]);
  const create = async () => {
    await api.post('/tickets',{description:desc,task_type_id:5,priority_id:2,warehouse_id:1});
    setDesc(''); load();
  };
  return (
    <>
      <div className='topbar'><h1>Tickets</h1></div>
      <div className='card' style={{marginBottom:16}}>
        <textarea placeholder='Deskripsi ticket...' value={desc} onChange={e=>setDesc(e.target.value)} style={{width:'100%',minHeight:60,padding:8,border:'1px solid #e2e8f0',borderRadius:8}} />
        <button className='btn' onClick={create} style={{marginTop:8}}>Buat Ticket</button>
      </div>
      <div className='card'>
        <table><thead><tr><th>No</th><th>Task</th><th>Priority</th><th>Status</th><th>PIC</th></tr></thead>
        <tbody>{list.map(t=>(
          <tr key={t.id}><td>{t.ticket_no}</td><td>{t.task_name}</td>
          <td><span className='tag'>{t.priority_name}</span></td>
          <td><span className={'tag '+t.status_name.toLowerCase()}>{t.status_name}</span></td>
          <td>{t.pic_name||'-'}</td></tr>
        ))}</tbody></table>
      </div>
    </>
  );
}
