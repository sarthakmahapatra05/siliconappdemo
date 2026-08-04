import React, { useState } from 'react';
import { Search, Check, X, AlertCircle } from 'lucide-react';
import { API_BASE } from '../../../core/api';



const QACMS = () => {
  const [questions, setQuestions] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));

  const fetchQuestions = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/qa`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.questions && data.questions.length > 0) {
          const mapped = data.questions.map((q: any) => ({
            id: q.id,
            author: q.is_anonymous ? 'Anonymous' : 'Student',
            time: new Date(q.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
            question: q.content,
            status: q.status
          }));
          setQuestions(mapped);
          return;
        }
      }
    } catch (e) {
      
    }
    setQuestions([]);
  };

  React.useEffect(() => {
    fetchQuestions();
  }, [token]);

  const pendingQuestions = questions.filter(q => q.status === 'pending');
  const processedQuestions = questions.filter(q => q.status !== 'pending');

  const handleAction = async (id: any, newStatus: string) => {
    try {
      if (!String(id).startsWith('q-')) { // Real backend ID
        await fetch(`${API_BASE}/api/admin/qa/${id}`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: newStatus })
        });
      }
      setQuestions(questions.map(q => q.id === id ? { ...q, status: newStatus } : q));
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Q&A Management</h1>
          <div className="sub">Approve or reject questions before they appear on the live screen</div>
        </div>
        <div className="top-actions">
           <div className="search-field" style={{ margin: 0 }}>
             <Search size={16} />
             <input 
               type="text" 
               placeholder="Search questions..." 
               className="dash-input" 
               style={{ border: 'none', padding: 0 }} 
               value={searchQuery}
               onChange={(e) => setSearchQuery(e.target.value)}
             />
           </div>
        </div>
      </div>

      <div className="dash-content">
        <div className="grid-2">
          
          <div className="panel">
            <div className="panel-head">
              <h2>Pending Approval</h2>
              <span className="sub">{questions.filter(q => q.status === 'pending').length} items</span>
            </div>
            <div className="panel-body">
              {questions.filter(q => q.status === 'pending').map(q => (
                <div key={q.id} style={{ padding: '16px', borderBottom: '1px solid var(--hairline)', display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600 }}>
                    {q.student.charAt(0)}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--heading)' }}>{q.student}</span>
                      <span style={{ fontSize: '11px', color: 'var(--muted)' }}>{q.time}</span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--muted)', marginBottom: '8px' }}>{q.squad}</div>
                    <div style={{ fontSize: '14px', color: 'var(--text-primary)', marginBottom: '12px', lineHeight: 1.5 }}>
                      "{q.question}"
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center', borderColor: 'var(--success-bg)', color: 'var(--success)' }} onClick={() => handleAction(q.id, 'approved')}>
                        <Check size={14}/> Approve
                      </button>
                      <button className="dash-btn-outline" style={{ flex: 1, justifyContent: 'center', borderColor: 'var(--danger-bg)', color: 'var(--danger)' }} onClick={() => handleAction(q.id, 'rejected')}>
                        <X size={14}/> Reject
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {questions.filter(q => q.status === 'pending').length === 0 && (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)' }}>
                  <AlertCircle size={24} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
                  <p>Queue is empty! You're all caught up.</p>
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>Recently Processed</h2>
            </div>
            <div className="panel-body">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {questions.filter(q => q.status !== 'pending').map(q => (
                    <tr key={q.id}>
                      <td>
                        <div style={{ fontSize: '13px', color: 'var(--heading)', marginBottom: '4px' }}>"{q.question}"</div>
                        <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{q.student}</div>
                      </td>
                      <td>
                        {q.status === 'approved' ? (
                          <span className="status-chip" style={{ background: 'var(--success-bg)', color: 'var(--success-tx)' }}>Approved</span>
                        ) : (
                          <span className="status-chip" style={{ background: 'var(--danger-bg)', color: 'var(--danger-tx)' }}>Rejected</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      </div>
    </>
  );
};

export default QACMS;
