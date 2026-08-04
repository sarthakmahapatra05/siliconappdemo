import React, { useState } from 'react';
import { Search, Upload, FileText, Download, Trash2, Edit2 } from 'lucide-react';
import { API_BASE } from '../../../core/api';



const DocumentsCMS = () => {
  const [docs, setDocs] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<any>(null);
  const [formData, setFormData] = useState({ name: '', category: 'Guidelines' });
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));

  const fetchDocs = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/cms/documents`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.documents && data.documents.length > 0) {
          const mapped = data.documents.map((d: any) => ({
            id: d.id,
            name: d.title || 'Untitled.pdf',
            category: d.description || 'Guidelines',
            size: '0.1 MB',
            date: new Date(d.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          }));
          setDocs(mapped);
          return;
        }
      }
    } catch (e) {
      
    }
    setDocs([]);
  };

  React.useEffect(() => {
    fetchDocs();
  }, [token]);

  const handleEdit = (d: any) => {
    setEditingDoc(d);
    setFormData({ name: d.name, category: d.category });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: any) => {
    try {
      if (typeof id === 'string' && id !== '') {
        await fetch(`${API_BASE}/api/cms/documents/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
      setDocs(docs.filter(d => d.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const handleSave = async () => {
    try {
      const payload = {
        title: formData.name || 'New_Upload.pdf',
        description: formData.category
      };

      if (editingDoc) {
        if (typeof editingDoc.id === 'string' && editingDoc.id !== '') {
          const res = await fetch(`${API_BASE}/api/cms/documents/${editingDoc.id}`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (res.ok) fetchDocs();
        } else {
          setDocs(docs.map(d => d.id === editingDoc.id ? { ...editingDoc, ...formData } : d));
        }
      } else {
        const res = await fetch(`${API_BASE}/api/cms/documents`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) fetchDocs();
        else {
          const finalName = formData.name.trim() === '' ? 'New_Upload.pdf' : formData.name;
          setDocs([...docs, { id: Date.now(), name: finalName, category: formData.category, size: '0.1 MB', date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }]);
        }
      }
    } catch (e) {
      console.error(e);
    }
    setIsModalOpen(false);
  };

  const openAddModal = () => {
    setEditingDoc(null);
    setFormData({ name: '', category: 'Guidelines' });
    setIsModalOpen(true);
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Documents Manager</h1>
          <div className="sub">Upload and manage resources available in the mobile app</div>
        </div>
        <div className="top-actions">
           <div className="search-field" style={{ margin: 0 }}>
             <Search size={16} />
             <input 
               type="text" 
               placeholder="Search files..." 
               className="dash-input" 
               style={{ border: 'none', padding: 0 }} 
               value={searchQuery}
               onChange={(e) => setSearchQuery(e.target.value)}
             />
           </div>
          <button className="dash-btn-primary" onClick={openAddModal}>
            <Upload size={15}/> Upload File
          </button>
        </div>
      </div>

      <div className="dash-content">
        <div className="panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>File Name</th>
                <th>Category</th>
                <th>Size</th>
                <th>Upload Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {docs.map(d => (
                <tr key={d.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'var(--primary-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}>
                        <FileText size={18} />
                      </div>
                      <div style={{ fontWeight: 600, color: 'var(--heading)' }}>{d.name}</div>
                    </div>
                  </td>
                  <td>
                    <span className="status-chip" style={{ background: 'var(--surface-elevated)', color: 'var(--muted)' }}>{d.category}</span>
                  </td>
                  <td>
                    <span style={{ color: 'var(--muted)', fontSize: '13px' }}>{d.size}</span>
                  </td>
                  <td>
                    <span style={{ color: 'var(--muted)', fontSize: '13px' }}>{d.date}</span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--hairline)', background: 'var(--surface-elevated)', color: 'var(--heading)', cursor: 'pointer' }} title="Download"><Download size={14}/></button>
                      <button onClick={() => handleEdit(d)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--hairline)', background: 'var(--surface-elevated)', color: 'var(--heading)', cursor: 'pointer' }} title="Rename"><Edit2 size={14}/></button>
                      <button onClick={() => handleDelete(d.id)} style={{ padding: '6px', borderRadius: '6px', border: '1px solid var(--danger-bg)', background: 'var(--danger-bg)', color: 'var(--danger-tx)', cursor: 'pointer' }} title="Delete"><Trash2 size={14}/></button>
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
            <div className="panel-head"><h2>{editingDoc ? 'Edit Document Details' : 'Upload Document'}</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              {!editingDoc && (
                <div style={{ border: '2px dashed var(--hairline)', borderRadius: '12px', padding: '40px 20px', textAlign: 'center', marginBottom: '20px', background: 'var(--surface-elevated)' }}>
                  <Upload size={32} style={{ color: 'var(--muted)', margin: '0 auto 10px' }} />
                  <div style={{ fontWeight: 600, color: 'var(--heading)', marginBottom: '4px' }}>Click to browse or drag file here</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>PDF, DOCX up to 10MB</div>
                </div>
              )}
              
              <input type="text" placeholder="Display Name (optional)" className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
              <select className="dash-input" style={{ width: '100%', marginBottom: '12px' }} value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})}>
                <option>Guidelines</option>
                <option>Maps</option>
                <option>Schedules</option>
              </select>
              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button className="dash-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleSave}>{editingDoc ? 'Save Changes' : 'Upload'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default DocumentsCMS;
