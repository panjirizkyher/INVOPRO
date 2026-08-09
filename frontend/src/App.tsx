import { useAuth } from './context/AuthContext';
import LoginView from './components/auth/LoginView';
import Dashboard from './components/Dashboard';
import MasterDataView from './components/master/MasterDataView';
import ImportWizard from './components/import/ImportWizard';
import ExportButtons from './components/export/ExportButtons';
import { useState } from 'react';

type Tab = 'dashboard' | 'master' | 'import' | 'export';

export default function App() {
  const { token, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('dashboard');

  if (!token) return <LoginView />;

  return (
    <div className="app">
      <header className="topbar">
        <strong>WIPMS</strong>
        <nav>
          <button className={tab === 'dashboard' ? 'active' : ''} onClick={() => setTab('dashboard')}>Dashboard</button>
          <button className={tab === 'master' ? 'active' : ''} onClick={() => setTab('master')}>Master Data</button>
          <button className={tab === 'import' ? 'active' : ''} onClick={() => setTab('import')}>Import</button>
          <button className={tab === 'export' ? 'active' : ''} onClick={() => setTab('export')}>Export</button>
        </nav>
        <button className="logout" onClick={logout}>Logout</button>
      </header>
      <main className="content">
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'master' && <MasterDataView />}
        {tab === 'import' && <ImportWizard />}
        {tab === 'export' && <ExportButtons />}
      </main>
    </div>
  );
}
