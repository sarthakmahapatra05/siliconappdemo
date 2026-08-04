import React, { useState, useEffect } from 'react';
import { Clock, Plus, Search, CheckCircle, Clock3, Calendar, PlayCircle } from 'lucide-react';
import { useAuth } from '../../../core/components/AuthContext';
import { API_BASE } from '../../../core/api';

const SessionsCMS = () => {
  const { user } = useAuth();
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));
  const [sessions, setSessions] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  const [editingSession, setEditingSession] = useState<any>(null);
  const [formData, setFormData] = useState({ room: '', type: 'Tech Induction', expected_headcount: 0 });



  const openAddModal = () => {
    setEditingSession(null);
    setFormData({ room: '', type: 'Tech Induction', expected_headcount: 0 });
    setIsModalOpen(true);
  };

  const fetchSessions = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/faculty/sessions`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        // map backend session schema to our table schema
        const mapped = (data.sessions || []).map((s: any) => ({
          id: s.id,
          room: s.label || 'TBA',
          type: 'Class',
          status: s.is_finalised ? 'completed' : (s.ended_at ? 'completed' : 'upcoming'),
          expected_headcount: s.warn_threshold || 0
        }));
        if (mapped.length > 0) {
          setSessions(mapped);
          return;
        }
      }
    } catch (err) {
      
    }
    
    setSessions([]);
  };

  useEffect(() => {
    fetchSessions();
  }, [token]);

  const handleEdit = (s: any) => {
    setEditingSession(s);
    setFormData({ room: s.room, type: s.type, expected_headcount: s.expected_headcount });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: any) => {
    try {
      await fetch(`${API_BASE}/api/faculty/sessions/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setSessions(sessions.filter(s => s.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const handleSave = async () => {
    try {
      const payload = {
        room: formData.room,
        label: formData.room,
        expected_headcount: formData.expected_headcount,
        type: formData.type
      };

      if (editingSession) {
        if (!String(editingSession.id).startsWith('sess-')) {
          const res = await fetch(`${API_BASE}/api/faculty/sessions/${editingSession.id}`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (res.ok) fetchSessions();
        } else {
           setSessions(sessions.map(s => s.id === editingSession.id ? { ...editingSession, ...formData } : s));
        }
      } else {
        const res = await fetch(`${API_BASE}/api/faculty/sessions`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) fetchSessions();
        else setSessions([...sessions, { id: `sess-${Date.now()}`, status: 'upcoming', ...formData }]);
      }
    } catch (e) {
      console.error(e);
    }
    setIsModalOpen(false);
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Sessions Management</h1>
          <div className="sub">Monitor and create faculty sessions</div>
        </div>
        <div className="top-actions">
           <div className="search-field" style={{ margin: 0 }}>
             <Search size={16} />
             <input 
               type="text" 
               placeholder="Search rooms..." 
               className="dash-input" 
               style={{ border: 'none', padding: 0 }} 
               value={searchQuery}
               onChange={(e) => setSearchQuery(e.target.value)}
             />
           </div>
          <button className="dash-btn-primary" onClick={openAddModal}>
            <Plus size={15}/> Create Session
          </button>
        </div>
      </div>

      <div className="dash-content">
        <div className="panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>Room / Location</th>
                <th>Type</th>
                <th>Capacity</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map(s => (
                <tr key={s.id}>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--heading)' }}>{s.room}</div>
                  </td>
                  <td>
                    <span className="status-chip" style={{ background: 'var(--surface-elevated)', color: 'var(--muted)' }}>{s.type}</span>
                  </td>
                  <td>
                    {s.expected_headcount} students
                  </td>
                  <td>
                    {s.status === 'completed' && <span className="status-chip sent" style={{ background: 'var(--success-bg)', color: 'var(--success-tx)' }}><CheckCircle size={12}/> Completed</span>}
                    {s.status === 'ongoing' && <span className="status-chip" style={{ background: 'var(--warning-bg)', color: 'var(--warning-tx)' }}><PlayCircle size={12}/> Ongoing</span>}
                    {s.status === 'upcoming' && <span className="status-chip" style={{ background: 'var(--info-bg)', color: 'var(--info-tx)' }}><Clock3 size={12}/> Upcoming</span>}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={() => handleEdit(s)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--hairline)', background: 'var(--surface-elevated)', color: 'var(--heading)', cursor: 'pointer' }}><Plus size={14} style={{ display: 'none' }}/><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-edit-2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path><path d="m15 5 4 4"></path></svg></button>
                      <button onClick={() => handleDelete(s.id)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--danger-bg)', background: 'var(--danger-bg)', color: 'var(--danger-tx)', cursor: 'pointer' }}><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-trash-2"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" x2="10" y1="11" y2="17"></line><line x1="14" x2="14" y1="11" y2="17"></line></svg></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ width: '400px', margin: 0 }}>
            <div className="panel-head"><h2>{editingSession ? 'Edit Session' : 'Create New Session'}</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              <input type="text" placeholder="Room Number" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.room} onChange={e => setFormData({...formData, room: e.target.value})} />
              <select className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.type} onChange={e => setFormData({...formData, type: e.target.value})}>
                <option>Tech Induction</option>
                <option>Mentorship</option>
                <option>Welcome Address</option>
              </select>
              <input type="number" placeholder="Expected Headcount" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.expected_headcount || ''} onChange={e => setFormData({...formData, expected_headcount: parseInt(e.target.value) || 0})} />
              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleSave}>{editingSession ? 'Save Changes' : 'Create Session'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default SessionsCMS;
