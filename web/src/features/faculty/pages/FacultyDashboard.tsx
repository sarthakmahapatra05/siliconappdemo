import React, { useState, useEffect } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export default function FacultyDashboard() {
  const [sessions, setSessions] = useState<any[]>([]);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetch('http://localhost:3000/api/faculty/sessions', {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => res.json())
    .then(data => {
      if (data.sessions) setSessions(data.sessions);
    })
    .catch(console.error);
  }, [token]);

  const downloadSessionPdf = async (sessionId: string, sessionLabel: string) => {
    try {
      const res = await fetch(`http://localhost:3000/api/faculty/attendance/session/${sessionId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.students) return alert('Failed to fetch students');

      const doc = new jsPDF();
      doc.text(`Attendance Report - ${sessionLabel}`, 14, 15);
      
      const tableData = data.students.map((s: any) => [
        s.sic_number,
        s.display_name,
        s.present ? 'Present' : 'Absent'
      ]);

      autoTable(doc, {
        head: [['SIC Number', 'Name', 'Status']],
        body: tableData,
        startY: 25,
      });

      doc.save(`Attendance_${sessionLabel}.pdf`);
    } catch (err) {
      console.error(err);
      alert('Error generating PDF');
    }
  };

  const downloadAggregatePdf = async () => {
    try {
      const res = await fetch(`http://localhost:3000/api/faculty/attendance/aggregate`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.students) return alert('Failed to fetch aggregate data');

      const doc = new jsPDF();
      doc.text(`Aggregate Attendance Report`, 14, 15);
      doc.text(`Total Sessions Held: ${data.totalSessionsHeld}`, 14, 22);
      
      const tableData = data.students.map((s: any) => [
        s.sic_number,
        s.display_name,
        `${s.totalAttended} / ${data.totalSessionsHeld}`
      ]);

      autoTable(doc, {
        head: [['SIC Number', 'Name', 'Attendance']],
        body: tableData,
        startY: 30,
      });

      doc.save(`Aggregate_Attendance.pdf`);
    } catch (err) {
      console.error(err);
      alert('Error generating PDF');
    }
  };

  return (
    <div className="dashboard-container">
      <h1 className="text-gradient" style={{ marginBottom: '0.5rem' }}>Faculty Incharge Dashboard</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', fontSize: '1.1rem' }}>Manage your assigned induction group.</p>
      
      <div className="responsive-grid">
        
        {/* Advisor Group Management */}
        <div className="glass-panel" style={{ padding: '1.5rem', background: 'white' }}>
          <h3 style={{ marginBottom: '1rem', color: 'var(--text-primary)' }}>My Advisor Group</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>Generate PDF reports for your group's attendance.</p>
          
          <button onClick={downloadAggregatePdf} className="btn-primary" style={{ width: '100%', marginBottom: '1.5rem', background: 'var(--brand-secondary)' }}>
            Download Overall Attendance (PDF)
          </button>

          <h4 style={{ marginBottom: '1rem', marginTop: '2rem' }}>Session History</h4>
          {sessions.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)' }}>No sessions found.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {sessions.map(s => (
                <li key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', borderBottom: '1px solid var(--border-color)' }}>
                  <div>
                    <strong>{s.label || 'Session'}</strong>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      {new Date(s.started_at).toLocaleDateString()}
                    </div>
                  </div>
                  <button 
                    onClick={() => downloadSessionPdf(s.id, s.label || 'Session')} 
                    className="btn-primary" 
                    style={{ padding: '0.5rem 1rem', fontSize: '0.9rem' }}
                  >
                    PDF
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Announcements */}
        <div className="glass-panel" style={{ padding: '1.5rem', background: 'white' }}>
          <h3 style={{ marginBottom: '1rem', color: 'var(--text-primary)' }}>Publish Announcement</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>Send push notifications to your group.</p>
          <textarea placeholder="Message body..." rows={4} style={{ width: '100%', padding: '0.75rem', marginBottom: '1rem', background: '#f8fafc', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '8px' }}></textarea>
          <button className="btn-primary" style={{ width: '100%' }}>Send via FCM</button>
        </div>
      </div>
    </div>
  );
}
