import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './core/components/AuthContext';
import { LayoutDashboard, Users, UserCog, LogOut, Menu, Calendar, Clock, MessageSquare, GraduationCap, Map, Folder, Settings, Bell, Code, Database } from 'lucide-react';
import Login from './features/auth/pages/Login';
import { ChangePasswordModal } from './features/auth/components/ChangePasswordModal';
import AdminDashboard from './features/admin/pages/AdminDashboard';
import DeveloperDashboard from './features/developer/pages/DeveloperDashboard';
import DatabaseViewer from './features/developer/pages/DatabaseViewer';
import FacultyDashboard from './features/faculty/pages/FacultyDashboard';
import ScheduleCMS from './features/cms/pages/ScheduleCMS';
import SessionsCMS from './features/cms/pages/SessionsCMS';
import QACMS from './features/cms/pages/QACMS';
import ClubsCMS from './features/cms/pages/ClubsCMS';
import AttendanceCMS from './features/cms/pages/AttendanceCMS';
import DocumentsCMS from './features/cms/pages/DocumentsCMS';
import SettingsCMS from './features/cms/pages/SettingsCMS';
import QuizHostDashboard from './features/quiz/pages/QuizHostDashboard';
import './index.css';

const ProtectedRoute = ({ children, allowedRoles }: { children: React.ReactNode, allowedRoles: string[] }) => {
  const { isAuthenticated, user } = useAuth();
  
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user && !allowedRoles.includes(user.role)) {
    return (
      <div className="dashboard-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <h2>Unauthorized</h2>
          <p>You do not have permission to view this page.</p>
        </div>
      </div>
    );
  }
  
  return <>{children}</>;
};

const Dashboard = () => {
  const { user, logout } = useAuth();
  // Redirect users to their specific dashboards if they access the root route
  if (user?.role === 'developer') return <Navigate to="/developer" replace />;
  if (user?.role === 'admin' || user?.role === 'superadmin') return <Navigate to="/admin" replace />;
  if (user?.role === 'teacher' || user?.role === 'student_mentor') return <Navigate to="/faculty" replace />;
  
  return (
    <div className="dash-content" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
      <h1 style={{ fontSize: '2.5rem', marginBottom: '1rem', color: 'var(--heading)' }}>Welcome, {user?.role}!</h1>
      <p style={{ color: 'var(--muted)', fontSize: '1.2rem', marginBottom: '2.5rem' }}>
        You've reached the role-based dashboard. Additional features coming soon.
      </p>
      <button className="dash-btn-primary" onClick={logout}><LogOut size={18} /> Logout</button>
    </div>
  );
};

const NotFound = () => (
  <div className="dashboard-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ textAlign: 'center' }}>
      <h2 style={{ fontSize: '3rem', margin: '0 0 1rem', color: 'var(--heading)' }}>404</h2>
      <p style={{ color: 'var(--muted)', fontSize: '1.2rem', margin: 0 }}>Page Not Found</p>
    </div>
  </div>
);

const PlaceholderPage = ({ title }: { title: string }) => {
  return (
    <>
      <div className="topbar">
        <div>
          <h1>{title}</h1>
          <div className="sub">Feature coming soon</div>
        </div>
      </div>
      <div className="dash-content" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: '400px' }}>
        <h2 style={{ fontSize: '1.8rem', color: 'var(--heading)', marginBottom: '1rem' }}>{title}</h2>
        <p style={{ color: 'var(--muted)', fontSize: '1.1rem', maxWidth: '400px', textAlign: 'center' }}>
          This page is currently under development. Stay tuned for updates!
        </p>
      </div>
    </>
  );
};

