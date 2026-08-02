import React, { useState, useEffect } from 'react';
import { Save, AlertTriangle, RefreshCw } from 'lucide-react';
import { useAuth } from '../../../core/components/AuthContext';

const SettingsCMS = () => {
  const { user } = useAuth();
  const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  
  const [settings, setSettings] = useState({
    minAppVersion: '1.0.0',
    allowGuestAccess: true,
    enableLiveQA: true,
    maintenanceMode: false,
    homeIntroText: 'Welcome to Silicon University Induction 2026. Explore your schedule, find clubs, and navigate the campus.'
  });

  useEffect(() => {
    const fetchCMS = async () => {
      try {
        const [introRes, settingsRes] = await Promise.all([
          fetch('http://localhost:3000/api/cms/home-intro'),
          fetch('http://localhost:3000/api/system/settings', { headers: { 'Authorization': `Bearer ${token}` } })
        ]);
        
        if (introRes.ok) {
          const data = await introRes.json();
          if (data.text) setSettings(s => ({ ...s, homeIntroText: data.text }));
        }
        
        if (settingsRes.ok) {
          const data = await settingsRes.json();
          setSettings(s => ({ ...s, ...data }));
        }
      } catch (err) {}
    };
    fetchCMS();
  }, [token]);

  const handleSave = async () => {
    setLoading(true);
    
    try {
      await Promise.all([
        fetch('http://localhost:3000/api/cms/home-intro', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ text: settings.homeIntroText })
        }),
        fetch('http://localhost:3000/api/system/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            minAppVersion: settings.minAppVersion,
            allowGuestAccess: settings.allowGuestAccess,
            enableLiveQA: settings.enableLiveQA,
            maintenanceMode: settings.maintenanceMode
          })
        })
      ]);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {}
    
    setLoading(false);
  };

  const handleToggleMaintenance = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/system/maintenance', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSettings(s => ({ ...s, maintenanceMode: data.state }));
        alert(data.message);
      }
    } catch (e) {
      alert("Failed to toggle maintenance mode");
    }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>System Settings</h1>
          <div className="sub">Configure global mobile app behavior and content</div>
        </div>
        <div className="top-actions">
          <button className="dash-btn-primary" onClick={handleSave} disabled={loading}>
            {loading ? <RefreshCw size={15} className="spin" /> : <Save size={15}/>} 
            {loading ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      <div className="dash-content">
        {success && (
          <div style={{ background: 'var(--success-bg)', color: 'var(--success-tx)', padding: '12px 16px', borderRadius: '8px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            <CheckCircle size={16} /> Settings saved successfully!
          </div>
        )}

        <div className="grid-2">
          
          <div className="panel">
            <div className="panel-head"><h2>Mobile App Settings</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              
              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--heading)', marginBottom: '8px' }}>Minimum App Version</label>
                <div style={{ fontSize: '13px', color: 'var(--muted)', marginBottom: '8px' }}>Forces users below this version to update from the Play Store.</div>
                <input 
                  type="text" 
                  className="dash-input" 
                  value={settings.minAppVersion}
                  onChange={e => setSettings({...settings, minAppVersion: e.target.value})}
                  style={{ width: '100px' }} 
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', paddingBottom: '20px', borderBottom: '1px solid var(--hairline)' }}>
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--heading)' }}>Allow Guest Access</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Let unregistered users browse schedules and campus maps.</div>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={settings.allowGuestAccess} onChange={e => setSettings({...settings, allowGuestAccess: e.target.checked})} />
                  <span className="slider round"></span>
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', paddingBottom: '20px', borderBottom: '1px solid var(--hairline)' }}>
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--heading)' }}>Enable Live Q&A</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Shows the Q&A button in the mobile app during events.</div>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={settings.enableLiveQA} onChange={e => setSettings({...settings, enableLiveQA: e.target.checked})} />
                  <span className="slider round"></span>
                </label>
              </div>

            </div>
          </div>

          <div className="panel" style={{ height: 'fit-content' }}>
            <div className="panel-head"><h2>Content Settings</h2></div>
            <div className="panel-body" style={{ padding: '20px' }}>
              
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--heading)', marginBottom: '8px' }}>Home Screen Intro Text</label>
                <div style={{ fontSize: '13px', color: 'var(--muted)', marginBottom: '8px' }}>The greeting message displayed at the top of the mobile app home screen.</div>
                <textarea 
                  className="dash-input" 
                  style={{ width: '100%', minHeight: '100px', resize: 'vertical' }}
                  value={settings.homeIntroText}
                  onChange={e => setSettings({...settings, homeIntroText: e.target.value})}
                ></textarea>
              </div>

            </div>
          </div>
          
        </div>

        <div className="panel" style={{ marginTop: '20px', border: '1px solid var(--danger-bg)' }}>
          <div className="panel-head" style={{ borderBottom: 'none' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertTriangle color="var(--danger)" />
              <h2 style={{ color: 'var(--danger)' }}>Danger Zone</h2>
            </div>
          </div>
          <div className="panel-body" style={{ padding: '0 20px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--heading)' }}>Maintenance Mode</div>
                <div style={{ fontSize: '13px', color: 'var(--muted)' }}>Take the API offline. Mobile users will see a "Down for maintenance" screen.</div>
              </div>
              <button className="dash-btn-outline" style={{ borderColor: 'var(--danger-bg)', color: 'var(--danger)' }} onClick={handleToggleMaintenance}>
                {settings.maintenanceMode ? 'Disable Maintenance' : 'Enable Maintenance'}
              </button>
            </div>
          </div>
        </div>

      </div>
    </>
  );
};

// Add check circle for success message since it was used
const CheckCircle = ({ size }: { size: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
    <polyline points="22 4 12 14.01 9 11.01"></polyline>
  </svg>
);

export default SettingsCMS;
