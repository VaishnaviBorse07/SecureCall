import { useState, useRef, useEffect } from 'react';
import { useAuth, API_BASE } from '../context/AuthContext';
import { Badge } from '../components/shared';

// Use same host as API_BASE but with ws:// protocol
const WS_URL = "ws://127.0.0.1:8000/analyze-stream";

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

const VoiceScoreLabel = ({ score }) => {
  if (score >= 0.85) return <span style={{ color: 'var(--green)', fontWeight: 600 }}>Strong Match ({Math.round(score * 100)}%)</span>;
  if (score >= 0.70) return <span style={{ color: 'var(--green)', fontWeight: 600 }}>Good Match ({Math.round(score * 100)}%)</span>;
  if (score >= 0.50) return <span style={{ color: 'var(--amber)', fontWeight: 600 }}>Uncertain ({Math.round(score * 100)}%)</span>;
  return <span style={{ color: 'var(--coral)', fontWeight: 600 }}>Poor Match ({Math.round(score * 100)}%)</span>;
};

export default function LiveCall() {
  const { currentUser } = useAuth();
  const [mode, setMode] = useState('live'); // 'live' | 'upload'
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState('idle');
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  
  const ws = useRef(null);
  const mediaRecorder = useRef(null);
  const audioStream = useRef(null);

  const startCall = async () => {
    if (!phone) return setErrorMsg('Please enter a caller phone number');
    setErrorMsg('');
    setStatus('connecting');
    setResult(null);

    try {
      audioStream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      ws.current = new WebSocket(WS_URL);
      
      ws.current.onopen = () => {
        ws.current.send(JSON.stringify({
          type: "init",
          user_id: currentUser.user_id,
          caller_phone: phone
        }));
      };

      ws.current.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.status === 'ready') {
          setStatus('active');
          startRecording();
        } else if (msg.type === 'result') {
          setResult(msg);
          setStatus('result');
          cleanup();
        } else if (msg.error) {
          setErrorMsg(msg.error);
          setStatus('error');
          cleanup();
        }
      };

      ws.current.onerror = () => {
        setErrorMsg('WebSocket connection error. Is the backend running?');
        setStatus('error');
        cleanup();
      };

    } catch (err) {
      setErrorMsg('Could not access microphone. Please allow permissions.');
      setStatus('error');
    }
  };

  const startRecording = () => {
    try {
      mediaRecorder.current = new MediaRecorder(audioStream.current);
      mediaRecorder.current.ondataavailable = async (e) => {
        if (e.data.size > 0 && ws.current && ws.current.readyState === WebSocket.OPEN) {
          const buffer = await e.data.arrayBuffer();
          const base64 = arrayBufferToBase64(buffer);
          ws.current.send(JSON.stringify({ type: "chunk", data: base64 }));
        }
      };
      mediaRecorder.current.start(1000);
    } catch (err) {
      setErrorMsg('Failed to start recording');
      setStatus('error');
    }
  };

  const endCall = () => {
    if (status === 'active') {
      setStatus('analyzing');
      if (ws.current && ws.current.readyState === WebSocket.OPEN) {
        ws.current.send(JSON.stringify({ type: "end" }));
      }
      if (mediaRecorder.current && mediaRecorder.current.state === "recording") {
        mediaRecorder.current.stop();
      }
    }
  };

  const cleanup = () => {
    if (audioStream.current) {
      audioStream.current.getTracks().forEach(track => track.stop());
      audioStream.current = null;
    }
  };

  const handleUploadAnalysis = async () => {
    if (!phone) return setErrorMsg('Please enter the caller phone number');
    if (!uploadFile) return setErrorMsg('Please select an audio file');
    setUploading(true);
    setErrorMsg('');
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('user_id', currentUser.user_id);
      formData.append('caller_phone', phone);
      formData.append('audio', uploadFile);

      const res = await fetch(`${API_BASE}/upload-audio`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Analysis failed');
      setResult({ ...data, type: 'result' });
      setStatus('result');
    } catch (err) {
      setErrorMsg(err.message);
      setStatus('error');
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => { return () => cleanup(); }, []);

  const getAlertIcon = (lvl) => {
    if (lvl === 'safe') return '✅';
    if (lvl === 'warning') return '⚠️';
    return '🚨';
  };

  const resetForm = () => {
    setStatus('idle');
    setResult(null);
    setErrorMsg('');
    setUploadFile(null);
  };

  return (
    <section>
      <div className="page-header">
        <div className="page-title">Analyze Call</div>
        <div className="page-sub">Verify caller identity using AI voice analysis</div>
      </div>

      {/* Mode toggle */}
      <div className="card">
        <div className="card-title">🔍 Analysis Mode</div>
        <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
          <button
            className={`btn ${mode === 'live' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: 1, fontSize: '13px' }}
            onClick={() => { setMode('live'); resetForm(); }}
          >
            🎙️ Live Call (Real-time)
          </button>
          <button
            className={`btn ${mode === 'upload' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: 1, fontSize: '13px' }}
            onClick={() => { setMode('upload'); resetForm(); }}
          >
            📁 Upload Audio File
          </button>
        </div>

        <div className="form-group">
          <label>Caller Phone Number</label>
          <input
            type="text"
            placeholder="+91 98765 43210"
            style={{ maxWidth: '320px' }}
            value={phone}
            onChange={e => setPhone(e.target.value)}
            disabled={status === 'connecting' || status === 'active' || status === 'analyzing' || uploading}
          />
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px' }}>
            💡 Must match a number in your Contacts for voice matching to work
          </div>
        </div>

        {mode === 'upload' && (
          <div className="form-group">
            <label>Audio File</label>
            <div className="upload-zone" style={{ padding: '24px' }}>
              <input
                type="file"
                accept="audio/*"
                onChange={e => setUploadFile(e.target.files[0])}
              />
              <div className="up-icon">🎵</div>
              {uploadFile
                ? <p><strong style={{ color: 'var(--green)' }}>✅ {uploadFile.name}</strong></p>
                : <p><strong>Click to select</strong> audio file</p>
              }
              <p style={{ fontSize: '12px', marginTop: '4px' }}>WAV, MP3, M4A, OGG supported</p>
            </div>
          </div>
        )}

        {errorMsg && <div className="msg error show" style={{ marginTop: '10px' }}>{errorMsg}</div>}

        <div style={{ marginTop: '20px' }}>
          {mode === 'upload' ? (
            <button
              className="btn btn-primary"
              onClick={handleUploadAnalysis}
              disabled={uploading || !uploadFile || !phone}
              style={{ maxWidth: '300px' }}
            >
              {uploading ? <><span className="spinner"></span> Analyzing...</> : '🔍 Analyze Audio File'}
            </button>
          ) : (
            status === 'idle' || status === 'result' || status === 'error' ? (
              <button className="btn btn-primary" style={{ maxWidth: '220px' }} onClick={startCall}>🎙️ Start Live Analysis</button>
            ) : status === 'connecting' ? (
              <button className="btn btn-primary" disabled><span className="spinner"></span> Connecting...</button>
            ) : status === 'active' ? (
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#ff4444', animation: 'pulse 1.5s infinite', flexShrink: 0 }}></div>
                <span style={{ fontWeight: '600', color: '#ff4444', fontSize: '14px' }}>Recording Live Audio...</span>
                <button className="btn btn-danger" style={{ marginLeft: 'auto' }} onClick={endCall}>End & Analyze</button>
              </div>
            ) : status === 'analyzing' ? (
              <button className="btn btn-primary" disabled><span className="spinner"></span> AI Analyzing...</button>
            ) : null
          )}
        </div>
      </div>

      {result && (
        <div className={`result-panel show ${result.alert_level}`}>
          <div className="result-header">
            <div className="alert-icon">{getAlertIcon(result.alert_level)}</div>
            <div>
              <div className="alert-title">
                {result.alert_level === 'danger' ? 'Danger — High Fraud Risk' :
                 result.alert_level === 'warning' ? 'Warning — Suspicious Activity' : 'Safe — Voice Verified'}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>Caller: {result.caller_phone}</div>
            </div>
            <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
              <div style={{ fontFamily: 'Syne, sans-serif', fontSize: '28px', fontWeight: '800', color: result.alert_level === 'safe' ? 'var(--green)' : result.alert_level === 'warning' ? 'var(--amber)' : 'var(--coral)' }}>
                {Math.round(result.risk_score * 100)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>risk score</div>
            </div>
          </div>

          <div className="score-bars">
            <div className="score-row">
              <div className="score-label">Overall Risk</div>
              <div className="score-bar-track">
                <div className={`score-bar-fill ${result.alert_level}`} style={{ width: `${Math.round(result.risk_score * 100)}%` }}></div>
              </div>
              <div className="score-num">{Math.round(result.risk_score * 100)}%</div>
            </div>
            <div className="score-row">
              <div className="score-label">Voice Match</div>
              <div className="score-bar-track">
                <div className="score-bar-fill voice" style={{ width: `${Math.round(result.voice_score * 100)}%` }}></div>
              </div>
              <div className="score-num">{Math.round(result.voice_score * 100)}%</div>
            </div>
            <div className="score-row">
              <div className="score-label">Behavioural Risk</div>
              <div className="score-bar-track">
                <div className="score-bar-fill behav" style={{ width: `${Math.round(result.behavioral_risk * 100)}%` }}></div>
              </div>
              <div className="score-num">{Math.round(result.behavioral_risk * 100)}%</div>
            </div>
          </div>

          {/* Voice match interpretation */}
          <div style={{ marginBottom: '14px', padding: '10px 14px', background: 'rgba(255,255,255,0.03)', borderRadius: '10px', fontSize: '13px' }}>
            <span style={{ color: 'var(--text-muted)', marginRight: '8px' }}>Voice Analysis:</span>
            <VoiceScoreLabel score={result.voice_score} />
          </div>

          <div style={{ marginBottom: '14px' }}>
            <div style={{ fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--text-muted)', marginBottom: '8px' }}>Detected Signals</div>
            <ul className="signals-list">
              {result.signals && result.signals.length > 0 ? (
                result.signals.map((s, i) => <li key={i}>{s}</li>)
              ) : (
                <li>No suspicious signals detected.</li>
              )}
            </ul>
          </div>

          <div className="recommendation">{result.recommendation}</div>

          <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '11px', color: 'var(--text-muted)' }}>
              {result.latency_ms && `Latency: ${result.latency_ms}ms  ·  `}Call ID: {result.call_id}
            </div>
            <button className="btn btn-ghost" style={{ fontSize: '12px', padding: '6px 14px' }} onClick={resetForm}>
              Analyze Another
            </button>
          </div>
        </div>
      )}

      {result && result.alert_level !== 'safe' && (
        <div className="show auth-screen" id="alert-overlay" style={{ display: result.dismissPopup ? 'none' : 'flex', position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999, background: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center' }}>
          <div className={`alert-popup ${result.alert_level}`}>
            <div className="popup-icon">{result.alert_level === 'danger' ? '🚨' : '⚠️'}</div>
            <h2>{result.alert_level === 'danger' ? 'Suspicious Call Detected!' : 'Warning: Unusual Activity'}</h2>
            <p>{result.recommendation}</p>
            <button className="btn btn-danger" style={{ width: '100%' }} onClick={() => setResult({...result, dismissPopup: true})}>Dismiss</button>
          </div>
        </div>
      )}
    </section>
  );
}
