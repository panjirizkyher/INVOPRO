import React,{useState} from 'react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
export default function Login(){
  const { login } = useAuth(); const nav = useNavigate();
  const [email,setEmail]=useState('su@wipms.com'); const [pw,setPw]=useState('password123');
  const [err,setErr]=useState('');
  const submit = async (e:React.FormEvent) => {
    e.preventDefault(); setErr('');
    try { await login(email,pw); nav('/'); } catch(e:any){ setErr(e.response?.data?.msg||'Login gagal'); }
  };
  return (
    <div className='login-wrap'>
      <form className='login-card' onSubmit={submit}>
        <h2>WIPMS Login</h2>
        <input placeholder='Email' value={email} onChange={e=>setEmail(e.target.value)} />
        <input type='password' placeholder='Password' value={pw} onChange={e=>setPw(e.target.value)} />
        {err && <div style={{color:'#dc2626',fontSize:13,marginBottom:10}}>{err}</div>}
        <button className='btn' style={{width:'100%'}} type='submit'>Masuk</button>
        <p style={{fontSize:12,color:'#64748b',marginTop:12}}>Demo: su@wipms.com / password123</p>
      </form>
    </div>
  );
}
