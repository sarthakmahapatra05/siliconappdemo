import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import Papa from 'papaparse';
import { Shield, Search, MessageSquare, BarChart3, FileSpreadsheet, CheckCircle } from 'lucide-react';

const MetricsPanel = () => {
  const token = localStorage.getItem('token');
  const [metrics, setMetrics] = useState({ totalUsers: 0, activeSessions: 0, cacheHits: '0.0%' });

  useEffect(() => {
    const fetchMetrics = async () => {
      try {
        const response = await fetch('http://localhost:3000/api/admin/metrics', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
          const data = await response.json();
          setMetrics(data);
        }
      } catch (err) {
        console.error('Failed to fetch metrics', err);
      }
    };
    if (token) fetchMetrics();
  }, [token]);

  return (
    <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
      <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <BarChart3 size={20} color="var(--brand-secondary)" /> System Metrics
      </h3>
      <ul style={{ listStyle: 'none', padding: 0, color: 'var(--text-secondary)', fontSize: '1.1rem' }}>
        <li style={{ padding: '1rem 0', borderBottom: '1px solid var(--border-color)' }}>Total Users: <strong>{metrics.totalUsers}</strong></li>
        <li style={{ padding: '1rem 0', borderBottom: '1px solid var(--border-color)' }}>Active Sessions: <strong>{metrics.activeSessions}</strong></li>
        <li style={{ padding: '1rem 0' }}>Cache Hits: <strong>{metrics.cacheHits}</strong></li>
      </ul>
    </div>
  );
};

const AttendXPanel = () => {
  return (
    <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
      <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <CheckCircle size={20} color="var(--brand-secondary)" /> AttendX Overrides
      </h3>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Manually override attendance for disputed scans.</p>
      <input type="text" placeholder="Student User ID" style={{ width: '100%', padding: '1rem', marginBottom: '1rem', background: '#f8fafc', border: '1px solid var(--border-color)', borderRadius: '12px', fontSize: '1rem' }} />
      <input type="text" placeholder="Session ID" style={{ width: '100%', padding: '1rem', marginBottom: '1.5rem', background: '#f8fafc', border: '1px solid var(--border-color)', borderRadius: '12px', fontSize: '1rem' }} />
      <button className="btn-primary" style={{ width: '100%', padding: '1rem' }}>Grant Override</button>
    </div>
  );
};

