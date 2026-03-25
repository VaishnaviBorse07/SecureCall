import { useEffect, useState, useRef } from 'react';
import { useAuth, API_BASE } from '../context/AuthContext';

export default function Contacts() {
  const { currentUser } = useAuth();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState({ text: '', type: '' });
  
  // Enrollment modal state
  const [enrollModal, setEnrollModal] = useState(null); // contact object or null
  const [enrollFile, setEnrollFile] = useState(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollMsg, setEnrollMsg] = useState({ text: '', type: '' });
  const fileRef = useRef();

  const fetchContacts = async () => {
    try {
      const res = await fetch(`${API_BASE}/contacts?user_id=${currentUser.user_id}`);
      const data = await res.json();
      setContacts(data);
    } catch (err) {
      setMsg({ text: `Failed to load contacts: ${err.message}`, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContacts();
  }, [currentUser]);

  const handleAdd = async () => {
    if (!name.trim() || !phone.trim()) {
      return setMsg({ text: "Please fill in both name and phone.", type: "error" });
    }
    setMsg({ text: '', type: '' });
    try {
      const res = await fetch(`${API_BASE}/add-contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: currentUser.user_id, name: name.trim(), phone: phone.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to add contact");
      
      setMsg({ text: `Contact "${name}" added. Now enroll their voice profile!`, type: 'success' });
      setName('');
      setPhone('');
      fetchContacts();
    } catch (err) {
      setMsg({ text: err.message, type: 'error' });
    }
  };

  const openEnrollModal = (contact) => {
    setEnrollModal(contact);
    setEnrollFile(null);
    setEnrollMsg({ text: '', type: '' });
  };

  const handleEnroll = async () => {
    if (!enrollFile) return setEnrollMsg({ text: 'Please select an audio file first.', type: 'error' });
    setEnrolling(true);
    setEnrollMsg({ text: '', type: '' });

    try {
      const formData = new FormData();
      formData.append('user_id', currentUser.user_id);
      formData.append('contact_id', enrollModal.id);
      formData.append('audio', enrollFile);

      const res = await fetch(`${API_BASE}/enroll-voice`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Enrollment failed');

      setEnrollMsg({ text: `✅ Voice profile enrolled for "${enrollModal.name}"! Call matching is now active.`, type: 'success' });
      setEnrollFile(null);
      fetchContacts();
      setTimeout(() => setEnrollModal(null), 2000);
    } catch (err) {
      setEnrollMsg({ text: err.message, type: 'error' });
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <section>
      <div className="page-header">
        <div className="page-title">Trusted Contacts</div>
        <div className="page-sub">Add people you trust and enroll their voice profile for AI verification</div>
      </div>

      <div className="card">
        <div className="card-title">➕ Add New Trusted Contact</div>
        {msg.text && <div className={`msg ${msg.type} show`}>{msg.text}</div>}
        
        <div className="add-form">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Name</label>
            <input type="text" placeholder="e.g. Mum" value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Phone Number</label>
            <input type="text" placeholder="+91 98765 43210" value={phone} onChange={e => setPhone(e.target.value)} />
          </div>
          <button className="btn btn-primary" style={{ whiteSpace: 'nowrap' }} onClick={handleAdd}>Add Contact</button>
        </div>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '10px' }}>
          💡 After adding a contact, click <strong style={{ color: 'var(--amber)' }}>Enroll Voice</strong> to upload a voice sample — this enables real AI voice matching for their calls.
        </p>
      </div>

      {/* How it works banner */}
      <div style={{ background: 'rgba(0,201,167,0.06)', border: '1px solid rgba(0,201,167,0.2)', borderRadius: '14px', padding: '16px 20px', marginBottom: '20px', display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
        <span style={{ fontSize: '24px' }}>🤖</span>
        <div>
          <div style={{ fontWeight: '600', color: 'var(--teal)', marginBottom: '4px' }}>How SecureCall AI works</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.6' }}>
            When a call comes in, SecureCall compares the caller's voice against enrolled voiceprints. 
            A <strong style={{ color: 'var(--green)' }}>match</strong> = safe, a <strong style={{ color: 'var(--coral)' }}>mismatch</strong> = potential fraud. 
            Enroll voice samples below to activate this protection.
          </div>
        </div>
      </div>

      <div className="contacts-grid">
        {loading ? (
          <div style={{ padding: '20px' }}>Loading contacts...</div>
        ) : contacts.length === 0 ? (
          <div className="empty-state" style={{ gridColumn: '1/-1' }}>
            <div className="empty-icon">👥</div>
            <p>No contacts yet. Add one above.</p>
          </div>
        ) : (
          contacts.map(c => (
            <div className="contact-card" key={c.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div className="contact-avatar">{c.name.charAt(0).toUpperCase()}</div>
                <div className="contact-info">
                  <div className="contact-name">{c.name}</div>
                  <div className="contact-phone">{c.phone}</div>
                  <div className={`voiceprint-tag ${c.has_voiceprint ? "enrolled" : "pending"}`}>
                    {c.has_voiceprint ? "✅ Voice enrolled" : "⏳ No voice profile"}
                  </div>
                </div>
              </div>
              <button
                className={`btn ${c.has_voiceprint ? 'btn-ghost' : 'btn-primary'}`}
                style={{ width: '100%', fontSize: '12px', padding: '8px 14px' }}
                onClick={() => openEnrollModal(c)}
              >
                {c.has_voiceprint ? '🔄 Re-enroll Voice' : '🎙️ Enroll Voice Profile'}
              </button>
            </div>
          ))
        )}
      </div>

      {/* Voice Enrollment Modal */}
      {enrollModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={e => e.target === e.currentTarget && setEnrollModal(null)}>
          <div style={{ background: 'var(--navy-mid)', border: '1px solid var(--border)', borderRadius: '20px', padding: '32px', maxWidth: '460px', width: '90%', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div>
                <div style={{ fontFamily: 'Syne, sans-serif', fontSize: '18px', fontWeight: '700' }}>🎙️ Enroll Voice Profile</div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>For: <strong style={{ color: 'var(--amber)' }}>{enrollModal.name}</strong> ({enrollModal.phone})</div>
              </div>
              <button onClick={() => setEnrollModal(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '20px' }}>✕</button>
            </div>

            <div style={{ background: 'rgba(245,166,35,0.06)', border: '1px dashed rgba(245,166,35,0.3)', borderRadius: '12px', padding: '16px', marginBottom: '16px', fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.7' }}>
              <strong style={{ color: 'var(--amber)' }}>Tips for best results:</strong><br />
              • Use a clear audio recording of {enrollModal.name} speaking<br />
              • At least 5–10 seconds of clear speech (no background noise)<br />
              • WAV or MP3 format recommended<br />
              • This will be used to verify future calls from their number
            </div>

            {enrollMsg.text && <div className={`msg ${enrollMsg.type} show`} style={{ marginBottom: '12px' }}>{enrollMsg.text}</div>}

            <div className="upload-zone" style={{ marginBottom: '16px' }} onClick={() => fileRef.current?.click()}>
              <input ref={fileRef} type="file" accept="audio/*" style={{ display: 'none' }} onChange={e => setEnrollFile(e.target.files[0])} />
              <div className="up-icon">🎵</div>
              <p>{enrollFile ? <strong style={{ color: 'var(--green)' }}>✅ {enrollFile.name}</strong> : <><strong>Click to select</strong> or drag audio file here</>}</p>
              <p style={{ fontSize: '12px', marginTop: '6px' }}>WAV, MP3, M4A, OGG supported</p>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setEnrollModal(null)}>Cancel</button>
              <button className="btn btn-primary" style={{ flex: 2 }} onClick={handleEnroll} disabled={enrolling || !enrollFile}>
                {enrolling ? <><span className="spinner"></span> Enrolling...</> : '🎙️ Enroll Voiceprint'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
