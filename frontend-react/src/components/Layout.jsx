import { Outlet, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LayoutDashboard, Mic, ClipboardList, Users, LogOut, ShieldCheck } from 'lucide-react';

export default function Layout() {
  const { currentUser, logout } = useAuth();

  return (
    <div id="app-shell" style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100vw' }}>
      <header className="topbar">
        <div className="topbar-left">
          <span style={{ fontSize: '24px' }}>🔒</span>
          <span className="topbar-logo">Secure<span>Call</span></span>
          <span style={{ fontSize: '11px', background: 'rgba(245,166,35,0.15)', color: 'var(--amber)', padding: '3px 8px', borderRadius: '20px', marginLeft: '4px', fontFamily: 'IBM Plex Mono, monospace' }}>AI v2</span>
        </div>
        <div className="topbar-right">
          <div className="user-badge">
            <div className="status-dot"></div>
            <span>{currentUser?.username}</span>
          </div>
          <button className="btn btn-ghost" style={{ padding: '7px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }} onClick={logout}>
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>

      <div className="app-body">
        <nav className="sidebar">
          <NavLink to="/" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} end>
            <span className="nav-icon"><LayoutDashboard size={20} /></span> Dashboard
          </NavLink>
          <NavLink to="/analyze" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <span className="nav-icon"><Mic size={20} /></span> Analyze Call
          </NavLink>
          <NavLink to="/history" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <span className="nav-icon"><ClipboardList size={20} /></span> Call History
          </NavLink>
          <NavLink to="/contacts" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <span className="nav-icon"><Users size={20} /></span> Contacts
          </NavLink>
          
          <div style={{ marginTop: 'auto', padding: '16px 24px', borderTop: '1px solid var(--border)', marginTop: '32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
              <ShieldCheck size={14} style={{ color: 'var(--green)' }} />
              <span>Protected by AI</span>
            </div>
          </div>
        </nav>

        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