const Layout = ({ children }: { children: React.ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const { user, logout } = useAuth();
  const location = useLocation();

  const isActive = (path: string) => location.pathname === path ? 'active' : '';

  // Close sidebar on route change on mobile
  useEffect(() => {
    setSidebarOpen(false);
  }, [location]);

  return (
    <div className="dashboard-shell">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div className="sidebar-backdrop open" onClick={() => setSidebarOpen(false)}></div>
      )}

      <aside className={`dash-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sb-brand">
          <div className="sb-mark">
            <img src="/silicon.png" alt="Silicon Logo" />
          </div>
          <div>
            <div className="name"><span>Silicon</span><span className="s2">Induction</span></div>
            <div className="sub">{user?.role === 'developer' ? 'Developer Console' : user?.role === 'teacher' ? 'Faculty Dashboard' : 'Admin Dashboard'}</div>
          </div>
        </div>
        
        <nav className="sb-nav">
          <Link to="/" className={`sb-link ${isActive('/')}`}><LayoutDashboard /> Overview</Link>
          
          {['superadmin', 'admin'].includes(user?.role || '') && (
            <Link to="/admin" className={`sb-link ${isActive('/admin')}`}><UserCog /> Admin Console</Link>
          )}
          
          {user?.role === 'developer' && (
            <Link to="/developer" className={`sb-link ${isActive('/developer')}`}><Code /> Developer Console</Link>
          )}

          {['teacher'].includes(user?.role || '') && (
            <Link to="/faculty" className={`sb-link ${isActive('/faculty')}`}><Users /> Faculty Dashboard</Link>
          )}

          <Link to="/schedule" className={`sb-link ${isActive('/schedule')}`}><Calendar /> Schedule</Link>
          <Link to="/sessions" className={`sb-link ${isActive('/sessions')}`}><Clock /> Sessions</Link>
          <Link to="/qa" className={`sb-link ${isActive('/qa')}`}><MessageSquare /> Q&A Management</Link>
          <Link to="/quiz" className={`sb-link ${isActive('/quiz')}`}><MessageSquare /> Live Quiz</Link>
          <Link to="/clubs" className={`sb-link ${isActive('/clubs')}`}><GraduationCap /> Clubs & Cells</Link>
          <Link to="/attendance" className={`sb-link ${isActive('/attendance')}`}><Users /> Attendance (AttendX)</Link>
          <Link to="/documents" className={`sb-link ${isActive('/documents')}`}><Folder /> Documents</Link>
          
          {['superadmin', 'admin', 'developer'].includes(user?.role || '') && (
            <Link to="/database" className={`sb-link ${isActive('/database')}`}><Database /> Database Viewer</Link>
          )}

          <Link to="/settings" className={`sb-link ${isActive('/settings')}`}><Settings /> System Settings</Link>
        </nav>

        <div className="sb-account">
          <div className="sb-avatar" style={{ cursor: 'pointer' }} onClick={() => setIsChangePasswordOpen(true)} title="Change Password">{user?.username ? user.username.substring(0, 2).toUpperCase() : 'U'}</div>
          <div style={{ cursor: 'pointer' }} onClick={() => setIsChangePasswordOpen(true)} title="Change Password">
            <div className="n">{user?.username || 'User'}</div>
            <div className="r">{user?.role || 'Guest'}</div>
          </div>
          <LogOut size={16} color="#ef4444" style={{ marginLeft: 'auto', cursor: 'pointer' }} onClick={logout} />
        </div>
      </aside>
      
      <div className="dash-main">
        {/* Mobile menu button and topbar logic is generally handled inside the Page components (AdminDashboard, etc.) for more control over topbar actions, but we can pass the setSidebarOpen function if needed, or handle it via a global state. For simplicity, we assume pages have their own topbar or we render a default one if missing. */}
        {children}
      </div>

      <ChangePasswordModal isOpen={isChangePasswordOpen} onClose={() => setIsChangePasswordOpen(false)} />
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
        <ProtectedRoute allowedRoles={['superadmin', 'admin']}>
          <Layout><AdminDashboard /></Layout>
        </ProtectedRoute>
      } />
      <Route path="/developer/*" element={
        <ProtectedRoute allowedRoles={['superadmin', 'developer']}>
          <Layout><DeveloperDashboard /></Layout>
        </ProtectedRoute>
      } />
      <Route path="/faculty/*" element={
        <ProtectedRoute allowedRoles={['teacher']}>
          <Layout><FacultyDashboard /></Layout>
        </ProtectedRoute>
      } />
      
      {/* CMS Routes */}
      <Route path="/schedule" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><ScheduleCMS /></Layout></ProtectedRoute>} />
      <Route path="/sessions" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><SessionsCMS /></Layout></ProtectedRoute>} />
      <Route path="/qa" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><QACMS /></Layout></ProtectedRoute>} />
      <Route path="/quiz" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><QuizHostDashboard /></Layout></ProtectedRoute>} />
      <Route path="/clubs" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><ClubsCMS /></Layout></ProtectedRoute>} />
      <Route path="/attendance" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><AttendanceCMS /></Layout></ProtectedRoute>} />
      <Route path="/documents" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><DocumentsCMS /></Layout></ProtectedRoute>} />
      <Route path="/database" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'developer']}><Layout><DatabaseViewer /></Layout></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute allowedRoles={['superadmin', 'admin', 'teacher', 'developer', 'staff']}><Layout><SettingsCMS /></Layout></ProtectedRoute>} />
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
