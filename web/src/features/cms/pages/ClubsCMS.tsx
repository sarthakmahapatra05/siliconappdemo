import React, { useState, useEffect } from 'react';
import { Search, Plus, Edit2, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../../core/components/AuthContext';
import { API_BASE } from '../../../core/api';

const ClubsCMS = () => {
  const { user } = useAuth();
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));
  const [clubs, setClubs] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [editingClub, setEditingClub] = useState<any>(null);
  const [formData, setFormData] = useState({ name: '', category: 'Technical', members: 0, accepting: true });



  const openAddModal = () => {
    setEditingClub(null);
    setFormData({ name: '', category: 'Technical', members: 0, accepting: true });
    setIsModalOpen(true);
  };

  const fetchClubs = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/clubs`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const mapped = data.map((c: any) => ({
          id: c.id,
          name: c.name,
          category: c.category ? c.category.charAt(0).toUpperCase() + c.category.slice(1) : 'Technical',
          members: c.members || 0,
          accepting: c.is_active
        }));
        setClubs(mapped);
      }
    } catch (err) {
      console.error('Error fetching clubs', err);
    }
  };

  useEffect(() => {
    fetchClubs();
  }, [token]);

  const handleEdit = (c: any) => {
    setEditingClub(c);
    setFormData({ name: c.name, category: c.category, members: c.members, accepting: c.accepting });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: any) => {
    try {
      await fetch(`${API_BASE}/api/clubs/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setClubs(clubs.filter(c => c.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const handleSave = async () => {
    try {
      const payload = {
        name: formData.name,
        category: formData.category,
        accepting: formData.accepting
      };

      if (editingClub) {
        if (!String(editingClub.id).startsWith('club-')) {
          const res = await fetch(`${API_BASE}/api/clubs/${editingClub.id}`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (res.ok) fetchClubs();
        } else {
          setClubs(clubs.map(c => c.id === editingClub.id ? { ...editingClub, ...formData } : c));
        }
      } else {
        const res = await fetch(`${API_BASE}/api/clubs`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) fetchClubs();
        else setClubs([...clubs, { id: `club-${Date.now()}`, ...formData }]);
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
          <h1>Clubs & Cells</h1>
          <div className="sub">Manage student organizations and registrations</div>
        </div>
        <div className="top-actions">
           <div className="search-field" style={{ margin: 0 }}>
             <Search size={16} />
             <input 
               type="text" 
               placeholder="Search clubs..." 
               className="dash-input" 
               style={{ border: 'none', padding: 0 }} 
               value={searchQuery}
               onChange={(e) => setSearchQuery(e.target.value)}
             />
           </div>
          <button className="dash-btn-primary" onClick={openAddModal}>
            <Plus size={15}/> Add Club
          </button>
        </div>
      </div>

      <div className="dash-content">
        <div className="panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>Club Name</th>
                <th>Category</th>
                <th>Members</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {clubs.map(c => (
                <tr key={c.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--primary-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)', fontWeight: 700 }}>
                        {c.name.substring(0, 2).toUpperCase()}
                      </div>
                      <div style={{ fontWeight: 600, color: 'var(--heading)' }}>{c.name}</div>
                    </div>
                  </td>
                  <td>
                    <span className="status-chip" style={{ background: 'var(--surface-elevated)', color: 'var(--muted)' }}>{c.category}</span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--muted)' }}>
                      <Users size={14}/> {c.members}
                    </div>
                  </td>
                  <td>
                    {c.accepting ? (
                       <span className="status-chip" style={{ background: 'var(--success-bg)', color: 'var(--success-tx)' }}>Accepting Members</span>
                    ) : (
                       <span className="status-chip" style={{ background: 'var(--danger-bg)', color: 'var(--danger-tx)' }}>Registrations Closed</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={() => handleEdit(c)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--hairline)', background: 'var(--surface-elevated)', color: 'var(--heading)', cursor: 'pointer' }}><Edit2 size={14}/></button>
                      <button onClick={() => handleDelete(c.id)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--danger-bg)', background: 'var(--danger-bg)', color: 'var(--danger-tx)', cursor: 'pointer' }}><Trash2 size={14}/></button>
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
            <div className="panel-head"><h2>{editingClub ? 'Edit Club' : 'Add New Club'}</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              <input type="text" placeholder="Club Name" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
              <select className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})}>
                <option>Technical</option>
                <option>Cultural</option>
                <option>Sports</option>
              </select>
              
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', paddingBottom: '20px', borderBottom: '1px solid var(--hairline)', marginTop: '10px' }}>
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--heading)' }}>Accepting Members</div>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={formData.accepting} onChange={e => setFormData({...formData, accepting: e.target.checked})} />
                  <span className="slider round"></span>
                </label>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleSave}>{editingClub ? 'Save Changes' : 'Save Club'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ClubsCMS;
