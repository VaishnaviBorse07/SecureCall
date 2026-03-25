import { useEffect, useState } from 'react';
import { useAuth, API_BASE } from '../context/AuthContext';
import { Badge, formatTime } from '../components/shared';

export default function History() {
  const { currentUser } = useAuth();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${API_BASE}/call-history?user_id=${currentUser.user_id}&limit=100`)
      .then(res => {
        if (!res.ok) throw new Error("Failed to load history");
        return res.json();
      })
      .then(data => {
        setHistory(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [currentUser]);

  return (
    <section>
      <div className="page-header">
        <div className="page-title">Call History</div>
        <div className="page-sub">All analysed calls, newest first</div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ padding: '20px' }}><span className="spinner"></span> Loading...</div>
        ) : error ? (
          <p style={{ color: 'var(--coral)', padding: '20px' }}>{error}</p>
        ) : history.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📋</div>
            <p>No call history yet.</p>
          </div>
        ) : (
          <table className="history-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Caller</th>
                <th>Risk Score</th>
                <th>Alert</th>
                <th>Signals</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {history.map(c => (
                <tr key={c.id}>
                  <td className="mono" style={{ color: 'var(--text-muted)' }}>{c.id}</td>
                  <td className="mono">{c.caller_phone}</td>
                  <td className="mono">{Math.round(c.risk_score * 100)}%</td>
                  <td><Badge level={c.alert_level} /></td>
                  <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {c.signals && c.signals.length > 0 ? c.signals[0] : "—"}
                  </td>
                  <td style={{ color: 'var(--text-muted)' }}>{formatTime(c.timestamp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