const QnAPanel = () => {
  return (
    <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
      <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <MessageSquare size={20} color="var(--brand-secondary)" /> Q&A Moderation
      </h3>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Review live questions from the audience.</p>
      <div style={{ background: '#f8fafc', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <p style={{ fontStyle: 'italic', marginBottom: '1rem', fontSize: '1.1rem', color: 'var(--text-primary)' }}>"Will there be a recording of this session?"</p>
        <div style={{ display: 'flex', gap: '1rem' }}>
          <button className="btn-primary" style={{ flex: 1, background: '#10b981' }}>Approve</button>
          <button className="btn-primary" style={{ flex: 1, background: '#ef4444' }}>Dismiss</button>
        </div>
      </div>
    </div>
  );
};

const StudentAllotmentPanel = () => {
  const [preview, setPreview] = useState<any[]>([]);
  const [status, setStatus] = useState<string>('');
  
  // Group Creation State
  const [newGroupName, setNewGroupName] = useState('');
  const [academicYear, setAcademicYear] = useState(new Date().getFullYear().toString());
  const [headUsername, setHeadUsername] = useState('');
  const [faUsername, setFaUsername] = useState('');
  const [maxStudents, setMaxStudents] = useState('15');
  const [groupStatus, setGroupStatus] = useState({ type: '', message: '' });

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupStatus({ type: 'info', message: 'Creating group...' });
    try {
      const response = await fetch('http://localhost:3000/api/admin/groups', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          group_name: newGroupName,
          academic_year: academicYear,
          advisor_head_username: headUsername,
          faculty_advisor_username: faUsername,
          max_students: maxStudents
        })
      });
      const result = await response.json();
      if (response.ok) {
        setGroupStatus({ type: 'success', message: result.message });
        setNewGroupName('');
        setHeadUsername('');
        setFaUsername('');
      } else {
        setGroupStatus({ type: 'error', message: result.error || 'Failed to create group.' });
      }
    } catch (e) {
      setGroupStatus({ type: 'error', message: 'Network Error.' });
    }
  };

  // Manual Allotment State
  const [manualRoll, setManualRoll] = useState('');
  const [manualGroup, setManualGroup] = useState('');
  const [manualStatus, setManualStatus] = useState({ type: '', message: '' });

  const handleManualAllot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualRoll || !manualGroup) return;
    setManualStatus({ type: 'info', message: 'Allotting...' });
    try {
      const response = await fetch('http://localhost:3000/api/admin/bulk-allot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify([{ sic_number: manualRoll.trim(), group_name: manualGroup.trim() }])
      });
      const result = await response.json();
      if (response.ok) {
        if (result.errors?.length > 0) {
          setManualStatus({ type: 'error', message: result.errors[0] });
        } else {
          setManualStatus({ type: 'success', message: `Success: Student ${manualRoll} allotted to ${manualGroup}` });
          setManualRoll('');
          setManualGroup('');
        }
      } else {
        setManualStatus({ type: 'error', message: result.error || 'Failed to allot.' });
      }
    } catch (e) {
      setManualStatus({ type: 'error', message: 'Network Error.' });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      
      Papa.parse(selectedFile, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const mapped = results.data.map((row: any) => ({
            sic_number: row.sic_number?.trim() || row.roll_number?.trim(),
            group_name: row.group_name?.trim()
          })).filter(r => r.sic_number && r.group_name);
          
          setPreview(mapped);
          setStatus(`Parsed ${mapped.length} valid rows.`);
        },
        error: (error: any) => setStatus(`Parse Error: ${error.message}`)
      });
    }
  };

  const startAllotment = async () => {
    if (preview.length === 0) return;
    setStatus('Uploading...');
    try {
      const response = await fetch('http://localhost:3000/api/admin/bulk-allot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(preview)
      });
      const result = await response.json();
      if (response.ok) {
        setStatus(`Success: ${result.message}`);
        if (result.errors?.length > 0) {
          setStatus(prev => prev + `\nWarnings: ${result.errors.length} failed. See console.`);
          console.warn('Allotment Warnings:', result.errors);
        }
      } else {
        setStatus(`Error: ${result.error}`);
      }
    } catch (e) {
      setStatus('Network Error.');
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
      <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <FileSpreadsheet size={20} color="var(--brand-secondary)" /> Student Allotment
      </h3>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', fontSize: '1.1rem' }}>
        Create Faculty Advisor groups and assign students individually or in bulk.
      </p>

      {/* Create FA Group */}
      <div style={{ marginBottom: '3rem', padding: '1.5rem', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <h4 style={{ marginBottom: '1rem', fontSize: '1.1rem' }}>1. Create Faculty Advisor Group</h4>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem', fontSize: '0.95rem' }}>Create a new group by assigning teachers via their SIC numbers.</p>
        <form onSubmit={handleCreateGroup} className="responsive-form-grid">
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Group Name (e.g. FA-01)</label>
            <input type="text" value={newGroupName} onChange={e => setNewGroupName(e.target.value)} required style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Advisor Head (SIC)</label>
            <input type="text" value={headUsername} onChange={e => setHeadUsername(e.target.value)} required style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Faculty Advisor (SIC)</label>
            <input type="text" value={faUsername} onChange={e => setFaUsername(e.target.value)} required style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Academic Year</label>
            <input type="number" value={academicYear} onChange={e => setAcademicYear(e.target.value)} required style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <button type="submit" className="btn-primary" style={{ padding: '0.75rem 1.5rem', height: '45px' }}>Create Group</button>
        </form>
        {groupStatus.message && (
          <div style={{ marginTop: '1rem', padding: '1rem', borderRadius: '8px', background: groupStatus.type === 'success' ? '#dcfce7' : groupStatus.type === 'error' ? '#fee2e2' : '#e0e7ff', color: groupStatus.type === 'success' ? '#166534' : groupStatus.type === 'error' ? '#991b1b' : '#3730a3' }}>
            {groupStatus.message}
          </div>
        )}
      </div>

      {/* Manual Allotment */}
      <div style={{ marginBottom: '3rem', padding: '1.5rem', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <h4 style={{ marginBottom: '1rem', fontSize: '1.1rem' }}>2. Manual Student Allotment</h4>
        <form onSubmit={handleManualAllot} style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input 
            type="text" 
            placeholder="SIC Number" 
            value={manualRoll} 
            onChange={e => setManualRoll(e.target.value)} 
            style={{ flex: 1, minWidth: '150px', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}
            required
          />
          <input 
            type="text" 
            placeholder="Group Name (e.g., FA-01)" 
            value={manualGroup} 
            onChange={e => setManualGroup(e.target.value)} 
            style={{ flex: 1, minWidth: '150px', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}
            required
          />
          <button type="submit" className="btn-primary" style={{ padding: '0.75rem 1.5rem' }}>Allot Student</button>
        </form>
        {manualStatus.message && (
          <div style={{ marginTop: '1rem', padding: '1rem', borderRadius: '8px', background: manualStatus.type === 'success' ? '#dcfce7' : manualStatus.type === 'error' ? '#fee2e2' : '#e0e7ff', color: manualStatus.type === 'success' ? '#166534' : manualStatus.type === 'error' ? '#991b1b' : '#3730a3' }}>
            {manualStatus.message}
          </div>
        )}
      </div>
      
      {/* Bulk Allotment */}
      <h4 style={{ marginBottom: '1rem', fontSize: '1.1rem' }}>3. Bulk CSV Student Allotment</h4>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem', fontSize: '0.95rem' }}>
        Upload a CSV with <code>sic_number</code> and <code>group_name</code> headers.
      </p>
      <div style={{ padding: '2rem', border: '2px dashed var(--border-color)', borderRadius: '16px', textAlign: 'center', marginBottom: '2rem', background: '#f8fafc' }}>
        <input type="file" accept=".csv" onChange={handleFileUpload} style={{ color: 'var(--text-primary)', fontSize: '1.1rem' }} />
      </div>
      
      {status && (
        <div style={{ background: '#e0e7ff', padding: '1.25rem', borderRadius: '12px', marginBottom: '2rem', whiteSpace: 'pre-wrap', color: 'var(--brand-primary)', fontWeight: 500, fontSize: '1.05rem' }}>
          {status}
        </div>
      )}

      {preview.length > 0 && (
        <>
          <div style={{ maxHeight: '200px', overflowY: 'auto', marginBottom: '1rem', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
            <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'rgba(255,255,255,0.05)' }}>
                <tr>
                  <th style={{ padding: '0.5rem' }}>SIC Number</th>
                  <th style={{ padding: '0.5rem' }}>Group Name</th>
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 10).map((r, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '0.5rem' }}>{r.sic_number}</td>
                    <td style={{ padding: '0.5rem' }}>{r.group_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.length > 10 && <p style={{ padding: '0.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>...and {preview.length - 10} more rows.</p>}
          </div>
          <button className="btn-primary" onClick={startAllotment}>Start Bulk Allotment</button>
        </>
      )}
    </div>
  );
};

const RoleManagementPanel = () => {
  const token = localStorage.getItem('token');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState({ type: '', message: '' });

  // User Creation State
  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newUserType, setNewUserType] = useState('student');
  const [createStatus, setCreateStatus] = useState({ type: '', message: '' });
  const [deleteStatus, setDeleteStatus] = useState({ type: '', message: '' });

  const searchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!search.trim()) return;
    setLoading(true);
    setStatus({ type: '', message: '' });
    try {
      const res = await fetch(`http://localhost:3000/api/admin/users/search?q=${encodeURIComponent(search)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
        if (data.users?.length === 0) setStatus({ type: 'info', message: 'No users found.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Failed to search users.' });
    }
    setLoading(false);
  };

  const assignRole = async (userId: string, newRole: string) => {
    setStatus({ type: '', message: '' });
    try {
      const res = await fetch('http://localhost:3000/api/admin/roles/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ target_user_id: userId, new_role: newRole })
      });
      const data = await res.json();
      if (res.ok) {
        setStatus({ type: 'success', message: 'Role assigned successfully.' });
        setUsers(users.map(u => u.id === userId ? { ...u, user_type: newRole } : u));
      } else {
        setStatus({ type: 'error', message: data.error || 'Failed to assign role.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Network error while assigning role.' });
    }
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateStatus({ type: 'info', message: 'Creating user...' });
    try {
      const res = await fetch('http://localhost:3000/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ username: newUsername, name: newName, password: newPassword, mobile_number: newMobile, user_type: newUserType })
      });
      const data = await res.json();
      if (res.ok) {
        setCreateStatus({ type: 'success', message: 'User created successfully.' });
        setNewUsername(''); setNewName(''); setNewPassword(''); setNewMobile(''); setNewUserType('student');
      } else {
        setCreateStatus({ type: 'error', message: data.error || 'Failed to create user.' });
      }
    } catch (err) {
      setCreateStatus({ type: 'error', message: 'Network error.' });
    }
  };

  const deleteUser = async (userId: string) => {
    if (!window.confirm('Are you sure you want to permanently delete this user and all their data?')) return;
    setDeleteStatus({ type: 'info', message: 'Deleting user...' });
    try {
      const res = await fetch(`http://localhost:3000/api/admin/users/${userId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setDeleteStatus({ type: 'success', message: 'User deleted.' });
        setUsers(users.filter(u => u.id !== userId));
      } else {
        const data = await res.json();
        setDeleteStatus({ type: 'error', message: data.error || 'Failed to delete.' });
      }
    } catch (err) {
      setDeleteStatus({ type: 'error', message: 'Network error.' });
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
      <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Shield size={20} color="var(--brand-secondary)" /> Role Management
      </h3>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Search users and assign specific privileges across the ecosystem.</p>
      
      {/* Create User Form */}
      <div style={{ marginBottom: '3rem', padding: '1.5rem', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <h4 style={{ marginBottom: '1rem', fontSize: '1.1rem' }}>Create New User</h4>
        <form onSubmit={createUser} className="responsive-form-grid">
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Name</label>
            <input type="text" value={newName} onChange={e => setNewName(e.target.value)} required style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Username (SIC/ID)</label>
            <input type="text" value={newUsername} onChange={e => setNewUsername(e.target.value)} required style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Password</label>
            <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Mobile</label>
            <input type="text" value={newMobile} onChange={e => setNewMobile(e.target.value)} style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>User Type</label>
            <select value={newUserType} onChange={e => setNewUserType(e.target.value)} style={{ width: '100%', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
              <option value="developer">Developer</option>
            </select>
          </div>
          <button type="submit" className="btn-primary" style={{ padding: '0.75rem 1.5rem', height: '45px' }}>Create User</button>
        </form>
        {createStatus.message && (
          <div style={{ marginTop: '1rem', padding: '1rem', borderRadius: '8px', background: createStatus.type === 'success' ? '#dcfce7' : createStatus.type === 'error' ? '#fee2e2' : '#e0e7ff', color: createStatus.type === 'success' ? '#166534' : createStatus.type === 'error' ? '#991b1b' : '#3730a3' }}>
            {createStatus.message}
          </div>
        )}
      </div>

      <form onSubmit={searchUsers} style={{ display: 'flex', gap: '1rem', marginBottom: '2rem' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={20} style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
          <input 
            type="text" 
            placeholder="Search by username or name..." 
            value={search} 
            onChange={e => setSearch(e.target.value)}
            style={{ width: '100%', padding: '14px 16px 14px 48px', background: '#f8fafc', border: '1px solid var(--border-color)', borderRadius: '12px' }} 
          />
        </div>
        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {status.message && (
        <div style={{ padding: '1rem', borderRadius: '12px', marginBottom: '2rem', background: status.type === 'success' ? '#dcfce7' : status.type === 'error' ? '#fee2e2' : '#e0e7ff', color: status.type === 'success' ? '#166534' : status.type === 'error' ? '#991b1b' : '#3730a3' }}>
          {status.message}
        </div>
      )}
      
      {deleteStatus.message && (
        <div style={{ padding: '1rem', borderRadius: '12px', marginBottom: '2rem', background: deleteStatus.type === 'success' ? '#dcfce7' : deleteStatus.type === 'error' ? '#fee2e2' : '#e0e7ff', color: deleteStatus.type === 'success' ? '#166534' : deleteStatus.type === 'error' ? '#991b1b' : '#3730a3' }}>
          {deleteStatus.message}
        </div>
      )}

      {users.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {users.map(user => (
            <div key={user.id} className="role-user-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.5rem', border: '1px solid var(--border-color)', borderRadius: '12px', background: '#f8fafc' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '1.1rem' }}>{user.display_name}</h4>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>@{user.username} • Current: {user.sub_role || user.user_type}</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                {['admin', 'developer'].includes(user.sub_role) ? (
                  <span style={{ padding: '0.5rem 1rem', background: '#e2e8f0', color: 'var(--text-secondary)', borderRadius: '8px', fontWeight: 600, fontSize: '0.9rem' }}>
                    Protected Account
                  </span>
                ) : (
                  <>
                    <select 
                      onChange={(e) => assignRole(user.id, e.target.value)} 
                      defaultValue=""
                      style={{ width: '200px', padding: '0.75rem', borderRadius: '8px' }}
                    >
                      <option value="" disabled>Change Role...</option>
                      <option value="student">Student</option>
                      <option value="teacher">Teacher</option>
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                      <option value="developer">Developer</option>
                      <option value="it_support">IT Support</option>
                    </select>
                    <button 
                      onClick={() => deleteUser(user.id)} 
                      style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5', padding: '0.75rem 1rem', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function AdminDashboard() {
  const location = useLocation();
  const path = location.pathname;

  const token = localStorage.getItem('token');
  let userRole = 'admin';
  if (token) {
    try {
      const decoded = JSON.parse(atob(token.split('.')[1]));
      userRole = decoded.role || 'admin';
    } catch (e) {}
  }

  const title = userRole === 'developer' ? 'Developer Console' : 'Admin Console';

  return (
    <div className="dashboard-container">
      <h1 style={{ marginBottom: '0.5rem' }}>{title}</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', fontSize: '1.1rem' }}>Manage the entire Silicon Induction ecosystem.</p>
      
      {/* Tabs */}
      <div className="admin-tabs">
        <Link to="/admin" className={`admin-tab ${path === '/admin' || path === '/admin/' ? 'active' : ''}`}>
          <BarChart3 size={18} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }}/> Overview
        </Link>
        <Link to="/admin/roles" className={`admin-tab ${path.includes('/roles') ? 'active' : ''}`}>
          <Shield size={18} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }}/> Role Management
        </Link>
        <Link to="/admin/allotment" className={`admin-tab ${path.includes('/allotment') ? 'active' : ''}`}>
          <FileSpreadsheet size={18} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }}/> Bulk Allotment
        </Link>
        <Link to="/admin/attendx" className={`admin-tab ${path.includes('/attendx') ? 'active' : ''}`}>
          <CheckCircle size={18} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }}/> AttendX Overrides
        </Link>
        <Link to="/admin/qna" className={`admin-tab ${path.includes('/qna') ? 'active' : ''}`}>
          <MessageSquare size={18} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }}/> Q&A Moderation
        </Link>
      </div>

      <div style={{ marginTop: '2.5rem' }}>
        <Routes>
          <Route index element={<div className="responsive-grid"><MetricsPanel /></div>} />
          <Route path="attendx" element={<div style={{ maxWidth: '800px' }}><AttendXPanel /></div>} />
          <Route path="qna" element={<div style={{ maxWidth: '800px' }}><QnAPanel /></div>} />
          <Route path="roles" element={<div style={{ maxWidth: '1000px' }}><RoleManagementPanel /></div>} />
          <Route path="allotment" element={<div style={{ maxWidth: '1000px' }}><StudentAllotmentPanel /></div>} />
        </Routes>
      </div>
    </div>
  );
}
