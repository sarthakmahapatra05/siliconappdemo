import React, { useState } from 'react';
import { Calendar, Plus, Search, Edit2, Trash2, MapPin, Clock } from 'lucide-react';
import { API_BASE } from '../../../core/api';



const ScheduleCMS = () => {
  const [events, setEvents] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  const [editingEvent, setEditingEvent] = useState<any>(null);
  const [formData, setFormData] = useState({ title: '', time: '', location: '', type: 'Welcome', day: 'Day 1' });
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));

  React.useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/events`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        // map backend event schema to our table schema (title, description as location, type as series_label, day as mode for simplicity)
        const mapped = (data.events || []).map((e: any) => ({
          id: e.id,
          title: e.title,
          time: new Date(e.starts_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) + ' - ' + new Date(e.ends_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
          location: e.description || 'TBA',
          type: e.series_label || 'Welcome',
          day: e.mode === 'offline' ? 'Day 1' : 'Day 2'
        }));
        if (mapped.length > 0) {
          setEvents(mapped);
          return;
        }
      }
    } catch (e) {
      console.error(e);
    }
    setEvents([]);
  };

  const handleEdit = (ev: any) => {
    setEditingEvent(ev);
    setFormData({ title: ev.title, time: ev.time, location: ev.location, type: ev.type, day: ev.day });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: any) => {
    try {
      await fetch(`${API_BASE}/api/admin/events/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setEvents(events.filter(e => e.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const handleSave = async () => {
    try {
      const payload = {
        title: formData.title,
        description: formData.location, // mapping location to description
        series_label: formData.type, // mapping type to series_label
        mode: formData.day === 'Day 1' ? 'offline' : 'online',
        starts_at: new Date().toISOString(),
        ends_at: new Date(Date.now() + 3600000).toISOString()
      };

      if (editingEvent) {
        if (typeof editingEvent.id !== 'number') {
          // It's a real backend event with UUID
          const res = await fetch(`${API_BASE}/api/admin/events/${editingEvent.id}`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (res.ok) fetchEvents();
        } else {
           setEvents(events.map(e => e.id === editingEvent.id ? { ...editingEvent, ...formData } : e));
        }
      } else {
        const res = await fetch(`${API_BASE}/api/admin/events`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) fetchEvents();
        
      }
    } catch (e) {
      console.error(e);
    }
    setIsModalOpen(false);
  };

  const openAddModal = () => {
    setEditingEvent(null);
    setFormData({ title: '', time: '', location: '', type: 'Welcome', day: 'Day 1' });
    setIsModalOpen(true);
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Schedule Management</h1>
          <div className="sub">Manage and update the induction event schedule</div>
        </div>
        <div className="top-actions">
           <div className="search-field" style={{ margin: 0 }}>
             <Search size={16} />
             <input 
               type="text" 
               placeholder="Search events..." 
               className="dash-input" 
               style={{ border: 'none', padding: 0 }} 
               value={searchQuery}
               onChange={(e) => setSearchQuery(e.target.value)}
             />
           </div>
          <button className="dash-btn-primary" onClick={openAddModal}>
            <Plus size={15}/> Add Event
          </button>
        </div>
      </div>

      <div className="dash-content">
        <div className="panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>Event Title</th>
                <th>Time</th>
                <th>Location</th>
                <th>Type & Day</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {events.map(ev => (
                <tr key={ev.id}>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--heading)' }}>{ev.title}</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--muted)', fontSize: '13px' }}>
                      <Clock size={13} /> {ev.time}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--muted)', fontSize: '13px' }}>
                      <MapPin size={13} /> {ev.location}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <span className="status-chip" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>{ev.type}</span>
                      <span className="status-chip" style={{ background: 'var(--surface-elevated)', color: 'var(--muted)' }}>{ev.day}</span>
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={() => handleEdit(ev)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--hairline)', background: 'var(--surface-elevated)', color: 'var(--heading)', cursor: 'pointer' }}><Edit2 size={14}/></button>
                      <button onClick={() => handleDelete(ev.id)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--danger-bg)', background: 'var(--danger-bg)', color: 'var(--danger-tx)', cursor: 'pointer' }}><Trash2 size={14}/></button>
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
            <div className="panel-head"><h2>{editingEvent ? 'Edit Event' : 'Add New Event'}</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              <input type="text" placeholder="Event Title" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.title} onChange={e => setFormData({...formData, title: e.target.value})} />
              <input type="text" placeholder="Time (e.g. 09:00 AM)" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.time} onChange={e => setFormData({...formData, time: e.target.value})} />
              <input type="text" placeholder="Location" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.location} onChange={e => setFormData({...formData, location: e.target.value})} />
              
              <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
                <select className="dash-input" style={{ flex: 1 }} value={formData.type} onChange={e => setFormData({...formData, type: e.target.value})}>
                  <option>Welcome</option>
                  <option>Academic</option>
                  <option>Fun</option>
                </select>
                <select className="dash-input" style={{ flex: 1 }} value={formData.day} onChange={e => setFormData({...formData, day: e.target.value})}>
                  <option>Day 1</option>
                  <option>Day 2</option>
                  <option>Day 3</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleSave}>{editingEvent ? 'Save Changes' : 'Save Event'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ScheduleCMS;
