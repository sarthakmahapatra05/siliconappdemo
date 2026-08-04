import React, { useState } from 'react';
import { useAuth } from '../../../core/components/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Mail, Lock, ArrowRight, ShieldCheck } from 'lucide-react';
import { API_BASE } from '../../../core/api';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleForgotPassword = (e: React.MouseEvent) => {
    e.preventDefault();
    alert("Please contact InfoCELL to reset your password. Note: Once logged in, you can manually change your password from the settings.");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      
      if (res.ok) {
        if (data.user.role === 'student' || data.user.role === 'student_mentor') {
          setError('Access denied: Students and Student Mentors must use the mobile app.');
          setLoading(false);
          return;
        }

        // Visual transition delay
        await new Promise(resolve => setTimeout(resolve, 600));
        login(data.token, data.user, rememberMe);
        navigate('/');
      } else {
        setError(data.error);
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-layout">
      {/* Left Branding Panel */}
      <div className="login-branding">
        <div className="login-branding-overlay"></div>
        <div className="login-branding-content">
          <div className="logo-container">
            <img src="/silicon.png" alt="Silicon Logo" />
          </div>
          <h1>Silicon University</h1>
          <p className="tagline">beyond teaching...</p>
          
        </div>
        
        <div className="glowing-orb orb-1"></div>
        <div className="glowing-orb orb-2"></div>
      </div>

      {/* Right Form Panel */}
      <div className="login-form-container">
        <div className="login-form-wrapper">
          <div className="login-form-header">
            <h2>Portal Login</h2>
            <p>Please enter your credentials to continue</p>
          </div>

          {error && (
            <div className="login-error">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="modern-login-form">
            <div className="input-group">
              <label>Username</label>
              <div className="input-wrapper">
                <Mail className="input-icon" size={18} />
                <input 
                  type="text" 
                  placeholder="Enter your username"
                  value={username} 
                  onChange={e => setUsername(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="input-group">
              <label>Password</label>
              <div className="input-wrapper">
                <Lock className="input-icon" size={18} />
                <input 
                  type="password" 
                  placeholder="••••••••"
                  value={password} 
                  onChange={e => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-options">
              <label className="remember-me">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                <span>Remember me</span>
              </label>
              <a href="#" className="forgot-password" onClick={handleForgotPassword}>Forgot password?</a>
            </div>

            <button type="submit" className="btn-login" disabled={loading}>
              {loading ? 'Authenticating...' : 'Sign In'}
              {!loading && <ArrowRight size={18} className="btn-icon" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
