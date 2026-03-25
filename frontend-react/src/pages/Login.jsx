import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate } from 'react-router-dom';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!username || !password) return setError('Please fill in both fields.');
    setLoading(true);
    setError('');
    try {
      await login(username, password);
      navigate('/');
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

        <div className="auth-title">Welcome back</div>
        <div className="auth-sub">Sign in to your AI fraud protection dashboard</div>
        
        {error && <div className="msg error show">{error}</div>}

        <form onSubmit={handleLogin}>
          <div className="form-group">
            <label>Username</label>
            <input type="text" placeholder="your_username" value={username} onChange={e => setUsername(e.target.value)} />
          </div>
          <div className="form-group">
            <label>Password</label>
            <input type="password" placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="spinner"></span> : 'Sign In'}
          </button>
        </form>

        <div className="auth-switch">
          Don't have an account? <Link to="/signup">Create one</Link>
        </div>

        <div style={{ marginTop: '24px', padding: '12px 16px', background: 'rgba(0,201,167,0.06)', borderRadius: '10px', border: '1px solid rgba(0,201,167,0.15)', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
          🛡️ <strong style={{ color: 'var(--teal)' }}>SecureCall</strong> uses AI to detect fake calls from trusted contacts
        </div>
      </div>
    </div>
  );
}
