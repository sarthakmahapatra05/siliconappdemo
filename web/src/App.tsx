import React, { useState } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './core/components/AuthContext';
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
    <div className="glass-panel" style={{ padding: '2rem', margin: '2rem' }}>
      <h1 className="text-gradient">Welcome, {user?.role}!</h1>
      <p style={{ color: 'var(--text-secondary)', marginTop: '1rem' }}>
        This is the role-based dashboard. Additional features coming soon.
      </p>
      <button className="btn-primary" onClick={logout} style={{ marginTop: '2rem', background: 'var(--brand-secondary)' }}>Logout</button>
    </div>
  );
};

const NotFound = () => (
  <div style={{ padding: '2rem', textAlign: 'center' }}>
    <h2>404 - Page Not Found</h2>
  </div>
);

const Layout = ({ children }: { children: React.ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuth();

  return (
    <div className="layout-container">
      <button className="mobile-nav-toggle" onClick={() => setSidebarOpen(!sidebarOpen)}>
        ☰
      </button>
      
      <div className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '2.5rem' }}>
          <div style={{ background: 'var(--brand-primary)', padding: '0.5rem', borderRadius: '8px', display: 'flex' }}>
            <img src="/silicon.png" alt="Silicon Logo" style={{ height: '36px', objectFit: 'contain' }} />
          </div>
          <span style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>Induction</span>
        </div>
        <Link to="/">Dashboard</Link>
        {['superadmin', 'admin', 'developer'].includes(user?.role || '') && <Link to="/admin">Admin Console</Link>}
        {['teacher'].includes(user?.role || '') && <Link to="/faculty">Faculty Dashboard</Link>}
        <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}>Logout</a>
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
      <Route path="/admin" element={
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
