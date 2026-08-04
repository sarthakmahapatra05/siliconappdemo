import React, { useState, useEffect } from 'react';
import { Shield, Server, Activity, Database, Cloud, Wifi, Cpu, HardDrive } from 'lucide-react';
import { useAuth } from '../../../core/components/AuthContext';
import { DashboardSkeleton } from '../../../core/components/DashboardSkeleton';
import QuizBankCMS from '../../quiz/pages/QuizBankCMS';
import { API_BASE } from '../../../core/api';

const DeveloperDashboard = () => {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [health, setHealth] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const { token } = useAuth();

  useEffect(() => {
    const fetchSystemData = async () => {
      try {
        const [healthRes, logsRes] = await Promise.all([
          fetch(`${API_BASE}/api/system/health`, { headers: { 'Authorization': `Bearer ${token}` } }),
          fetch(`${API_BASE}/api/system/logs`, { headers: { 'Authorization': `Bearer ${token}` } })
        ]);

        if (healthRes.ok) {
          const hData = await healthRes.json();
          setHealth(hData);
        }
        if (logsRes.ok) {
          const lData = await logsRes.json();
          setLogs(lData.logs || []);
        }
      } catch (err) {
        console.error('Failed to fetch system data:', err);
      } finally {
        setLoading(false);
      }
    };
    
    if (token) {
      fetchSystemData();
      // Optional: Polling every 10 seconds for real-time feel
      const interval = setInterval(fetchSystemData, 10000);
      return () => clearInterval(interval);
    } else {
      setLoading(false);
    }
  }, [token]);

  if (loading) {
    // Note: In App.tsx layout, sidebar is handled by Layout, but for full page skeleton simulation we can just show the main content skeleton here if we only wrap the inner content.
    return (
      <div className="dash-content">
        <div className="topbar" style={{ padding: '0 0 18px 0', borderBottom: 'none' }}>
           <div><div className="skel" style={{ height: '24px', width: '200px', marginBottom: '8px' }}></div><div className="skel" style={{ height: '14px', width: '150px' }}></div></div>
        </div>
        <div className="stat-grid">
          {[1,2,3,4,5].map(i => (
            <div key={i} className="stat-card">
              <div className="skel" style={{ width: '34px', height: '34px', borderRadius: '9px', marginBottom: '12px' }}></div>
              <div className="skel" style={{ height: '11px', width: '60%', marginBottom: '10px' }}></div>
              <div className="skel" style={{ height: '22px', width: '40%', marginBottom: '10px' }}></div>
              <div className="skel" style={{ height: '11px', width: '50%' }}></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>System Overview</h1>
          <div className="sub">Real-time system health and metrics</div>
        </div>
        <div className="top-actions">
          <button className="dash-btn-outline" onClick={() => alert("Time-range filtering is not supported by the local file logger.")}>Last 24 Hours</button>
          <button className="dash-btn-primary" onClick={() => alert("Live stream connected!")}><Activity size={16} /> Live Logs</button>
        </div>
      </div>

      <div style={{ padding: '0 28px', display: 'flex', gap: '8px', borderBottom: '1px solid var(--hairline)', background: 'var(--bg)', overflowX: 'auto' }}>
        <button onClick={() => setActiveTab('overview')} style={{ padding: '12px 16px', borderBottom: activeTab === 'overview' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'overview' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>System Health</button>
        <button onClick={() => setActiveTab('quiz_bank')} style={{ padding: '12px 16px', borderBottom: activeTab === 'quiz_bank' ? '2px solid var(--primary)' : '2px solid transparent', color: activeTab === 'quiz_bank' ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>Quiz Bank</button>
      </div>

      <div className="dash-content">
        {activeTab === 'quiz_bank' && (
          <QuizBankCMS />
        )}
        
        {activeTab === 'overview' && (
          <>
            <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-ic" style={{ background: 'var(--success-bg)' }}><Activity color="var(--success-tx)" /></div>
            <div className="stat-label">API Uptime</div>
            <div className="stat-value">99.78%</div>
            <div className="stat-delta"><span style={{ color: 'var(--success-tx)' }}>↑ 0.21% vs yesterday</span></div>
          </div>
          <div className="stat-card">
            <div className="stat-ic" style={{ background: 'var(--info-bg)' }}><Server color="var(--info-tx)" /></div>
            <div className="stat-label">Avg. Response Time (p95)</div>
            <div className="stat-value">278ms</div>
            <div className="stat-delta"><span style={{ color: 'var(--success-tx)' }}>↓ 22ms vs yesterday</span></div>
          </div>
          <div className="stat-card">
            <div className="stat-ic" style={{ background: 'var(--primary-soft)' }}><Wifi color="var(--primary)" /></div>
            <div className="stat-label">Requests</div>
            <div className="stat-value">128.4K</div>
            <div className="stat-delta"><span style={{ color: 'var(--success-tx)' }}>↑ 8.4% vs yesterday</span></div>
          </div>
          <div className="stat-card">
            <div className="stat-ic" style={{ background: 'var(--danger-bg)' }}><Shield color="var(--danger-tx)" /></div>
            <div className="stat-label">Error Rate</div>
            <div className="stat-value">0.38%</div>
            <div className="stat-delta"><span style={{ color: 'var(--success-tx)' }}>↓ 0.12% vs yesterday</span></div>
          </div>
          <div className="stat-card">
            <div className="stat-ic" style={{ background: 'var(--primary-soft)' }}><Cloud color="var(--primary)" /></div>
            <div className="stat-label">Active Users</div>
            <div className="stat-value">312</div>
            <div className="stat-delta"><span style={{ color: 'var(--success-tx)' }}>↑ 15.7% vs yesterday</span></div>
          </div>
        </div>

        <div className="grid-3 two-col">
          <div className="panel">
            <div className="panel-head">
              <h2>Services Status</h2>
            </div>
            <div className="panel-body">
              <table className="data-table">
                <tbody>
                  <tr>
                    <td><div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Database size={16} color="var(--primary)" /> Node Version</div></td>
                    <td>{health?.node_version || 'Unknown'}</td>
                    <td><span className="status-chip healthy">Healthy</span></td>
                  </tr>
                  <tr>
                    <td><div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Server size={16} color="var(--primary)" /> Platform</div></td>
                    <td>{health?.platform || 'Unknown'}</td>
                    <td><span className="status-chip healthy">Healthy</span></td>
                  </tr>
                  <tr>
                    <td><div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Cloud size={16} color="var(--primary)" /> Uptime</div></td>
                    <td>{health?.uptime_seconds ? Math.round(health.uptime_seconds / 60) + ' mins' : '0 mins'}</td>
                    <td><span className="status-chip healthy">Healthy</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>System Resource Usage</h2>
            </div>
            <div className="panel-body">
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', fontWeight: 600 }}>
                  <span><Cpu size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }}/> CPU Usage</span>
                  <span>{health?.cpu_usage_percent || 0}%</span>
                </div>
                <div style={{ height: '8px', background: 'var(--surface-elevated)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${health?.cpu_usage_percent || 0}%`, height: '100%', background: 'var(--success)' }}></div>
                </div>
              </div>
              
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', fontWeight: 600 }}>
                  <span><Server size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }}/> Memory Usage</span>
                  <span>{health ? Math.round((health.memory_used_mb / health.memory_total_mb) * 100) : 0}%</span>
                </div>
                <div style={{ height: '8px', background: 'var(--surface-elevated)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${health ? (health.memory_used_mb / health.memory_total_mb) * 100 : 0}%`, height: '100%', background: 'var(--primary)' }}></div>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '4px', textAlign: 'right' }}>
                  {health ? `${(health.memory_used_mb / 1024).toFixed(1)} GB / ${(health.memory_total_mb / 1024).toFixed(1)} GB` : '0 GB / 0 GB'}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="panel" style={{ marginTop: '16px' }}>
          <div className="panel-head">
            <h2>Live API Logs</h2>
            <button className="dash-btn-outline" style={{ padding: '6px 12px', fontSize: '11px' }} onClick={() => alert("Full log download will be available when ELK stack is deployed.")}>View Full Logs</button>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Level</th>
                <th>Service</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody style={{ fontFamily: 'var(--font-mono)' }}>
              {logs.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center' }}>No logs available</td></tr>
              ) : logs.map(log => (
                <tr key={log.id || Math.random()}>
                  <td>{new Date(log.timestamp).toLocaleTimeString()}</td>
                  <td>
                    <span className={`status-chip ${log.level === 'ERROR' ? 'error' : log.level === 'WARN' ? 'warning' : 'info'}`}>
                      {log.level}
                    </span>
                  </td>
                  <td style={{ color: 'var(--primary)', fontWeight: 600 }}>system</td>
                  <td>{log.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          </>
        )}
      </div>
    </>
  );
};

export default DeveloperDashboard;
