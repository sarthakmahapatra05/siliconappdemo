import React, { useState } from 'react';
import { useAuth } from '../../../core/components/AuthContext';
import { useNavigate } from 'react-router-dom';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      
      if (res.ok) {
        login(data.token, data.user);
        navigate('/');
      } else {
        setError(data.error);
      }
    } catch (err) {
      setError('Network error');
    }
  };

  return (
    <div style={{ position: 'relative', height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      
      <div style={{ position: 'absolute', top: '2rem', left: '2rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{ background: 'var(--brand-primary)', padding: '0.5rem', borderRadius: '8px', display: 'flex' }}>
          <img src="/silicon.png" alt="Silicon Logo" style={{ height: '40px' }} />
        </div>
        <span style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>Silicon Induction</span>
      </div>

      <div className="glass-panel" style={{ padding: '3.5rem 3rem', width: '100%', maxWidth: '440px', background: 'white' }}>
        <h2 style={{ textAlign: 'center', marginBottom: '2.5rem', color: 'var(--brand-primary)' }}>Staff Portal</h2>
        {error && <div style={{ color: 'red', marginBottom: '1.5rem', textAlign: 'center', fontWeight: 500, padding: '0.75rem', background: '#fee2e2', borderRadius: '8px' }}>{error}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.95rem' }}>Username</label>
            <input 
              type="text" 
              value={username} 
              onChange={e => setUsername(e.target.value)}
              style={{ width: '100%', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border-color)', background: '#f8fafc', color: 'var(--text-primary)', fontSize: '1rem', transition: 'border 0.2s' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.95rem' }}>Password</label>
            <input 
              type="password" 
              value={password} 
              onChange={e => setPassword(e.target.value)}
              style={{ width: '100%', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border-color)', background: '#f8fafc', color: 'var(--text-primary)', fontSize: '1rem', transition: 'border 0.2s' }}
            />
          </div>
          <button type="submit" className="btn-primary" style={{ marginTop: '1.5rem', width: '100%', padding: '1rem', fontSize: '1.1rem' }}>Secure Login</button>
        </form>
      </div>
    </div>
  );
}
