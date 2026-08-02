import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';

const TeacherDashboard = () => {
  const [session, setSession] = useState<any>(null);
  const [qrPayload, setQrPayload] = useState<string>('');
  const [scans, setScans] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [overrideUsername, setOverrideUsername] = useState('');
  
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');

  const startSession = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/attendx/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          label: 'Class Attendance',
          mode: 'event'
        })
      });
      const data = await res.json();
      if (data.success) {
        setSession(data.session);
        setSuccess('Session started successfully.');
        listenToStream(data.session.id);
        refreshQR(data.session.id);
      } else {
        setError(data.error);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const closeSession = async () => {
    if (!session) return;
    try {
      await fetch(`http://localhost:3000/api/attendx/sessions/${session.id}/close`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      setSession(null);
      setQrPayload('');
      setSuccess('Session closed.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const refreshQR = async (sessionId: string) => {
    try {
      const res = await fetch(`http://localhost:3000/api/attendx/generate/${sessionId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setQrPayload(JSON.stringify(data));
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      refreshQR(session.id);
    }, 10000);
    return () => clearInterval(interval);
  }, [session]);

  const listenToStream = (sessionId: string) => {
    const es = new EventSource(`http://localhost:3000/api/attendx/sessions/${sessionId}/stream?token=${token}`);
    
    es.addEventListener('update', (e: any) => {
      const data = JSON.parse(e.data);
      if (data.type === 'scan_success') {
        setScans(prev => [{ username: data.username, time: new Date().toLocaleTimeString() }, ...prev]);
      }
    });

    es.onerror = () => es.close();
  };

  const submitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideUsername.trim() || !session) return;

    try {
      const res = await fetch(`http://localhost:3000/api/attendx/sessions/${session.id}/override`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ username: overrideUsername })
      });
      const data = await res.json();
      if (data.success) {
        setSuccess(data.message);
        setOverrideUsername('');
        setTimeout(() => setSuccess(''), 3000);
      } else {
        setError(data.error);
        setTimeout(() => setError(''), 3000);
      }
    } catch (err: any) {
      setError(err.message);
      setTimeout(() => setError(''), 3000);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div className="topbar">
        <div>
          <h1>AttendX Dashboard</h1>
          <div className="sub">Manage live attendance sessions</div>
        </div>
      </div>

      {error && <div style={{ background: 'var(--danger-tx)', color: '#fff', padding: '16px', borderRadius: '12px' }}>{error}</div>}
      {success && <div style={{ background: 'var(--success-tx)', color: '#fff', padding: '16px', borderRadius: '12px' }}>{success}</div>}

      {!session ? (
        <div className="panel" style={{ padding: '60px 20px', textAlign: 'center' }}>
          <h2 style={{ fontSize: '20px', marginBottom: '16px' }}>Start a new session</h2>
          <p style={{ color: 'var(--muted)', marginBottom: '24px' }}>Start a live QR code attendance session for your class.</p>
          <button 
            onClick={startSession}
            className="dash-btn-primary"
            style={{ fontSize: '16px', padding: '12px 24px' }}
          >
            Start New Session
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
          <div className="panel" style={{ flex: 1, minWidth: '300px', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 20px' }}>
            <h2 style={{ fontSize: '20px', fontWeight: 'bold', marginBottom: '24px' }}>Live QR Code</h2>
            {qrPayload ? (
              <div style={{ padding: '16px', background: '#fff', borderRadius: '16px', border: '4px solid var(--primary-soft)' }}>
                <QRCodeSVG value={qrPayload} size={256} />
              </div>
            ) : (
              <p style={{ color: 'var(--muted)' }}>Generating...</p>
            )}
            <p style={{ marginTop: '24px', fontSize: '14px', color: 'var(--muted)', textAlign: 'center', lineHeight: '1.5' }}>
              Code refreshes automatically every 10 seconds.<br/>
              Students must scan this code using the app.
            </p>
            <button 
              onClick={closeSession}
              className="dash-btn-primary"
              style={{ marginTop: '32px', background: 'var(--danger-tx)' }}
            >
              End Session
            </button>
          </div>

          <div style={{ flex: 1, minWidth: '300px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div className="panel">
              <div className="panel-head">
                <h2>Manual Override</h2>
                <p style={{ color: 'var(--muted)', fontSize: '14px' }}>Manually mark a student as present</p>
              </div>
              <div className="panel-body">
                <form onSubmit={submitOverride} style={{ display: 'flex', gap: '12px' }}>
                  <input 
                    type="text"
                    placeholder="Student Username (e.g. 23B...)"
                    value={overrideUsername}
                    onChange={(e) => setOverrideUsername(e.target.value)}
                    style={{ flex: 1, padding: '12px', border: '1px solid var(--border)', borderRadius: '12px' }}
                  />
                  <button type="submit" className="dash-btn-primary">
                    Mark Present
                  </button>
                </form>
              </div>
            </div>

            <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div className="panel-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2>Live Check-ins</h2>
                <span style={{ background: 'var(--primary-soft)', color: 'var(--primary)', padding: '4px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 800 }}>
                  {scans.length} Total
                </span>
              </div>
              
              <div className="panel-body" style={{ flex: 1, overflowY: 'auto', maxHeight: '400px' }}>
                {scans.length === 0 ? (
                  <p style={{ color: 'var(--muted)', textAlign: 'center', padding: '40px 0' }}>Waiting for students to check in...</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {scans.map((s, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', background: 'var(--surface-elevated)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                            {s.username[0].toUpperCase()}
                          </div>
                          <span style={{ fontWeight: 600 }}>{s.username}</span>
                        </div>
                        <span style={{ fontSize: '12px', color: 'var(--muted)' }}>{s.time}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeacherDashboard;
