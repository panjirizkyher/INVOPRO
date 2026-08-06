import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Tickets from './pages/Tickets';

const Guard = ({children}:{children:React.ReactNode}) => {
  const { user } = useAuth();
  return user ? <>{children}</> : <Navigate to='/login' />;
};

const Shell = () => {
  const { user, logout } = useAuth();
  const [tab,setTab] = React.useState('dashboard');
  return (
    <div className='app'>
      <div className='sidebar'>
        <div className='brand'>WIPMS</div>
        <div className={'nav-item '+(tab==='dashboard'?'active':'')} onClick={()=>setTab('dashboard')}>📊 Dashboard</div>
        <div className={'nav-item '+(tab==='tickets'?'active':'')} onClick={()=>setTab('tickets')}>🎫 Tickets</div>
        <div className='nav-item' style={{marginTop:'auto'}} onClick={logout}>🚪 Logout ({user?.full_name})</div>
      </div>
      <div className='main'>
        {tab==='dashboard' && <Dashboard/>}
        {tab==='tickets' && <Tickets/>}
      </div>
    </div>
  );
};

export default function App(){
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path='/login' element={<Login/>} />
          <Route path='/*' element={<Guard><Shell/></Guard>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
