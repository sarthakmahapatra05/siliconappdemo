import React from 'react';

export default function FacultyDashboard() {
  return (
    <div style={{ padding: '2rem' }}>
      <h1 className="text-gradient">Faculty Incharge Dashboard</h1>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem', marginTop: '2rem' }}>
        
        {/* Advisor Group Management */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3>My Advisor Group</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>Manage your assigned induction group.</p>
          <button className="btn-primary" style={{ width: '100%', marginBottom: '1rem' }}>View Students</button>
          <button className="btn-primary" style={{ width: '100%', background: 'transparent', border: '1px solid var(--brand-primary)' }}>Start AttendX Session</button>
        </div>

        {/* Announcements */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3>Publish Announcement</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>Send push notifications to your group.</p>
          <textarea placeholder="Message body..." rows={4} style={{ width: '100%', padding: '0.5rem', marginBottom: '1rem', background: 'rgba(0,0,0,0.1)', border: 'var(--glass-border)', color: 'white', borderRadius: '8px' }}></textarea>
          <button className="btn-primary" style={{ width: '100%' }}>Send via FCM</button>
        </div>
      </div>
    </div>
  );
}
