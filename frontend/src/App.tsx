import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Home, ListChecks, PlusCircle, Settings as SettingsIcon, LogOut, ShieldCheck } from 'lucide-react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Tickets from './pages/Tickets';
import TicketDetail from './pages/TicketDetail';
import CreateTicket from './pages/CreateTicket';
import Settings from './pages/Settings';
import './App.css';

const Guard = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  return user ? <>{children}</> : <Navigate to="/login" />;
};

const Shell = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const activeTab = location.pathname === '/tickets'
    ? 'tickets'
    : location.pathname === '/create-ticket'
      ? 'create-ticket'
      : location.pathname === '/settings'
        ? 'settings'
        : 'dashboard';

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark"><ShieldCheck size={20} strokeWidth={2.2} /></div>
          <div>
            <div className="brand-title">Guardian Inventory</div>
            <div className="brand-subtitle">Warehouse Productivity Management</div>
          </div>
        </div>

        <button className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => navigate('/')}>
          <Home size={16} /> Dashboard
        </button>
        <button className={`nav-item ${activeTab === 'tickets' ? 'active' : ''}`} onClick={() => navigate('/tickets')}>
          <ListChecks size={16} /> Ticket List
        </button>
        <button className={`nav-item ${activeTab === 'create-ticket' ? 'active' : ''}`} onClick={() => navigate('/create-ticket')}>
          <PlusCircle size={16} /> Buat Ticket
        </button>
        <button className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => navigate('/settings')}>
          <SettingsIcon size={16} /> Pengaturan
        </button>

        <div className="sidebar-footer">
          <button className="nav-item logout" onClick={logout}><LogOut size={16} /> Logout</button>
          <div className="user-pill">{user?.full_name}</div>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Guard><Shell /></Guard>}>
            <Route index element={<Dashboard />} />
            <Route path="tickets" element={<Tickets />} />
            <Route path="tickets/:id" element={<TicketDetail />} />
            <Route path="create-ticket" element={<CreateTicket />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
