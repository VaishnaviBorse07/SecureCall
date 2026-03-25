import { useEffect, useState } from 'react';
import { useAuth, API_BASE } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { Badge, formatTime } from '../components/shared';
import { ShieldCheck, ShieldAlert, ShieldX, PhoneCall } from 'lucide-react';

export default function Dashboard() {
  const { currentUser } = useAuth();
  const [history, setHistory] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    try {
      const [histRes, ctRes] = await Promise.all([
        fetch(`${API_BASE}/call-history?user_id=${currentUser.user_id}`),
        fetch(`${API_BASE}/contacts?user_id=${currentUser.user_id}`),
      ]);
      const [histData, ctData] = await Promise.all([histRes.json(), ctRes.json()]);
      setHistory(histData);
      setContacts(ctData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [currentUser]);

  const counts = { safe: 0, warning: 0, danger: 0 };
  history.forEach(c => counts[c.alert_level] = (counts[c.alert_level] || 0) + 1);
  const recent = history.slice(0, 5);
  const enrolledContacts = contacts.filter(c => c.has_voiceprint).length;

  const securityScore = Math.max(0, Math.min(100,
    history.length === 0 ? 75 :
    Math.round(((counts.safe + counts.warning * 0.5) / history.length) * 100)
  ));

  const getScoreColor = (score) => {
    if (score >= 75) return 'var(--green)';
    if (score >= 50) return 'var(--amber)';
    return 'var(--coral)';
  };

  return (
    <section>
      <div className="page-header">
        <div className="page-title">Dashboard</div>
        <div className="page-sub">SecureCall AI — Your real-time fraud protection overview</div>
      </div>

      {loading ? (
        <div style={{ padding: '20px' }}><span className="spinner"></span> Loading...</div>
      ) : (
        <>
          {/* Security Status Banner */}
          {contacts.length > 0 && enrolledContacts === 0 && (
            <div style={{ background: 'rgba(245,166,35,0.08)', border: '1px solid rgba(245,166,35,0.3)', borderRadius: '14px', padding: '16px 20px', marginBottom: '20px', display: 'flex', gap: '12px', alignItems: 'center' }}>
              <span style={{ fontSize: '24px' }}>⚠️</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: '600', color: 'var(--amber)', marginBottom: '2px' }}>Voice Profiles Not Enrolled</div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  You have {contacts.length} contact{contacts.length !== 1 ? 's' : ''} but no voice samples enrolled. 
                  AI voice matching is limited — <Link to="/contacts" style={{ color: 'var(--amber)' }}>enroll voice profiles now →</Link>
                </div>
              </div>
            </div>
          )}

          {contacts.length === 0 && (
            <div style={{ background: 'rgba(74,158,255,0.06)', border: '1px solid rgba(74,158,255,0.2)', borderRadius: '14px', padding: '16px 20px', marginBottom: '20px', display: 'flex', gap: '12px', alignItems: 'center' }}>
              <span style={{ fontSize: '24px' }}>🚀</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: '600', color: 'var(--blue)', marginBottom: '2px' }}>Get Started with SecureCall</div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Add trusted contacts and enroll their voice profiles to enable AI-powered call verification.
                  {' '}<Link to="/contacts" style={{ color: 'var(--blue)' }}>Add contacts →</Link>
                </div>
              </div>
            </div>
          )}

          <div className="stats-row">
            <div className="stat-card">
              <div className="stat-label">Total Calls</div>
              <div className="stat-value neutral">{history.length}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>analysed by AI</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Safe Calls</div>
              <div className="stat-value safe">{counts.safe || 0}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>voice verified</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Warnings</div>
              <div className="stat-value warning">{counts.warning || 0}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>need attention</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Danger Alerts</div>
              <div className="stat-value danger">{counts.danger || 0}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>fraud suspected</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Contacts</div>
              <div className="stat-value neutral">{contacts.length}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>{enrolledContacts} voice enrolled</div>
            </div>
          </div>

          <div className="card">
            <div className="card-title">📞 Recent Call Activity</div>
            {recent.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">📭</div>
                <p>No calls analysed yet. Go to <Link to="/analyze"><strong>Analyze Call</strong></Link> to get started.</p>
              </div>
            ) : (
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Caller</th>
                    <th>Risk</th>
                    <th>Alert</th>
                    <th>Top Signal</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map(c => (
                    <tr key={c.id}>
                      <td className="mono">{c.caller_phone}</td>
                      <td className="mono">
                        <span style={{ color: c.risk_score >= 0.65 ? 'var(--coral)' : c.risk_score >= 0.35 ? 'var(--amber)' : 'var(--green)' }}>
                          {Math.round(c.risk_score * 100)}%
                        </span>
                      </td>
                      <td><Badge level={c.alert_level} /></td>
                      <td style={{ fontSize: '12px', color: 'var(--text-muted)', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.signals && c.signals.length > 0 ? c.signals[0].replace(/^[✅⚠️⛔🔒]\s*/, '') : '—'}
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>{formatTime(c.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {history.length > 5 && (
              <div style={{ marginTop: '12px', textAlign: 'right' }}>
                <Link to="/history" style={{ fontSize: '13px', color: 'var(--amber)', textDecoration: 'none' }}>View all {history.length} calls →</Link>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
