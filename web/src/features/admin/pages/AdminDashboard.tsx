import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import Papa from 'papaparse';
import { useAuth } from '../../../core/components/AuthContext';
import { Shield, Search, MessageSquare, BarChart3, FileSpreadsheet, CheckCircle, Bell, Users, Plus, Upload, Calendar, ChevronRight } from 'lucide-react';
import { DashboardSkeleton } from '../../../core/components/DashboardSkeleton';
import TeacherDashboard from '../../attendx/pages/TeacherDashboard';
import QuizHostDashboard from '../../quiz/pages/QuizHostDashboard';
import QuizBankCMS from '../../quiz/pages/QuizBankCMS';

const AdminDashboard = () => {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const { token } = useAuth();
  const [metrics, setMetrics] = useState({ totalUsers: 0, activeSessions: 0, cacheHits: '0.0%' });
  const [users, setUsers] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  const unreadCount = notifications.filter(n => n.unread).length;
  const navigate = useNavigate();
  
  // Filtering States
  const [userFilter, setUserFilter] = useState('all'); // all, student, teacher, staff
  const [annFilter, setAnnFilter] = useState('all'); // all, official, academics, clubs
  
  // Modals state
  const [isFaModalOpen, setIsFaModalOpen] = useState(false);
  const [faFormData, setFaFormData] = useState({
    group_name: '',
    academic_year: new Date().getFullYear(),
    advisor_head_username: '',
    faculty_advisor_username: '',
    student_mentor_username: '',
    max_students: 15
  });
  
  const [isBulkModalOpen, setIsBulkModalOpen] = useState<'master' | 'students' | 'mentors' | null>(null);
  const [bulkFile, setBulkFile] = useState<File | null>(null);

  // Group Details Modal State
  const [faGroups, setFaGroups] = useState<any[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<any>(null);
  const [groupStudents, setGroupStudents] = useState<any[]>([]);
  const [isGroupDetailsModalOpen, setIsGroupDetailsModalOpen] = useState(false);
  const [groupEditMode, setGroupEditMode] = useState(false);
  const [groupEditForm, setGroupEditForm] = useState({ advisor_head_username: '', faculty_advisor_username: '', student_mentor_username: '' });
  const [newStudentUsername, setNewStudentUsername] = useState('');
  
  // Action state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{type: 'success' | 'error', message: string} | null>(null);

  const handleCreateFaGroup = async () => {
    setIsSubmitting(true);
    setActionFeedback(null);
    try {
      const response = await fetch('http://localhost:3000/api/admin/groups', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(faFormData)
      });
      const data = await response.json();
      if (response.ok) {
        setActionFeedback({ type: 'success', message: data.message || 'Group created successfully.' });
        setTimeout(() => { setIsFaModalOpen(false); setActionFeedback(null); }, 2000);
      } else {
        setActionFeedback({ type: 'error', message: data.error || 'Failed to create group.' });
      }
    } catch (e: any) {
      setActionFeedback({ type: 'error', message: e.message || 'Network error occurred.' });
    }
    setIsSubmitting(false);
  };

  const handleBulkSubmit = () => {
    if (!bulkFile) {
      setActionFeedback({ type: 'error', message: 'Please select a file first.' });
      return;
    }
    
    setIsSubmitting(true);
    setActionFeedback(null);
    
    Papa.parse(bulkFile, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const parsedData = results.data;
        if (!parsedData || parsedData.length === 0) {
          setActionFeedback({ type: 'error', message: 'CSV file is empty or invalid.' });
          setIsSubmitting(false);
          return;
        }

        try {
          let endpoint = '/api/admin/bulk-allot';
          if (isBulkModalOpen === 'mentors') endpoint = '/api/admin/mentors/bulk-allot';
          if (isBulkModalOpen === 'master') endpoint = '/api/admin/users/master-upload';

          const response = await fetch(`http://localhost:3000${endpoint}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(parsedData)
          });
          const data = await response.json();
          if (response.ok) {
            setActionFeedback({ type: 'success', message: data.message || 'Allotment successful.' });
            if (data.errors && data.errors.length > 0) {
               console.warn("Some rows failed:", data.errors);
               // could display these errors to the user in a more advanced UI
            }
            setTimeout(() => { setIsBulkModalOpen(null); setActionFeedback(null); }, 2000);
          } else {
            setActionFeedback({ type: 'error', message: data.error || 'Bulk allotment failed.' });
          }
        } catch (e: any) {
          setActionFeedback({ type: 'error', message: e.message || 'Network error occurred.' });
        }
        setIsSubmitting(false);
      },
      error: (error) => {
        setActionFeedback({ type: 'error', message: 'Failed to parse CSV: ' + error.message });
        setIsSubmitting(false);
      }
    });
  };

  const handleDownloadTemplate = () => {
    let headers = "";
    let filename = "";
    if (isBulkModalOpen === 'mentors') {
      headers = "student_mentor_id_ref,group_name\n";
      filename = "faculty_advisor_groups_template.csv";
    } else if (isBulkModalOpen === 'master') {
      headers = "username,full_name,role,mother_name,dob,email,mobile_number,group_name,batch_year\n";
      filename = "master_user_provisioning_template.csv";
    } else {
      headers = "user_id_ref,faculty_advisor_group_id_ref\n";
      filename = "students_allotment_template.csv";
    }
    const csvContent = "data:text/csv;charset=utf-8," + headers;
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const fetchGroups = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/admin/groups', { headers: { 'Authorization': `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        setFaGroups(data);
      }
    } catch(e) { console.error('Failed to fetch groups', e); }
  };

  const fetchData = async () => {
    try {
      const mRes = await fetch('http://localhost:3000/api/admin/metrics', { headers: { 'Authorization': `Bearer ${token}` } });
      if (mRes.ok) setMetrics(await mRes.json());

      const uRes = await fetch(`http://localhost:3000/api/admin/users/search?q=${searchQuery || 'a'}`, { headers: { 'Authorization': `Bearer ${token}` } });
      if (uRes.ok) { const d = await uRes.json(); setUsers(d.users || []); }

      const aRes = await fetch('http://localhost:3000/api/cms/announcements', { headers: { 'Authorization': `Bearer ${token}` } });
      if (aRes.ok) { const d = await aRes.json(); setAnnouncements(d.data || d || []); }
      
      const nRes = await fetch('http://localhost:3000/api/users/me/notifications', { headers: { 'Authorization': `Bearer ${token}` } });
      if (nRes.ok) setNotifications(await nRes.json());

      await fetchGroups();
    } catch (e) {
      console.error(e);
    }
  };

  const fetchGroupStudents = async (groupId: string) => {
    try {
      const res = await fetch(`http://localhost:3000/api/admin/groups/${groupId}/students`, { headers: { 'Authorization': `Bearer ${token}` } });
      if (res.ok) setGroupStudents(await res.json());
    } catch(e) { console.error('Failed to fetch group students', e); }
  };

  const openGroupDetails = (group: any) => {
    setSelectedGroup(group);
    setGroupEditMode(false);
    setGroupEditForm({
      advisor_head_username: group.advisor_head?.username || '',
      faculty_advisor_username: group.faculty_advisor?.username || '',
      student_mentor_username: group.student_mentor?.username || ''
    });
    setNewStudentUsername('');
    fetchGroupStudents(group.id);
    setIsGroupDetailsModalOpen(true);
  };

  const handleUpdateGroupRoles = async () => {
    setIsSubmitting(true); setActionFeedback(null);
    try {
      const res = await fetch(`http://localhost:3000/api/admin/groups/${selectedGroup.id}`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(groupEditForm)
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'Group roles updated successfully' });
        await fetchGroups();
        // Update selected group local state roughly
        setSelectedGroup({ ...selectedGroup, ...groupEditForm }); 
        setGroupEditMode(false);
      } else {
        setActionFeedback({ type: 'error', message: data.error || 'Update failed' });
      }
    } catch(e:any) { setActionFeedback({ type: 'error', message: e.message }); }
    setIsSubmitting(false);
  };

  const handleAddStudentToGroup = async () => {
    if (!newStudentUsername.trim()) return;
    setIsSubmitting(true); setActionFeedback(null);
    try {
      const res = await fetch(`http://localhost:3000/api/admin/groups/${selectedGroup.id}/students`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: newStudentUsername })
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'Student added successfully' });
        setNewStudentUsername('');
        fetchGroupStudents(selectedGroup.id);
        fetchGroups();
      } else {
        setActionFeedback({ type: 'error', message: data.error || 'Failed to add student' });
      }
    } catch(e:any) { setActionFeedback({ type: 'error', message: e.message }); }
    setIsSubmitting(false);
  };

  const handleRemoveStudentFromGroup = async (username: string) => {
    if (!window.confirm(`Remove student ${username} from this group?`)) return;
    setIsSubmitting(true); setActionFeedback(null);
    try {
      const res = await fetch(`http://localhost:3000/api/admin/groups/${selectedGroup.id}/students/${username}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'Student removed' });
        fetchGroupStudents(selectedGroup.id);
        fetchGroups();
      } else {
        setActionFeedback({ type: 'error', message: data.error || 'Failed to remove student' });
      }
    } catch(e:any) { setActionFeedback({ type: 'error', message: e.message }); }
    setIsSubmitting(false);
  };

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 800);
    if (token) fetchData();
    return () => clearTimeout(timer);
  }, [token, searchQuery]);

  // User Management State
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);
  const [addUserForm, setAddUserForm] = useState({ name: '', username: '', password: '', user_type: 'student', mobile_number: '' });
  
  const [isManageUserModalOpen, setIsManageUserModalOpen] = useState(false);
  const [manageUser, setManageUser] = useState<any>(null);
  const [newPlaintextPassword, setNewPlaintextPassword] = useState<string | null>(null);
  const [newRole, setNewRole] = useState('student');

  // Announcement State
  const [isAnnModalOpen, setIsAnnModalOpen] = useState(false);
  const [annForm, setAnnForm] = useState({ title: '', content: '', category: 'official', audience: 'all' });

  const handleAddUser = async () => {
    setIsSubmitting(true); setActionFeedback(null);
    try {
      const res = await fetch('http://localhost:3000/api/admin/users', {
        method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(addUserForm)
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'User added successfully' });
        fetchData();
        setTimeout(() => { setIsAddUserModalOpen(false); setActionFeedback(null); }, 1500);
      } else setActionFeedback({ type: 'error', message: data.error || 'Failed to add user' });
    } catch(e:any) { setActionFeedback({ type: 'error', message: e.message }); }
    setIsSubmitting(false);
  };

  const handleUpdateRole = async () => {
    if (!manageUser) return;
    setIsSubmitting(true); setActionFeedback(null);
    try {
      const res = await fetch('http://localhost:3000/api/admin/roles/assign', {
        method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_user_id: manageUser.id, new_role: newRole })
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'Role updated successfully' });
        fetchData();
      } else setActionFeedback({ type: 'error', message: data.error || 'Failed to update role' });
    } catch(e:any) { setActionFeedback({ type: 'error', message: e.message }); }
    setIsSubmitting(false);
  };

  const handleResetPassword = async () => {
    if (!manageUser || !window.confirm("Are you sure you want to reset this user's password?")) return;
    setIsSubmitting(true);
    setNewPlaintextPassword(null);
    try {
      const res = await fetch(`http://localhost:3000/api/admin/users/${manageUser.id}/reset-password`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'Password reset successfully.' });
        setNewPlaintextPassword(data.new_password);
      } else {
        setActionFeedback({ type: 'error', message: data.error || 'Failed to reset password' });
      }
    } catch (e) {
      setActionFeedback({ type: 'error', message: 'Network error resetting password' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!manageUser || !window.confirm("Are you sure you want to delete this user? This cannot be undone.")) return;
    setIsSubmitting(true); setActionFeedback(null);
    try {
      const res = await fetch(`http://localhost:3000/api/admin/users/${manageUser.id}`, {
        method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'User deleted successfully' });
        fetchData();
        setTimeout(() => { setIsManageUserModalOpen(false); setActionFeedback(null); }, 1500);
      } else setActionFeedback({ type: 'error', message: data.error || 'Failed to delete user' });
    } catch(e:any) { setActionFeedback({ type: 'error', message: e.message }); }
    setIsSubmitting(false);
  };

  const handleCreateAnnouncement = async () => {
    setIsSubmitting(true); setActionFeedback(null);
    try {
      const res = await fetch('http://localhost:3000/api/cms/announcements', {
        method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(annForm)
      });
      const data = await res.json();
      if (res.ok) {
        setActionFeedback({ type: 'success', message: 'Announcement created successfully' });
        fetchData();
        setTimeout(() => { setIsAnnModalOpen(false); setActionFeedback(null); }, 1500);
      } else setActionFeedback({ type: 'error', message: data.error || 'Failed to create' });
    } catch(e:any) { setActionFeedback({ type: 'error', message: e.message }); }
    setIsSubmitting(false);
  };

  const filteredUsers = userFilter === 'all' ? users : users.filter(u => u.user_type === userFilter);
  const filteredAnns = annFilter === 'all' ? announcements : announcements.filter(a => a.category === annFilter);

  if (loading) return <DashboardSkeleton sidebarOpen={false} setSidebarOpen={() => {}} />;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{activeTab === 'overview' ? 'Overview' : activeTab === 'users' ? 'Users' : activeTab === 'attendx' ? 'AttendX Dashboard' : activeTab === 'live_quiz' ? 'Live Quiz' : 'Announcements'}</h1>
          <div className="sub">
            {activeTab === 'overview' && 'Welcome back, Admin 👋'}
            {activeTab === 'users' && `${metrics.totalUsers} students · 42 volunteers · 8 staff`}
            {activeTab === 'announcements' && 'Compose and manage announcements sent to students'}
            {activeTab === 'attendx' && 'Manage live attendance sessions'}
            {activeTab === 'live_quiz' && 'Host Kahoot-style live quizzes'}
          </div>
        </div>
        <div className="top-actions">
          {activeTab === 'overview' && (
             <div className="date-pick"><Calendar size={14} /> 11 July 2026</div>
          )}
          {activeTab === 'users' && (
             <div className="search-field" style={{ margin: 0 }}>
               <Search size={16} />
               <input 
                 type="text" 
                 placeholder="Search users..." 
                 className="dash-input" 
                 style={{ border: 'none', padding: 0 }} 
                 value={searchQuery}
                 onChange={(e) => setSearchQuery(e.target.value)}
               />
             </div>
          )}
          <div style={{ position: 'relative' }}>
            <div 
              className="bell-wrap" 
              onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
            >
              <Bell size={17} />
              {unreadCount > 0 && <span className="bell-count">{unreadCount}</span>}
            </div>

            {isNotificationsOpen && (
              <div style={{
                position: 'absolute',
                top: '48px',
                right: '0',
                width: '320px',
                background: 'var(--surface)',
                borderRadius: '12px',
                border: '1px solid var(--hairline)',
                boxShadow: '0 10px 25px rgba(0,0,0,0.05)',
                zIndex: 100,
                overflow: 'hidden'
              }}>
                <div style={{ padding: '16px', borderBottom: '1px solid var(--hairline)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Notifications</h4>
                  {unreadCount > 0 && (
                    <button 
                      onClick={() => setNotifications(notifications.map(n => ({ ...n, unread: false })))}
                      style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '12px', cursor: 'pointer', fontWeight: 500 }}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
                  {notifications.length > 0 ? notifications.map(notif => (
                    <div 
                      key={notif.id}
                      style={{ 
                        padding: '12px 16px', 
                        borderBottom: '1px solid var(--hairline)',
                        background: notif.unread ? 'rgba(0, 45, 98, 0.03)' : 'transparent',
                        display: 'flex',
                        gap: '12px'
                      }}
                    >
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: notif.unread ? 'var(--primary)' : 'transparent', marginTop: '6px' }} />
                      <div>
                        <div style={{ fontSize: '13px', color: 'var(--heading)', fontWeight: notif.unread ? 600 : 400 }}>{notif.text}</div>
                        <div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '4px' }}>{notif.time}</div>
                      </div>
                    </div>
                  )) : (
                    <div style={{ padding: '24px', textAlign: 'center', color: 'var(--muted)', fontSize: '13px' }}>
                      No notifications
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          <button className="dash-btn-primary" onClick={() => {
            if (activeTab === 'overview') setIsAnnModalOpen(true);
            else if (activeTab === 'users') setIsAddUserModalOpen(true);
            else setIsAnnModalOpen(true);
          }}>
            {activeTab === 'overview' ? <><Plus size={15}/> Create</> : activeTab === 'users' ? <><Plus size={15}/> Add User</> : <><Plus size={15}/> New Announcement</>}
          </button>
        </div>
      </div>

      {/* Internal Tabs - Optional, for demoing navigation between states without router setup */}
      <div style={{ padding: '0 28px', display: 'flex', gap: '8px', borderBottom: '1px solid var(--hairline)', background: 'var(--bg)', overflowX: 'auto' }}>
        <button onClick={() => setActiveTab('overview')} style={{ padding: '12px 16px', borderBottom: activeTab === 'overview' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'overview' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Overview</button>
        <button onClick={() => setActiveTab('users')} style={{ padding: '12px 16px', borderBottom: activeTab === 'users' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'users' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Users</button>
        <button onClick={() => setActiveTab('announcements')} style={{ padding: '12px 16px', borderBottom: activeTab === 'announcements' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'announcements' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Announcements</button>
        <button onClick={() => setActiveTab('attendx')} style={{ padding: '12px 16px', borderBottom: activeTab === 'attendx' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'attendx' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>AttendX</button>
        <button onClick={() => setActiveTab('live_quiz')} style={{ padding: '12px 16px', borderBottom: activeTab === 'live_quiz' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'live_quiz' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Live Quiz</button>
        <button onClick={() => setActiveTab('quiz_bank')} style={{ padding: '12px 16px', borderBottom: activeTab === 'quiz_bank' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'quiz_bank' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Quiz Bank</button>
      </div>

      <div className="dash-content">
        {activeTab === 'attendx' && (
          <TeacherDashboard />
        )}

        {activeTab === 'live_quiz' && (
          <QuizHostDashboard />
        )}
        
        {activeTab === 'quiz_bank' && (
          <QuizBankCMS />
        )}
        
        {activeTab === 'overview' && (
          <>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-ic" style={{ background: 'var(--primary-soft)' }}><Users color="var(--primary)" /></div>
                <div className="stat-label">Total Students</div>
                <div className="stat-value">{metrics.totalUsers}</div>
                <div className="stat-delta">↑ 12 this week</div>
              </div>
              <div className="stat-card">
                <div className="stat-ic" style={{ background: 'var(--success-bg)' }}><Calendar color="var(--success-tx)" /></div>
                <div className="stat-label">Sessions Today</div>
                <div className="stat-value">{metrics.activeSessions}</div>
                <div className="stat-delta info">● 2 ongoing</div>
              </div>
              <div className="stat-card">
                <div className="stat-ic" style={{ background: 'var(--info-bg)' }}><MessageSquare color="var(--info-tx)" /></div>
                <div className="stat-label">Live Q&A</div>
                <div className="stat-value">5</div>
                <div className="stat-delta info">● active sessions</div>
              </div>
              <div className="stat-card">
                <div className="stat-ic" style={{ background: 'var(--warning-bg)' }}><Bell color="var(--warning-tx)" /></div>
                <div className="stat-label">Announcements</div>
                <div className="stat-value">3</div>
                <div className="stat-delta warn">unread by some users</div>
              </div>
              <div className="stat-card">
                <div className="stat-ic" style={{ background: 'var(--primary-soft)' }}><CheckCircle color="var(--primary)" /></div>
                <div className="stat-label">Today's Attendance</div>
                <div className="stat-value">78%</div>
                <div className="stat-delta">● avg. till now</div>
              </div>
            </div>

            <div className="grid-3">
              <div className="panel">
                <div className="panel-head">
                  <h2>Today's Schedule</h2>
                  <div className="link">View full schedule <ChevronRight size={12}/></div>
                </div>
                <div className="panel-body">
                   <div style={{ padding: '20px', textAlign: 'center', color: 'var(--muted)', fontSize: '13px' }}>
                     No schedule events fetched for today.
                   </div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>Announcement Reach</h2>
                  <span className="sub">Last 7 Days</span>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '150px', height: '150px', borderRadius: '50%', border: '8px solid var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', marginBottom: '16px' }}>
                    <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--heading)' }}>92%</div>
                    <div style={{ fontSize: '9.5px', color: 'var(--muted)' }}>Avg. Delivery</div>
                  </div>
                  <div style={{ width: '100%', fontSize: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}><div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--primary)' }}></div> Delivered</span>
                      <strong style={{ fontFamily: 'var(--font-mono)' }}>6,210</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}><div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--success)' }}></div> Opened</span>
                      <strong style={{ fontFamily: 'var(--font-mono)' }}>5,702</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-head"><h2>Quick Actions</h2></div>
                <div className="panel-body">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 10px', borderRadius: '9px', cursor: 'pointer' }} onClick={() => setIsAnnModalOpen(true)}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '9px', background: 'var(--warning-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Bell size={16} color="var(--warning-tx)"/></div>
                    <span style={{ fontSize: '12.5px', fontWeight: 600, flex: 1 }}>Create Announcement</span>
                    <ChevronRight size={14} color="var(--muted)"/>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 10px', borderRadius: '9px', cursor: 'pointer' }} onClick={() => navigate('/faculty/sessions')}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '9px', background: 'var(--success-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Calendar size={16} color="var(--success-tx)"/></div>
                    <span style={{ fontSize: '12.5px', fontWeight: 600, flex: 1 }}>Add New Session</span>
                    <ChevronRight size={14} color="var(--muted)"/>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 10px', borderRadius: '9px', cursor: 'pointer' }} onClick={() => navigate('/cms/documents')}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '9px', background: 'var(--info-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Upload size={16} color="var(--info-tx)"/></div>
                    <span style={{ fontSize: '12.5px', fontWeight: 600, flex: 1 }}>Upload Document</span>
                    <ChevronRight size={14} color="var(--muted)"/>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 10px', borderRadius: '9px', cursor: 'pointer' }} onClick={() => alert('Reporting feature coming soon!')}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '9px', background: 'var(--primary-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><BarChart3 size={16} color="var(--primary)"/></div>
                    <span style={{ fontSize: '12.5px', fontWeight: 600, flex: 1 }}>View Reports</span>
                    <ChevronRight size={14} color="var(--muted)"/>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid-3 two-col">
              <div className="panel" style={{ gridColumn: 'span 2' }}>
                <div className="panel-head">
                  <h2>Content Approval Queue</h2>
                  <span className="sub">7 pending</span>
                </div>
                <div className="panel-body">
                  <div style={{ padding: '20px', textAlign: 'center', color: 'var(--muted)', fontSize: '13px' }}>
                    No pending content requiring approval.
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'users' && (
          <>
            <div className="panel" style={{ marginBottom: '24px' }}>
               <div className="panel-head">
                 <h2>User Provisioning & Squad Management</h2>
                 <span className="sub">Onboard users and manage Faculty Advisor groups</span>
               </div>
               <div className="panel-body" style={{ display: 'flex', gap: '24px', padding: '20px' }}>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ fontSize: '13px', marginBottom: '12px', color: 'var(--heading)' }}>Bulk Setup</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px' }}>
                      <button className="dash-btn-primary" style={{ justifyContent: 'center', height: '120px', flexDirection: 'column', gap: '10px', borderRadius: '12px' }} onClick={() => setIsBulkModalOpen('master')}>
                        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Upload size={20} color="#fff" /> 
                        </div>
                        <div style={{ textAlign: 'center' }}>
                           <div style={{ fontWeight: 600, fontSize: '14px' }}>Master CSV Upload</div>
                           <div style={{ fontSize: '11px', opacity: 0.8, marginTop: '4px', fontWeight: 400 }}>Setup all users & squads</div>
                        </div>
                      </button>
                      
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <button className="dash-btn-outline" style={{ justifyContent: 'center', flex: 1, fontSize: '12px' }} onClick={() => setIsBulkModalOpen('students')}>
                          <Upload size={13} /> Legacy Students CSV
                        </button>
                        <button className="dash-btn-outline" style={{ justifyContent: 'center', flex: 1, fontSize: '12px' }} onClick={() => setIsBulkModalOpen('mentors')}>
                          <Upload size={13} /> Legacy Mentors CSV
                        </button>
                        <button className="dash-btn-outline" style={{ justifyContent: 'center', flex: 1, fontSize: '12px' }} onClick={() => setIsFaModalOpen(true)}>
                          <Plus size={13} /> Create FA Group
                        </button>
                      </div>
                    </div>
                  </div>
                  
                  <div style={{ width: '1px', background: 'var(--hairline)' }}></div>
                  
                  <div style={{ flex: 1.5 }}>
                    <h3 style={{ fontSize: '13px', marginBottom: '12px', color: 'var(--heading)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                       Squads Overview
                       <span style={{ fontSize: '11px', color: 'var(--muted)', fontWeight: 400 }}>{faGroups.length} total</span>
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '120px', overflowY: 'auto', paddingRight: '8px' }}>
                      {faGroups.length === 0 ? (
                        <div style={{ padding: '30px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: '13px', background: 'var(--surface)', borderRadius: '8px' }}>
                          No squads have been generated yet.
                        </div>
                      ) : faGroups.map(group => (
                        <div key={group.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'var(--surface)', borderRadius: '8px', cursor: 'pointer', border: '1px solid var(--hairline)', transition: 'all 0.2s ease' }} onClick={() => openGroupDetails(group)} onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--primary-soft)')} onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--hairline)')}>
                          <div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--heading)' }}>{group.group_name}</div>
                            <div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '4px' }}>{group.faculty_advisor?.display_name || 'No FA'} • {group.student_count}/{group.max_students} Students</div>
                          </div>
                          <ChevronRight size={14} color="var(--muted)"/>
                        </div>
                      ))}
                    </div>
                  </div>
               </div>
            </div>

            <div style={{ display: 'flex', gap: '6px', marginBottom: '16px' }}>
              <button className={`dash-btn-${userFilter === 'all' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(userFilter !== 'all' ? {border: 'none', background: 'var(--bg)'} : {boxShadow: 'none'}) }} onClick={() => setUserFilter('all')}>All</button>
              <button className={`dash-btn-${userFilter === 'student' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(userFilter !== 'student' ? {border: 'none', background: 'var(--bg)'} : {boxShadow: 'none'}) }} onClick={() => setUserFilter('student')}>Students</button>
              <button className={`dash-btn-${userFilter === 'teacher' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(userFilter !== 'teacher' ? {border: 'none', background: 'var(--bg)'} : {boxShadow: 'none'}) }} onClick={() => setUserFilter('teacher')}>Teachers</button>
              <button className={`dash-btn-${userFilter === 'staff' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(userFilter !== 'staff' ? {border: 'none', background: 'var(--bg)'} : {boxShadow: 'none'}) }} onClick={() => setUserFilter('staff')}>Staff</button>
            </div>
            <div className="panel">
              <table className="data-table">
                <thead><tr><th>Name</th><th>Role</th><th>Sub Role</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: '20px' }}>No users found.</td></tr>
                  ) : filteredUsers.map(u => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ width: '30px', height: '30px', borderRadius: '8px', background: 'var(--primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>
                            {u.display_name?.substring(0, 2).toUpperCase() || 'U'}
                          </div>
                          <div><div style={{ fontWeight: 700, fontSize: '12.8px', color: 'var(--heading)' }}>{u.display_name || 'Unknown User'}</div><div style={{ fontSize: '11px', color: 'var(--muted)' }}>{u.username}</div></div>
                        </div>
                      </td>
                      <td>
                        <span className="status-chip" style={{ 
                          background: u.user_type === 'student' ? 'var(--primary-soft)' : (u.user_type === 'teacher' ? 'var(--info-bg)' : 'var(--purple)'), 
                          color: u.user_type === 'student' ? 'var(--primary)' : (u.user_type === 'teacher' ? 'var(--info-tx)' : '#fff') 
                        }}>
                          {u.user_type ? u.user_type.charAt(0).toUpperCase() + u.user_type.slice(1) : 'Unknown'}
                        </span>
                      </td>
                      <td>{u.sub_role || '—'}</td>
                      <td><span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}><div style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--success)' }}></div> Active</span></td>
                      <td><button className="dash-btn-outline" style={{ padding: '4px 8px', fontSize: '11px' }} onClick={() => { setManageUser(u); setNewRole(u.user_type); setNewPlaintextPassword(null); setIsManageUserModalOpen(true); }}>Manage</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ padding: '14px 16px', fontSize: '12px', color: 'var(--muted)', display: 'flex', justifyContent: 'space-between' }}>
                <span>Showing {filteredUsers.length} results</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button className="dash-btn-primary" style={{ width: '28px', height: '28px', padding: 0, justifyContent: 'center' }}>1</button>
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'announcements' && (
          <>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '16px' }}>
              <button className={`dash-btn-${annFilter === 'all' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(annFilter !== 'all' ? {border: 'none', background: 'var(--surface)'} : {boxShadow: 'none'}) }} onClick={() => setAnnFilter('all')}>All</button>
              <button className={`dash-btn-${annFilter === 'official' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(annFilter !== 'official' ? {border: 'none', background: 'var(--surface)'} : {boxShadow: 'none'}) }} onClick={() => setAnnFilter('official')}>Official</button>
              <button className={`dash-btn-${annFilter === 'academics' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(annFilter !== 'academics' ? {border: 'none', background: 'var(--surface)'} : {boxShadow: 'none'}) }} onClick={() => setAnnFilter('academics')}>Academics</button>
              <button className={`dash-btn-${annFilter === 'clubs' ? 'primary' : 'outline'}`} style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px', ...(annFilter !== 'clubs' ? {border: 'none', background: 'var(--surface)'} : {boxShadow: 'none'}) }} onClick={() => setAnnFilter('clubs')}>Clubs</button>
            </div>
            <div className="panel">
              {filteredAnns.length === 0 ? (
                <div style={{ padding: '20px', textAlign: 'center', color: 'var(--muted)' }}>No announcements available.</div>
              ) : filteredAnns.map(ann => (
                <div key={ann.id} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 16px', borderBottom: '1px solid var(--hairline)' }}>
                  <span className="status-chip" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                    {ann.category ? ann.category.charAt(0).toUpperCase() + ann.category.slice(1) : 'General'}
                  </span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--heading)', marginBottom: '2px' }}>{ann.title}</div>
                    <div style={{ fontSize: '11.5px', color: 'var(--muted)' }}>{new Date(ann.created_at).toLocaleString()}</div>
                  </div>
                  <span className="status-chip sent" style={{ background: 'var(--success-bg)', color: 'var(--success-tx)' }}>Sent</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* FA Modal */}
      {isFaModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ width: '400px', margin: 0, maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="panel-head"><h2>Create Faculty Advisor Group</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              {actionFeedback && (
                <div style={{ padding: '10px', marginBottom: '16px', borderRadius: '6px', background: actionFeedback.type === 'error' ? 'var(--danger-bg)' : 'var(--success-bg)', color: actionFeedback.type === 'error' ? 'var(--danger-tx)' : 'var(--success-tx)', fontSize: '13px' }}>
                  {actionFeedback.message}
                </div>
              )}
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Group Name</label>
              <input type="text" placeholder="e.g., Squad A" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={faFormData.group_name} onChange={e => setFaFormData({...faFormData, group_name: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Academic Year</label>
              <input type="number" placeholder="2026" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={faFormData.academic_year || ''} onChange={e => setFaFormData({...faFormData, academic_year: parseInt(e.target.value) || 2026})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Advisor Head (Username)</label>
              <input type="text" placeholder="head_faculty" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={faFormData.advisor_head_username} onChange={e => setFaFormData({...faFormData, advisor_head_username: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Faculty Advisor (Username)</label>
              <input type="text" placeholder="fac_adv" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={faFormData.faculty_advisor_username} onChange={e => setFaFormData({...faFormData, faculty_advisor_username: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Student Mentor (Username - Optional)</label>
              <input type="text" placeholder="21b2069" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={faFormData.student_mentor_username} onChange={e => setFaFormData({...faFormData, student_mentor_username: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Max Capacity</label>
              <input type="number" placeholder="15" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={faFormData.max_students || ''} onChange={e => setFaFormData({...faFormData, max_students: parseInt(e.target.value) || 15})} />
              
              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => { setIsFaModalOpen(false); setActionFeedback(null); }} disabled={isSubmitting}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleCreateFaGroup} disabled={isSubmitting}>{isSubmitting ? 'Creating...' : 'Create Group'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk CSV Modal */}
      {isGroupDetailsModalOpen && selectedGroup && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ width: '550px', margin: 0, maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="panel-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2>Manage Squad: {selectedGroup.group_name}</h2>
              <button className="dash-btn-outline" style={{ padding: '4px 8px', fontSize: '11px' }} onClick={() => setIsGroupDetailsModalOpen(false)}>Close</button>
            </div>
            <div className="panel-body">
              {actionFeedback && (
                <div style={{ padding: '10px', marginBottom: '16px', borderRadius: '6px', background: actionFeedback.type === 'error' ? 'var(--danger-bg)' : 'var(--success-bg)', color: actionFeedback.type === 'error' ? 'var(--danger-tx)' : 'var(--success-tx)', fontSize: '13px' }}>
                  {actionFeedback.message}
                </div>
              )}
              
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h4 style={{ fontSize: '13px', color: 'var(--heading)' }}>Staff & Mentors</h4>
                <button className="dash-btn-outline" style={{ padding: '4px 10px', fontSize: '11px' }} onClick={() => setGroupEditMode(!groupEditMode)}>
                  {groupEditMode ? 'Cancel Edit' : 'Edit Roles'}
                </button>
              </div>
              
              <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '8px', marginBottom: '20px' }}>
                {!groupEditMode ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ fontSize: '12px' }}><span style={{ color: 'var(--muted)', width: '100px', display: 'inline-block' }}>Advisor Head:</span> <strong>{selectedGroup.advisor_head?.display_name || 'Not assigned'}</strong> <span style={{ color: 'var(--muted)' }}>({selectedGroup.advisor_head?.username || 'N/A'})</span></div>
                    <div style={{ fontSize: '12px' }}><span style={{ color: 'var(--muted)', width: '100px', display: 'inline-block' }}>Faculty Advisor:</span> <strong>{selectedGroup.faculty_advisor?.display_name || 'Not assigned'}</strong> <span style={{ color: 'var(--muted)' }}>({selectedGroup.faculty_advisor?.username || 'N/A'})</span></div>
                    <div style={{ fontSize: '12px' }}><span style={{ color: 'var(--muted)', width: '100px', display: 'inline-block' }}>Student Mentor:</span> <strong>{selectedGroup.student_mentor?.display_name || 'Not assigned'}</strong> <span style={{ color: 'var(--muted)' }}>({selectedGroup.student_mentor?.username || 'N/A'})</span></div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <input type="text" placeholder="Advisor Head Username" className="dash-input" value={groupEditForm.advisor_head_username} onChange={e => setGroupEditForm({...groupEditForm, advisor_head_username: e.target.value})} />
                    <input type="text" placeholder="Faculty Advisor Username" className="dash-input" value={groupEditForm.faculty_advisor_username} onChange={e => setGroupEditForm({...groupEditForm, faculty_advisor_username: e.target.value})} />
                    <input type="text" placeholder="Student Mentor Username" className="dash-input" value={groupEditForm.student_mentor_username} onChange={e => setGroupEditForm({...groupEditForm, student_mentor_username: e.target.value})} />
                    <button className="dash-btn-primary" style={{ marginTop: '4px', justifyContent: 'center' }} onClick={handleUpdateGroupRoles} disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save Roles'}</button>
                  </div>
                )}
              </div>

              <h4 style={{ fontSize: '13px', color: 'var(--heading)', marginBottom: '10px' }}>Student Roster ({groupStudents.length}/{selectedGroup.max_students})</h4>
              
              <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
                <input type="text" placeholder="Student Username (e.g. 21bXXXX)" className="dash-input" style={{ flex: 1 }} value={newStudentUsername} onChange={e => setNewStudentUsername(e.target.value)} />
                <button className="dash-btn-primary" onClick={handleAddStudentToGroup} disabled={isSubmitting || !newStudentUsername.trim()}>Add</button>
              </div>

              <div style={{ border: '1px solid var(--hairline)', borderRadius: '8px', overflow: 'hidden' }}>
                <table className="data-table" style={{ margin: 0 }}>
                  <thead style={{ background: 'var(--bg)' }}><tr><th>Roll No</th><th>Student</th><th>Action</th></tr></thead>
                  <tbody>
                    {groupStudents.length === 0 ? (
                      <tr><td colSpan={3} style={{ textAlign: 'center', padding: '16px', color: 'var(--muted)', fontSize: '12px' }}>No students assigned.</td></tr>
                    ) : groupStudents.map(s => (
                      <tr key={s.id}>
                        <td style={{ fontSize: '12px' }}>{s.roll_number || '-'}</td>
                        <td>
                          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--heading)' }}>{s.display_name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{s.username}</div>
                        </td>
                        <td>
                          <button className="dash-btn-outline" style={{ padding: '4px 8px', fontSize: '11px', color: 'var(--danger-tx)', borderColor: 'var(--danger-bg)' }} onClick={() => handleRemoveStudentFromGroup(s.username)} disabled={isSubmitting}>Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              
            </div>
          </div>
        </div>
      )}

      {/* Bulk CSV Modal */}
      {isBulkModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ width: '400px', margin: 0 }}>
            <div className="panel-head"><h2>{isBulkModalOpen === 'mentors' ? 'Bulk Mentor Allotment' : isBulkModalOpen === 'master' ? 'Master User Setup' : 'Bulk CSV Allotment'}</h2></div>
            <div className="panel-body">
              <p style={{ marginBottom: '16px', fontSize: '14px', color: 'var(--text-muted)' }}>
                {isBulkModalOpen === 'master' ? (
                  <>
                    Upload the <strong>Master CSV</strong> to provision users (students, teachers, mentors) and auto-allot them into groups.
                  </>
                ) : isBulkModalOpen === 'mentors' ? (
                  <>
                    Upload the <strong>faculty_advisor_groups.xlsx</strong> (as CSV) containing <code style={{background:'var(--bg)', padding:'2px 4px', borderRadius:'4px'}}>student_mentor_id_ref</code> and <code style={{background:'var(--bg)', padding:'2px 4px', borderRadius:'4px'}}>group_name</code> headers to bulk assign student mentors to groups.
                  </>
                ) : (
                  <>
                    Upload the <strong>students.xlsx</strong> (as CSV) containing <code style={{background:'var(--bg)', padding:'2px 4px', borderRadius:'4px'}}>user_id_ref</code> and <code style={{background:'var(--bg)', padding:'2px 4px', borderRadius:'4px'}}>faculty_advisor_group_id_ref</code> headers to bulk assign students to groups.
                  </>
                )}
              </p>

              {actionFeedback && (
                <div style={{ padding: '10px', marginBottom: '16px', borderRadius: '6px', background: actionFeedback.type === 'error' ? 'var(--danger-bg)' : 'var(--success-bg)', color: actionFeedback.type === 'error' ? 'var(--danger-tx)' : 'var(--success-tx)', fontSize: '13px' }}>
                  {actionFeedback.message}
                </div>
              )}

              <input 
                type="file" 
                accept=".csv"
                style={{ width: '100%', marginBottom: '16px' }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    setBulkFile(e.target.files[0]);
                  }
                }}
              />
              
              <button className="dash-btn-outline" style={{ width: '100%', justifyContent: 'center', marginBottom: '20px' }} onClick={handleDownloadTemplate}>
                <FileSpreadsheet size={14} /> Download CSV Template
              </button>
              
              <div style={{ display: 'flex', gap: '10px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => { setIsBulkModalOpen(false); setActionFeedback(null); setBulkFile(null); }} disabled={isSubmitting}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleBulkSubmit} disabled={isSubmitting}>{isSubmitting ? 'Processing...' : 'Upload & Allot'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {isAddUserModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ width: '400px', margin: 0 }}>
            <div className="panel-head"><h2>Add New User</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              {actionFeedback && (
                <div style={{ padding: '10px', marginBottom: '16px', borderRadius: '6px', background: actionFeedback.type === 'error' ? 'var(--danger-bg)' : 'var(--success-bg)', color: actionFeedback.type === 'error' ? 'var(--danger-tx)' : 'var(--success-tx)', fontSize: '13px' }}>
                  {actionFeedback.message}
                </div>
              )}
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Name</label>
              <input type="text" placeholder="John Doe" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={addUserForm.name} onChange={e => setAddUserForm({...addUserForm, name: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Username (SIC)</label>
              <input type="text" placeholder="21bXXXX" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={addUserForm.username} onChange={e => setAddUserForm({...addUserForm, username: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Password</label>
              <input type="password" placeholder="••••••••" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={addUserForm.password} onChange={e => setAddUserForm({...addUserForm, password: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Role</label>
              <select className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={addUserForm.user_type} onChange={e => setAddUserForm({...addUserForm, user_type: e.target.value})}>
                <option value="student">Student</option>
                <option value="teacher">Teacher (Faculty)</option>
                <option value="staff">Staff</option>
              </select>
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Mobile Number</label>
              <input type="text" placeholder="9876543210" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={addUserForm.mobile_number} onChange={e => setAddUserForm({...addUserForm, mobile_number: e.target.value})} />
              
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => { setIsAddUserModalOpen(false); setActionFeedback(null); }}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleAddUser} disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Add User'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manage User Modal */}
      {isManageUserModalOpen && manageUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ width: '400px', margin: 0 }}>
            <div className="panel-head"><h2>Manage User</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', padding: '12px', background: 'var(--surface)', borderRadius: '8px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', fontWeight: 700 }}>
                  {manageUser.display_name?.substring(0, 2).toUpperCase() || 'U'}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>{manageUser.display_name}</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>@{manageUser.username}</div>
                </div>
              </div>

              {actionFeedback && (
                <div style={{ padding: '10px', marginBottom: '16px', borderRadius: '6px', background: actionFeedback.type === 'error' ? 'var(--danger-bg)' : 'var(--success-bg)', color: actionFeedback.type === 'error' ? 'var(--danger-tx)' : 'var(--success-tx)', fontSize: '13px' }}>
                  {actionFeedback.message}
                </div>
              )}
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Change Role</label>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
                <select className="dash-input" style={{ flex: 1 }} value={newRole} onChange={e => setNewRole(e.target.value)}>
                  <option value="student">Student</option>
                  <option value="teacher">Teacher (Faculty)</option>
                  <option value="staff">Staff</option>
                  <option value="developer">Developer</option>
                  <option value="admin">Admin</option>
                </select>
                <button className="dash-btn-primary" onClick={handleUpdateRole} disabled={isSubmitting}>Update</button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <span style={{ fontSize: '13px', color: 'var(--heading)', fontWeight: 600 }}>Reset Password</span>
                <button className="dash-btn-outline" onClick={handleResetPassword} disabled={isSubmitting}>
                  Reset Password
                </button>
              </div>

              {newPlaintextPassword && (
                <div style={{ padding: '12px', background: 'var(--surface)', border: '1px solid var(--hairline)', borderRadius: '6px', marginBottom: '20px' }}>
                  <div style={{ fontSize: '12px', color: 'var(--muted)', marginBottom: '4px' }}>New Generated Password:</div>
                  <div style={{ fontSize: '16px', fontWeight: 700, fontFamily: 'monospace' }}>{newPlaintextPassword}</div>
                  <div style={{ fontSize: '11px', color: 'var(--primary)', marginTop: '4px' }}>Please copy and securely share this with the user.</div>
                </div>
              )}

              <hr style={{ borderTop: '1px solid var(--hairline)', margin: '20px 0' }} />
              
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', color: 'var(--danger-tx)', fontWeight: 600 }}>Danger Zone</span>
                <button className="dash-btn-outline" style={{ borderColor: 'var(--danger-tx)', color: 'var(--danger-tx)' }} onClick={handleDeleteUser} disabled={isSubmitting}>
                  Delete Account
                </button>
              </div>
              
              <div style={{ marginTop: '20px' }}>
                <button className="dash-btn-outline" style={{ width: '100%', justifyContent: 'center' }} onClick={() => { setIsManageUserModalOpen(false); setActionFeedback(null); setNewPlaintextPassword(null); }}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Announcement Modal */}
      {isAnnModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ width: '450px', margin: 0 }}>
            <div className="panel-head"><h2>New Announcement</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              {actionFeedback && (
                <div style={{ padding: '10px', marginBottom: '16px', borderRadius: '6px', background: actionFeedback.type === 'error' ? 'var(--danger-bg)' : 'var(--success-bg)', color: actionFeedback.type === 'error' ? 'var(--danger-tx)' : 'var(--success-tx)', fontSize: '13px' }}>
                  {actionFeedback.message}
                </div>
              )}
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Title</label>
              <input type="text" placeholder="Announcement Title" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={annForm.title} onChange={e => setAnnForm({...annForm, title: e.target.value})} />
              
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Content</label>
              <textarea placeholder="Write your message here..." className="dash-input" style={{ width: '100%', height: '100px', marginBottom: '12px', resize: 'none' }} value={annForm.content} onChange={e => setAnnForm({...annForm, content: e.target.value})} />
              
              <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Category</label>
                  <select className="dash-input" style={{ width: '100%' }} value={annForm.category} onChange={e => setAnnForm({...annForm, category: e.target.value})}>
                    <option value="official">Official</option>
                    <option value="academics">Academics</option>
                    <option value="clubs">Clubs</option>
                    <option value="general">General</option>
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '4px' }}>Audience</label>
                  <select className="dash-input" style={{ width: '100%' }} value={annForm.audience} onChange={e => setAnnForm({...annForm, audience: e.target.value})}>
                    <option value="all">All Users</option>
                    <option value="students">Students Only</option>
                    <option value="faculty">Faculty Only</option>
                  </select>
                </div>
              </div>
              
              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => { setIsAnnModalOpen(false); setActionFeedback(null); }}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleCreateAnnouncement} disabled={isSubmitting}>{isSubmitting ? 'Posting...' : 'Post Announcement'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AdminDashboard;
