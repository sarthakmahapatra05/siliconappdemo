import React, { useState } from 'react';
import { useAuth } from '../components/AuthContext';
import Papa from 'papaparse';

export default function AdminDashboard() {
  const { user } = useAuth();
  
  return (
    <div style={{ padding: '3rem', maxWidth: '1400px', margin: '0 auto' }}>
      <h1 style={{ marginBottom: '0.5rem' }}>SuperAdmin Console</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '3rem', fontSize: '1.1rem' }}>Manage the entire Silicon Induction ecosystem.</p>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '3rem' }}>
        
        {/* AttendX Override Panel */}
        <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
          <h3 style={{ marginBottom: '1rem' }}>AttendX Overrides</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Manually override attendance for disputed scans.</p>
          <input type="text" placeholder="Student User ID" style={{ width: '100%', padding: '1rem', marginBottom: '1rem', background: '#f8fafc', border: '1px solid var(--border-color)', borderRadius: '12px', fontSize: '1rem' }} />
          <input type="text" placeholder="Session ID" style={{ width: '100%', padding: '1rem', marginBottom: '1.5rem', background: '#f8fafc', border: '1px solid var(--border-color)', borderRadius: '12px', fontSize: '1rem' }} />
          <button className="btn-primary" style={{ width: '100%', padding: '1rem' }}>Grant Override</button>
        </div>

        {/* System Metrics */}
        <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
          <h3 style={{ marginBottom: '1.5rem' }}>System Metrics</h3>
          <ul style={{ listStyle: 'none', padding: 0, color: 'var(--text-secondary)', fontSize: '1.1rem' }}>
            <li style={{ padding: '1rem 0', borderBottom: '1px solid var(--border-color)' }}>Total Users: <strong>1,245</strong></li>
            <li style={{ padding: '1rem 0', borderBottom: '1px solid var(--border-color)' }}>Active Sessions: <strong>4</strong></li>
            <li style={{ padding: '1rem 0' }}>Cache Hits: <strong>98.4%</strong></li>
          </ul>
        </div>

        {/* Q&A Moderation */}
        <div className="glass-panel" style={{ padding: '2.5rem', background: 'white' }}>
          <h3 style={{ marginBottom: '1rem' }}>Q&A Moderation</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Review live questions from the audience.</p>
          <div style={{ background: '#f8fafc', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
            <p style={{ fontStyle: 'italic', marginBottom: '1rem', fontSize: '1.1rem', color: 'var(--text-primary)' }}>"Will there be a recording of this session?"</p>
            <div style={{ display: 'flex', gap: '1rem' }}>
              <button style={{ flex: 1, background: '#10b981', color: 'white', padding: '0.75rem', borderRadius: '8px', fontWeight: 600 }}>Approve</button>
              <button style={{ flex: 1, background: '#ef4444', color: 'white', padding: '0.75rem', borderRadius: '8px', fontWeight: 600 }}>Dismiss</button>
            </div>
          </div>
        </div>

        {/* CSV Bulk Allotment */}
        <CSVAllotmentPanel />
      </div>
    </div>
  );
}

const CSVAllotmentPanel = () => {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any[]>([]);
  const [status, setStatus] = useState<string>('');

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      
      Papa.parse(selectedFile, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          // Keep only roll_number and group_name
          const mapped = results.data.map((row: any) => ({
            roll_number: parseInt(row.roll_number, 10),
            group_name: row.group_name
          })).filter(r => !isNaN(r.roll_number) && r.group_name);
          
          setPreview(mapped);
          setStatus(`Parsed ${mapped.length} valid rows.`);
        },
        error: (error) => setStatus(`Parse Error: ${error.message}`)
      });
    }
  };

  const startAllotment = async () => {
    if (preview.length === 0) return;
    setStatus('Uploading...');
    try {
      const response = await fetch('http://localhost:3000/api/admin/bulk-allot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer placeholder_token' // In production, get from AuthContext
        },
        body: JSON.stringify(preview)
      });
      const result = await response.json();
      if (response.ok) {
        setStatus(`Success: ${result.message}`);
        if (result.errors?.length > 0) {
          setStatus(prev => prev + `\nWarnings: ${result.errors.length} failed. See console.`);
          console.warn('Allotment Warnings:', result.errors);
        }
      } else {
        setStatus(`Error: ${result.error}`);
      }
    } catch (e) {
      setStatus('Network Error.');
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '2.5rem', background: 'white', gridColumn: '1 / -1', marginTop: '1rem' }}>
      <h3 style={{ marginBottom: '1rem' }}>Bulk Student Allotment</h3>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', fontSize: '1.1rem' }}>
        Upload a CSV with <code>roll_number</code> and <code>group_name</code> headers to assign students to Faculty Advisor groups.
      </p>
      
      <div style={{ padding: '2rem', border: '2px dashed var(--border-color)', borderRadius: '16px', textAlign: 'center', marginBottom: '2rem', background: '#f8fafc' }}>
        <input type="file" accept=".csv" onChange={handleFileUpload} style={{ color: 'var(--text-primary)', fontSize: '1.1rem' }} />
      </div>
      
      {status && (
        <div style={{ background: '#e0e7ff', padding: '1.25rem', borderRadius: '12px', marginBottom: '2rem', whiteSpace: 'pre-wrap', color: 'var(--brand-primary)', fontWeight: 500, fontSize: '1.05rem' }}>
          {status}
        </div>
      )}

      {preview.length > 0 && (
        <>
          <div style={{ maxHeight: '200px', overflowY: 'auto', marginBottom: '1rem', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
            <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'rgba(255,255,255,0.05)' }}>
                <tr>
                  <th style={{ padding: '0.5rem' }}>Roll Number</th>
                  <th style={{ padding: '0.5rem' }}>Group Name</th>
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 10).map((r, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '0.5rem' }}>{r.roll_number}</td>
                    <td style={{ padding: '0.5rem' }}>{r.group_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.length > 10 && <p style={{ padding: '0.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>...and {preview.length - 10} more rows.</p>}
          </div>
          <button className="btn-primary" onClick={startAllotment}>Start Bulk Allotment</button>
        </>
      )}
    </div>
  );
};
