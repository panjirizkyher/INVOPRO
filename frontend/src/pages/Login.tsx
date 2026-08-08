import React,{useState} from 'react';
import { Mail, Lock, ShieldCheck, LogIn } from 'lucide-react';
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
      <div className='login-panel'>
        <div className='login-brand'>
          <div className='brand-mark-lg'><ShieldCheck size={28} /></div>
          <div>
            <h1>WIPMS untuk tim gudang modern</h1>
            <p>Kelola ticket, SLA otomatis, dan pemantauan KPI dalam satu platform yang rapi dan profesional.</p>
            <ul className='feature-list'>
              <li><span>•</span> Pembuatan ticket cepat dan terstruktur</li>
              <li><span>•</span> Ringkasan KPI harian untuk tim gudang</li>
              <li><span>•</span> Antarmuka desktop & mobile yang konsisten</li>
            </ul>
          </div>
        </div>
        <form className='login-card' onSubmit={submit}>
          <button type='button' className='btn secondary' style={{ width: '100%', marginBottom: 18 }}>
            <LogIn size={16} style={{ marginRight: 8 }} /> Lanjut dengan Google
          </button>
          <div className='divider'><span>ATAU</span></div>
          <label>
            Email
            <div className='input-with-icon'>
              <Mail size={16} />
              <input placeholder='Email' value={email} onChange={e=>setEmail(e.target.value)} />
            </div>
          </label>
          <label>
            Kata Sandi
            <div className='input-with-icon'>
              <Lock size={16} />
              <input type='password' placeholder='Password' value={pw} onChange={e=>setPw(e.target.value)} />
            </div>
          </label>
          {err && <div className='form-error'>{err}</div>}
          <button className='btn primary' type='submit'>Masuk</button>
          <div className='login-footer'>Belum punya akun? <a href='#'>Daftar</a></div>
        </form>
      </div>
    </div>
  );
}
