import React, { useState } from 'react';
import { Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './core/components/AuthContext';
import { LayoutDashboard, Users, UserCog, LogOut, Menu } from 'lucide-react';
import Login from './features/auth/pages/Login';
import AdminDashboard from './features/admin/pages/AdminDashboard';
import FacultyDashboard from './features/faculty/pages/FacultyDashboard';
import './index.css';

const ProtectedRoute = ({ children, allowedRoles }: { children: React.ReactNode, allowedRoles: string[] }) => {
  const { isAuthenticated, user } = useAuth();
  
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user && !allowedRoles.includes(user.role)) {
    return <div style={{ padding: '2rem', textAlign: 'center' }}><h2>Unauthorized</h2><p>You do not have permission to view this page.</p></div>;
  }
  
  return <>{children}</>;
};

const Dashboard = () => {
  const { user, logout } = useAuth();
  return (
    <div className="glass-panel" style={{ padding: '3rem', margin: '2rem auto', maxWidth: '800px', textAlign: 'center' }}>
      <h1 className="text-gradient" style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>Welcome, {user?.role}!</h1>
      <p style={{ color: 'var(--text-secondary)', fontSize: '1.2rem', marginBottom: '2.5rem' }}>
        You've reached the role-based dashboard. Additional features coming soon.
      </p>
      <button className="btn-primary" onClick={logout}><LogOut size={18} /> Logout</button>
    </div>
  );
};

const NotFound = () => (
  <div style={{ padding: '4rem', textAlign: 'center' }}>
    <h2 style={{ fontSize: '3rem', marginBottom: '1rem' }}>404</h2>
    <p style={{ color: 'var(--text-secondary)', fontSize: '1.2rem' }}>Page Not Found</p>
  </div>
);

const Layout = ({ children }: { children: React.ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuth();
  const location = useLocation();

  const isActive = (path: string) => location.pathname === path ? 'active' : '';

  return (
    <div className="layout-container">
      <button className="mobile-nav-toggle" onClick={() => setSidebarOpen(!sidebarOpen)}>
        <Menu size={24} />
      </button>
      
      <div className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '3rem' }}>
          <div style={{ background: 'var(--brand-primary)', padding: '0.5rem', borderRadius: '12px', display: 'flex' }}>
            <img src="/silicon.png" alt="Silicon Logo" style={{ height: '32px', objectFit: 'contain' }} />
          </div>
          <span style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>Induction</span>
        </div>
        
        <div className="sidebar-nav">
          <Link to="/" className={isActive('/')}><LayoutDashboard size={20} /> Dashboard</Link>
          {['superadmin', 'admin', 'developer'].includes(user?.role || '') && <Link to="/admin" className={isActive('/admin')}><UserCog size={20} /> Admin Console</Link>}
          {['teacher'].includes(user?.role || '') && <Link to="/faculty" className={isActive('/faculty')}><Users size={20} /> Faculty Dashboard</Link>}
          
          <div style={{ marginTop: 'auto', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
            <a href="#" onClick={(e) => { e.preventDefault(); logout(); }} style={{ color: '#ef4444' }}><LogOut size={20} /> Logout</a>
          </div>
        </div>
      </div>
      
      <div className="main-content" onClick={() => sidebarOpen && setSidebarOpen(false)}>
        {children}
      </div>
    </div>
  );
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={
        <ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}>
          <Layout><Dashboard /></Layout>
        </ProtectedRoute>
      } />
      <Route path="/admin/*" element={
        <ProtectedRoute allowedRoles={['superadmin', 'admin', 'developer']}>
          <Layout><AdminDashboard /></Layout>
        </ProtectedRoute>
      } />
      <Route path="/faculty" element={
        <ProtectedRoute allowedRoles={['teacher']}>
          <Layout><FacultyDashboard /></Layout>
        </ProtectedRoute>
      } />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}

export default App;
