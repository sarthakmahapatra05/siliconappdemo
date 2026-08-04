import React, { useState } from 'react';
import { Search, QrCode, FileText, CheckCircle, XCircle } from 'lucide-react';
import { API_BASE } from '../../../core/api';





const AttendanceCMS = () => {
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [attendance, setAttendance] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));

  const fetchLogs = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/cms/attendance`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.logs && data.logs.length > 0) {
          const mapped = data.logs.map((l: any) => ({
            id: l.id,
            student: l.student || 'Unknown Student',
            session: l.session || 'Unknown Session',
            time: new Date(l.time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
            method: l.method === 'qr_scan' ? 'QR Scan' : 'Manual'
          }));
          setLogs(mapped);
          return;
        }
      }
    } catch (e) {
      
    }
    setLogs([]);
  };

  React.useEffect(() => {
    fetchLogs();
  }, [token]);

  const handleRevoke = async (id: any) => {
    try {
      if (String(id) !== '') {
        await fetch(`${API_BASE}/api/cms/attendance/revoke/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
      setLogs(logs.filter(l => l.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const exportCSV = (data: any[], filename: string) => {
    const headers = Object.keys(data[0]).join(',');
    const rows = data.map(obj => Object.values(obj).join(',')).join('\n');
    const blob = new Blob([headers + '\n' + rows], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Attendance (AttendX)</h1>
          <div className="sub">Monitor and override session attendance records</div>
        </div>
        <div className="top-actions">
           <div className="search-field" style={{ margin: 0 }}>
             <Search size={16} />
             <input 
               type="text" 
               placeholder="Search records..." 
               className="dash-input" 
               style={{ border: 'none', padding: 0 }} 
               value={searchQuery}
               onChange={(e) => setSearchQuery(e.target.value)}
             />
           </div>
          <button className="dash-btn-primary" style={{ background: 'var(--success-bg)', color: 'var(--success-tx)' }} onClick={() => alert("Session QR generation will be available once the live socket server is integrated!")}>
            <QrCode size={15}/> Generate Session QR
          </button>
        </div>
      </div>

      <div style={{ padding: '0 28px', display: 'flex', gap: '8px', borderBottom: '1px solid var(--hairline)', background: 'var(--bg)' }}>
        <button onClick={() => setActiveTab('overview')} style={{ padding: '12px 16px', borderBottom: activeTab === 'overview' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'overview' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Session Overview</button>
        <button onClick={() => setActiveTab('logs')} style={{ padding: '12px 16px', borderBottom: activeTab === 'logs' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'logs' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Live Scan Logs</button>
      </div>

      <div className="dash-content">
        {activeTab === 'overview' && (
          <div className="panel">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Date</th>
                  <th>Present</th>
                  <th>Attendance %</th>
                  <th>Report</th>
                </tr>
              </thead>
              <tbody>
                {attendance.map(a => {
                  const percent = Math.round((a.total_present / a.total_expected) * 100);
                  return (
                    <tr key={a.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--heading)' }}>{a.session}</div>
                      </td>
                      <td>
                        <span className="status-chip" style={{ background: 'var(--surface-elevated)', color: 'var(--muted)' }}>{a.date}</span>
                      </td>
                      <td>
                        {a.total_present} / {a.total_expected}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ flex: 1, height: '6px', background: 'var(--surface-elevated)', borderRadius: '3px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${percent}%`, background: percent > 80 ? 'var(--success)' : percent > 50 ? 'var(--warning)' : 'var(--danger)' }}></div>
                          </div>
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>{percent}%</span>
                        </div>
                      </td>
                      <td>
                        <button className="dash-btn-outline" style={{ padding: '4px 8px', fontSize: '11px' }} onClick={() => exportCSV([a], `attendance_${a.session}.csv`)}><FileText size={12}/> Export CSV</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="panel">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Session</th>
                  <th>Time</th>
                  <th>Method</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {logs.map(l => (
                  <tr key={l.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--heading)' }}>{l.student}</div>
                    </td>
                    <td>{l.session}</td>
                    <td>{l.time}</td>
                    <td>
                      {l.method === 'QR Scan' ? (
                        <span className="status-chip" style={{ background: 'var(--success-bg)', color: 'var(--success-tx)' }}>{l.method}</span>
                      ) : (
                        <span className="status-chip" style={{ background: 'var(--warning-bg)', color: 'var(--warning-tx)' }}>{l.method}</span>
                      )}
                    </td>
                    <td>
                       <button onClick={() => handleRevoke(l.id)} className="dash-btn-outline" style={{ padding: '4px 8px', fontSize: '11px', color: 'var(--danger)', borderColor: 'var(--danger-bg)', cursor: 'pointer' }}>Revoke</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};

export default AttendanceCMS;
