import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../core/components/AuthContext';
import { DashboardSkeleton } from '../../../core/components/DashboardSkeleton';
import { Send, Search, QrCode, User, UserCheck, UserMinus, FileText } from 'lucide-react';
import { API_BASE } from '../../../core/api';

const FacultyDashboard = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [sessions, setSessions] = useState<any[]>([]);
  const [activeSession, setActiveSession] = useState<any>(null);
  const [roster, setRoster] = useState<any[]>([]);
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));

  useEffect(() => {
    const fetchSessions = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/faculty/sessions`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
          const data = await response.json();
          setSessions(data.sessions || []);
          if (data.sessions?.length > 0) setActiveSession(data.sessions[0]);
        }
      } catch (err) {
        console.error('Failed to fetch sessions:', err);
      } finally {
        setLoading(false);
      }
    };
    if (token) fetchSessions();
    else setLoading(false);
  }, [token]);

  useEffect(() => {
    const fetchRoster = async () => {
      if (!activeSession) return;
      try {
        const response = await fetch(`${API_BASE}/api/faculty/attendance/session/${activeSession.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
          const data = await response.json();
          setRoster(data.students || []);
        }
      } catch (err) {
        console.error('Failed to fetch roster:', err);
      }
    };
    if (token && activeSession) fetchRoster();
  }, [activeSession, token]);

  if (loading) return <DashboardSkeleton sidebarOpen={false} setSidebarOpen={() => {}} />;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{activeTab === 'overview' ? `Good morning, ${user?.username || 'Professor'}` : 'Settings'}</h1>
          <div className="sub">
            {activeTab === 'overview' 
              ? 'Thursday, July 16 · 4 sessions assigned today' 
              : 'Profile, notifications, and session defaults'}
          </div>
        </div>
      </div>

      <div style={{ padding: '0 28px', display: 'flex', gap: '8px', borderBottom: '1px solid var(--hairline)', background: 'var(--bg)' }}>
        <button onClick={() => setActiveTab('overview')} style={{ padding: '12px 16px', borderBottom: activeTab === 'overview' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'overview' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Today's Sessions</button>
        <button onClick={() => setActiveTab('settings')} style={{ padding: '12px 16px', borderBottom: activeTab === 'settings' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'settings' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Settings</button>
      </div>

      <div className="dash-content">
        {activeTab === 'overview' && (
          <>
            <div style={{ display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '6px', marginBottom: '22px' }}>
              {sessions.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>No sessions assigned to you today.</div>
              ) : sessions.map(session => (
                <div 
                  key={session.id}
                  onClick={() => setActiveSession(session)} 
                  style={{ flexShrink: 0, border: activeSession?.id === session.id ? '1px solid var(--primary)' : '1px solid var(--hairline)', background: activeSession?.id === session.id ? 'var(--primary-soft)' : 'var(--surface)', borderRadius: 'var(--radius-card)', padding: '12px 16px', minWidth: '150px', cursor: 'pointer' }}
                >
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--heading)' }}>{session.title || 'Untitled Session'}</div>
                  <div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '3px' }}>
                    {new Date(session.start_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})} 
                    {session.ended_at ? ' · ended' : ' · live'}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid-2" style={{ gridTemplateColumns: '1fr 1.5fr' }}>
              {activeSession && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Session Check-in</h2>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: 'var(--muted)' }}>live</span>
                  </div>
                  <div className="panel-body" style={{ textAlign: 'center' }}>
                    <div style={{ width: '170px', height: '170px', margin: '0 auto', border: '1px solid var(--hairline)', borderRadius: '12px', padding: '10px', background: '#fff' }}>
                      <QrCode size={148} color="#0F172A" strokeWidth={1} />
                    </div>
                    <div style={{ marginTop: '14px' }}>
                      <div style={{ fontWeight: 700, fontSize: '13.5px', color: 'var(--heading)' }}>{activeSession.title}</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--muted)', marginTop: '2px' }}>ID: {activeSession.id.split('-')[0].toUpperCase()}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '16px', fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--body)' }}>
                      <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--success)', boxShadow: '0 0 0 3px var(--success-bg)' }}></span> 
                      <span style={{ fontSize: '22px', fontWeight: 800, color: 'var(--heading)' }}>{roster.filter(s => s.present).length}</span> checked in
                    </div>
                    <div style={{ height: '8px', background: 'var(--primary-soft)', borderRadius: '4px', overflow: 'hidden', marginTop: '14px' }}>
                      <div style={{ width: `${roster.length > 0 ? (roster.filter(s => s.present).length / roster.length) * 100 : 0}%`, height: '100%', background: 'var(--primary)', borderRadius: '4px', transition: 'width .4s ease' }}></div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--muted)', marginTop: '6px', fontFamily: 'var(--font-mono)' }}>
                      <span>{roster.filter(s => s.present).length} / {roster.length} expected</span>
                      <span>{roster.length > 0 ? Math.round((roster.filter(s => s.present).length / roster.length) * 100) : 0}%</span>
                    </div>
                  </div>
                </div>
              )}

              {activeSession && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Roster — {activeSession.title}</h2>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: 'var(--muted)' }}>{roster.length} students</span>
                  </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 18px', borderBottom: '1px solid var(--hairline)' }}>
                  <input type="text" placeholder="Search by name or roll number…" style={{ flex: 1, border: '1px solid var(--hairline)', borderRadius: '9px', padding: '8px 12px', fontSize: '12.8px', background: 'var(--surface-elevated)', color: 'var(--body)', fontFamily: 'var(--font)' }} />
                </div>
                <table className="data-table">
                  <thead><tr><th>Student</th><th>Roll No.</th><th>Status</th></tr></thead>
                  <tbody>
                    {roster.length === 0 ? (
                      <tr><td colSpan={3} style={{ textAlign: 'center', padding: '20px' }}>No students in this group.</td></tr>
                    ) : roster.map(student => (
                      <tr key={student.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{ width: '26px', height: '26px', borderRadius: '50%', background: 'var(--primary)', color: '#fff', fontSize: '10px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              {student.display_name?.substring(0, 2).toUpperCase()}
                            </div>
                            <div style={{ fontWeight: 600, fontSize: '12.5px', color: 'var(--heading)' }}>{student.display_name}</div>
                          </div>
                        </td>
                        <td>{student.sic_number}</td>
                        <td><span className={`status-chip ${student.present ? 'healthy' : 'warning'}`}>{student.present ? 'Checked in' : 'Pending'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </div>

            {activeSession && (
              <div className="panel">
                <div className="panel-head"><h2>Broadcast to this session</h2></div>
                <div className="panel-body">
                  <textarea 
                    value={broadcastMessage}
                    onChange={(e) => setBroadcastMessage(e.target.value)}
                    placeholder="e.g. Please move to the left aisle seats — we're almost full." 
                    style={{ width: '100%', minHeight: '64px', resize: 'vertical', border: '1px solid var(--hairline)', borderRadius: '9px', padding: '10px 12px', fontFamily: 'var(--font)', fontSize: '13px', background: 'var(--surface-elevated)', color: 'var(--body)' }}
                  ></textarea>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
                    <span style={{ fontSize: '11.5px', color: 'var(--muted)' }}>Sends to all {roster.length} students in this session</span>
                    <button className="dash-btn-primary" style={{ padding: '7px 16px', borderRadius: '999px' }} onClick={async () => {
                      if (!broadcastMessage) return;
                      try {
                        const res = await fetch(`${API_BASE}/api/cms/announcements`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                          body: JSON.stringify({
                            title: `Broadcast for ${activeSession.title}`,
                            content: broadcastMessage,
                            category: 'academic',
                            audience: 'advisory_group',
                            faculty_advisor_group_id: activeSession.faculty_advisor_group_id
                          })
                        });
                        if (res.ok) setBroadcastMessage('');
                      } catch (err) {}
                    }}>Send</button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'settings' && (
          <div className="panel" style={{ maxWidth: '640px' }}>
            <div style={{ padding: '6px 18px 0' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.03em', margin: '26px 0 10px', marginTop: 0 }}>Profile</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', padding: '14px 18px', borderBottom: '1px solid var(--hairline)' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--heading)', marginBottom: '2px' }}>Full Name</div>
                <div style={{ fontSize: '11.5px', color: 'var(--muted)', lineHeight: 1.4 }}>Shown to students on session broadcasts</div>
              </div>
              <input type="text" value={user?.username || 'Prof. Iyer'} readOnly style={{ border: '1px solid var(--hairline)', borderRadius: '9px', padding: '9px 12px', fontFamily: 'var(--font)', fontSize: '12.8px', color: 'var(--body)', background: 'var(--bg)', width: '200px', flexShrink: 0 }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', padding: '14px 18px', borderBottom: '1px solid var(--hairline)' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--heading)', marginBottom: '2px' }}>Email</div>
                <div style={{ fontSize: '11.5px', color: 'var(--muted)', lineHeight: 1.4 }}>Used for login and account recovery</div>
              </div>
              <input type="text" value={(user as any)?.email || 'iyer.faculty@college.edu'} readOnly style={{ border: '1px solid var(--hairline)', borderRadius: '9px', padding: '9px 12px', fontFamily: 'var(--font)', fontSize: '12.8px', color: 'var(--body)', background: 'var(--bg)', width: '200px', flexShrink: 0 }} />
            </div>
            
            <div style={{ padding: '6px 18px 0' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.03em', margin: '26px 0 10px' }}>Session Defaults</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', padding: '14px 18px' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--heading)', marginBottom: '2px' }}>Default building</div>
                <div style={{ fontSize: '11.5px', color: 'var(--muted)', lineHeight: 1.4 }}>Pre-filled when creating a new session</div>
              </div>
              <input type="text" defaultValue="CSE Seminar Hall" style={{ border: '1px solid var(--hairline)', borderRadius: '9px', padding: '9px 12px', fontFamily: 'var(--font)', fontSize: '12.8px', color: 'var(--body)', background: 'var(--bg)', width: '200px', flexShrink: 0 }} />
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default FacultyDashboard;
