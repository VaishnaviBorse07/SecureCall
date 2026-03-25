import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate } from 'react-router-dom';

export default function Signup() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const { signup } = useAuth();
  const navigate = useNavigate();

  const handleSignup = async (e) => {
    e.preventDefault();
    if (!username || !password) return setError('Please fill in both fields.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    
    setLoading(true);
    setError('');
    try {
      await signup(username, password);
      setSuccess('Account created! Signing you in...');
      setTimeout(() => {
        navigate('/');
      }, 800);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="logo-icon">🔒</div>
          <div className="logo-text">Secure<span>Call</span></div>
        </div>

        <div className="auth-title">Create account</div>
        <div className="auth-sub">Start protecting yourself from AI-powered call fraud</div>
        
        {error && <div className="msg error show">{error}</div>}
        {success && <div className="msg success show">{success}</div>}

        <form onSubmit={handleSignup}>
          <div className="form-group">
            <label>Username</label>
            <input type="text" placeholder="choose_a_username" value={username} onChange={e => setUsername(e.target.value)} />
          </div>
          <div className="form-group">
            <label>Password</label>
            <input type="password" placeholder="min. 6 characters" value={password} onChange={e => setPassword(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="spinner"></span> : 'Create Account'}
          </button>
        </form>

        <div className="auth-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </div>

        <div style={{ marginTop: '24px', padding: '12px 16px', background: 'rgba(0,201,167,0.06)', borderRadius: '10px', border: '1px solid rgba(0,201,167,0.15)', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
          🛡️ <strong style={{ color: 'var(--teal)' }}>SecureCall</strong> — AI-Based Detection of Fake Calls from Trusted Contacts
        </div>
      </div>
    </div>
  );
}
