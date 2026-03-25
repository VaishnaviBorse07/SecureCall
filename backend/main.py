"""
main.py
-------
FastAPI application entry point — SecureCall API v2.

Run with:
    uvicorn main:app --reload

Endpoints:
    POST   /signup
    POST   /login
    POST   /upload-audio
    POST   /enroll-voice        NEW — enrol a trusted contact's voiceprint
    GET    /call-history
    POST   /add-contact
    GET    /contacts
    WS     /analyze-stream
"""

import json
import time
import hashlib
from typing import Optional

import bcrypt
from fastapi import (
    FastAPI, HTTPException, UploadFile, File, Form,
    WebSocket, WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware

from database      import init_db, get_connection
from models        import (
    SignupRequest, LoginRequest, AuthResponse,
    AddContactRequest, ContactResponse,
    AnalysisResult, CallLogEntry,
)
from feature_extractor import extract_features
from voice_matcher     import find_best_match, match_against_contact
from risk_scorer       import (
    compute_behavioral_risk, fuse_scores,
    classify_risk, build_recommendation,
)


# ── App setup ─────────────────────────────────────────────────────────────────

app = FastAPI(
    title       = "SecureCall API",
    description = "AI-based detection of fake calls from trusted contacts.",
    version     = "2.0.0",
)

# Allow the frontend (served separately) to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins     = ["*"],   # Restrict this in production
    allow_credentials = True,
    allow_methods     = ["*"],
    allow_headers     = ["*"],
)

# Initialise DB tables on startup
@app.on_event("startup")
def startup():
    init_db()


# ── Helper ────────────────────────────────────────────────────────────────────

def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


# ── POST /signup ──────────────────────────────────────────────────────────────

@app.post("/signup", response_model=AuthResponse)
def signup(body: SignupRequest):
    """Register a new user account."""
    conn   = get_connection()
    cursor = conn.cursor()

    # Check if username already exists
    cursor.execute("SELECT id FROM users WHERE username = ?", (body.username,))
    if cursor.fetchone():
        conn.close()
        raise HTTPException(status_code=409, detail="Username already taken.")

    hashed = hash_password(body.password)
    cursor.execute(
        "INSERT INTO users (username, password) VALUES (?, ?)",
        (body.username, hashed),
    )
    conn.commit()
    user_id = cursor.lastrowid
    conn.close()

    return AuthResponse(
        message  = "Account created successfully.",
        user_id  = user_id,
        username = body.username,
    )


# ── POST /login ───────────────────────────────────────────────────────────────

@app.post("/login", response_model=AuthResponse)
def login(body: LoginRequest):
    """Authenticate an existing user."""
    conn   = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        "SELECT id, username, password FROM users WHERE username = ?",
        (body.username,),
    )
    user = cursor.fetchone()
    conn.close()

    if not user or not verify_password(body.password, user["password"]):
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    return AuthResponse(
        message  = "Login successful.",
        user_id  = user["id"],
        username = user["username"],
    )


# ── POST /add-contact ─────────────────────────────────────────────────────────

@app.post("/add-contact")
def add_contact(body: AddContactRequest):
    """Add a new trusted contact for a user."""
    conn   = get_connection()
    cursor = conn.cursor()

    # Verify user exists
    cursor.execute("SELECT id FROM users WHERE id = ?", (body.user_id,))
    if not cursor.fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="User not found.")

    cursor.execute(
        "INSERT INTO trusted_contacts (user_id, name, phone) VALUES (?, ?, ?)",
        (body.user_id, body.name, body.phone),
    )
    conn.commit()
    contact_id = cursor.lastrowid
    conn.close()

    return {"message": "Contact added.", "contact_id": contact_id}


# ── GET /contacts ─────────────────────────────────────────────────────────────

@app.get("/contacts")
def get_contacts(user_id: int):
    """Retrieve all trusted contacts for a user."""
    conn   = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        "SELECT id, name, phone, embedding, created_at "
        "FROM trusted_contacts WHERE user_id = ?",
        (user_id,),
    )
    rows = cursor.fetchall()
    conn.close()

    return [
        {
            "id":             r["id"],
            "name":           r["name"],
            "phone":          r["phone"],
            "has_voiceprint": bool(r["embedding"]),
            "created_at":     r["created_at"],
        }
        for r in rows
    ]


# ── POST /enroll-voice ────────────────────────────────────────────────────────

@app.post("/enroll-voice")
async def enroll_voice(
    user_id:    int        = Form(...),
    contact_id: int        = Form(...),
    audio:      UploadFile = File(...),
):
    """
    Enrol a voiceprint for a trusted contact.

    The caller uploads a short audio clip of the trusted contact's voice.
    The system extracts a voice embedding and stores it in the DB.
    Future calls from this contact will be compared against this embedding.
    """
    conn   = get_connection()
    cursor = conn.cursor()

    # Verify contact belongs to user
    cursor.execute(
        "SELECT id, name FROM trusted_contacts WHERE id = ? AND user_id = ?",
        (contact_id, user_id),
    )
    contact = cursor.fetchone()
    if not contact:
        conn.close()
        raise HTTPException(status_code=404, detail="Contact not found.")

    # Extract voice features from audio
    audio_bytes = await audio.read()
    try:
        features = extract_features(audio_bytes)
    except Exception as e:
        conn.close()
        raise HTTPException(status_code=400, detail=f"Audio processing failed: {e}")

    # Store the embedding
    embedding_json = json.dumps(features["embedding"])
    cursor.execute(
        "UPDATE trusted_contacts SET embedding = ? WHERE id = ?",
        (embedding_json, contact_id),
    )
    conn.commit()
    conn.close()

    return {
        "message":    f"Voice profile enrolled for '{contact['name']}'.",
        "contact_id": contact_id,
        "embedding_dims": len(features["embedding"]),
    }


# ── POST /upload-audio ────────────────────────────────────────────────────────

@app.post("/upload-audio", response_model=AnalysisResult)
async def upload_audio(
    user_id:      int        = Form(...),
    caller_phone: str        = Form(...),
    audio:        UploadFile = File(...),
):
    """
    Accept an audio file, run voice analysis and risk scoring.

    Steps:
      1. Extract MFCC, pitch, embedding from audio
      2. Find best matching trusted contact
      3. Compute behavioural risk (using voice match as context)
      4. Fuse scores → alert level
      5. Persist call log to DB
      6. Return result
    """
    t_start = time.time()

    # ── 1. Read & analyse audio ───────────────────────────────────────────────
    audio_bytes = await audio.read()
    try:
        features = extract_features(audio_bytes)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Audio processing failed: {e}")

    incoming_embedding = features["embedding"]

    # ── 2. Fetch all trusted contacts and find best voice match ───────────────
    conn   = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        "SELECT id, name, phone, embedding FROM trusted_contacts WHERE user_id = ?",
        (user_id,),
    )
    contacts = cursor.fetchall()
    contacts_list = [dict(c) for c in contacts]

    # Check if caller is a known contact (by phone number)
    cursor.execute(
        "SELECT id, name, embedding FROM trusted_contacts WHERE user_id = ? AND phone = ?",
        (user_id, caller_phone),
    )
    phone_match = cursor.fetchone()
    is_known = phone_match is not None
    has_voiceprint = bool(phone_match["embedding"]) if phone_match else False

    best_contact, similarity, voice_risk = find_best_match(
        incoming_embedding, contacts_list
    )

    # ── 3. Behavioural risk ───────────────────────────────────────────────────
    behavioral_risk, signals = compute_behavioral_risk(
        caller_phone, user_id, is_known, conn,
        has_voiceprint=has_voiceprint,
        voice_similarity=similarity,
    )

    # Add voice mismatch signal if enrolled voiceprint doesn't match
    if has_voiceprint and similarity < 0.50:
        if not any("mismatch" in s.lower() for s in signals):
            signals.insert(0, f"⚠️ Voice mismatch! Enrolled voiceprint similarity: {similarity:.0%}")
    elif has_voiceprint and similarity >= 0.70:
        if not any("recognized" in s.lower() or "match" in s.lower() for s in signals):
            signals.insert(0, f"✅ Voice recognized — {similarity:.0%} match with trusted contact")

    # ── 4. Fuse → classify ────────────────────────────────────────────────────
    risk_score  = fuse_scores(voice_risk, behavioral_risk)
    
    # We pass similarity if we have a voiceprint to enforce the >90% safe rule
    pass_sim = similarity if has_voiceprint else None
    alert_level = classify_risk(risk_score, pass_sim)
    rec         = build_recommendation(alert_level, signals, similarity)

    # ── 5. Persist log ────────────────────────────────────────────────────────
    contact_id = best_contact["id"] if best_contact else (phone_match["id"] if phone_match else None)

    cursor.execute("""
        INSERT INTO call_logs
            (user_id, caller_phone, contact_id, voice_score, behavioral_risk,
             risk_score, alert_level, signals)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        user_id, caller_phone, contact_id,
        round(similarity, 4), behavioral_risk,
        risk_score, alert_level,
        json.dumps(signals),
    ))
    conn.commit()
    call_id = cursor.lastrowid
    conn.close()

    latency_ms = int((time.time() - t_start) * 1000)

    return AnalysisResult(
        call_id         = call_id,
        caller_phone    = caller_phone,
        voice_score     = round(similarity, 4),
        behavioral_risk = behavioral_risk,
        risk_score      = risk_score,
        alert_level     = alert_level,
        signals         = signals,
        recommendation  = rec,
        latency_ms      = latency_ms,
    )


# ── GET /call-history ─────────────────────────────────────────────────────────

@app.get("/call-history")
def call_history(user_id: int, limit: int = 50):
    """Return recent call logs for a user, newest first."""
    conn   = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT id, caller_phone, risk_score, alert_level, signals, timestamp
        FROM call_logs
        WHERE user_id = ?
        ORDER BY timestamp DESC
        LIMIT ?
    """, (user_id, limit))

    rows = cursor.fetchall()
    conn.close()

    return [
        {
            "id":           r["id"],
            "caller_phone": r["caller_phone"],
            "risk_score":   r["risk_score"],
            "alert_level":  r["alert_level"],
            "signals":      json.loads(r["signals"]) if r["signals"] else [],
            "timestamp":    r["timestamp"],
        }
        for r in rows
    ]


# ── WebSocket /analyze-stream ─────────────────────────────────────────────────

@app.websocket("/analyze-stream")
async def analyze_stream(ws: WebSocket):
    """
    Real-time audio streaming endpoint.

    Protocol (client → server JSON):
      { "type": "init",  "user_id": 1, "caller_phone": "+91..." }
      { "type": "chunk", "data": "<base64 PCM bytes>" }
      { "type": "end" }

    Server responds with the AnalysisResult JSON on "end".
    """
    await ws.accept()

    user_id      = None
    caller_phone = None
    audio_chunks = []   # collect raw bytes

    try:
        while True:
            msg = await ws.receive_json()

            if msg["type"] == "init":
                user_id      = msg["user_id"]
                caller_phone = msg["caller_phone"]
                await ws.send_json({"status": "ready"})

            elif msg["type"] == "chunk":
                import base64
                chunk = base64.b64decode(msg["data"])
                audio_chunks.append(chunk)
                await ws.send_json({"status": "received", "chunks": len(audio_chunks)})

            elif msg["type"] == "end":
                if not audio_chunks or user_id is None:
                    await ws.send_json({"error": "No audio or user_id received."})
                    break

                audio_bytes = b"".join(audio_chunks)

                try:
                    features = extract_features(audio_bytes)
                except Exception as e:
                    await ws.send_json({"error": f"Feature extraction failed: {e}"})
                    break

                # Reuse the same analysis logic as /upload-audio
                conn      = get_connection()
                cursor    = conn.cursor()

                cursor.execute(
                    "SELECT id, name, phone, embedding FROM trusted_contacts WHERE user_id = ?",
                    (user_id,),
                )
                contacts = [dict(c) for c in cursor.fetchall()]

                # Check phone-based match
                phone_match = next((c for c in contacts if c["phone"] == caller_phone), None)
                is_known       = phone_match is not None
                has_voiceprint = bool(phone_match.get("embedding")) if phone_match else False

                best_contact, similarity, voice_risk = find_best_match(
                    features["embedding"], contacts
                )

                behavioral_risk, signals = compute_behavioral_risk(
                    caller_phone, user_id, is_known, conn,
                    has_voiceprint=has_voiceprint,
                    voice_similarity=similarity,
                )

                if has_voiceprint and similarity < 0.50:
                    if not any("mismatch" in s.lower() for s in signals):
                        signals.insert(0, f"⚠️ Voice mismatch! Similarity: {similarity:.0%}")
                elif has_voiceprint and similarity >= 0.70:
                    if not any("recognized" in s.lower() or "match" in s.lower() for s in signals):
                        signals.insert(0, f"✅ Voice recognized — {similarity:.0%} match")

                risk_score  = fuse_scores(voice_risk, behavioral_risk)
                pass_sim = similarity if has_voiceprint else None
                alert_level = classify_risk(risk_score, pass_sim)
                rec         = build_recommendation(alert_level, signals, similarity)

                contact_id = best_contact["id"] if best_contact else (phone_match["id"] if phone_match else None)
                cursor.execute("""
                    INSERT INTO call_logs
                        (user_id, caller_phone, contact_id, voice_score,
                         behavioral_risk, risk_score, alert_level, signals)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    user_id, caller_phone, contact_id,
                    round(similarity, 4), behavioral_risk,
                    risk_score, alert_level, json.dumps(signals),
                ))
                conn.commit()
                call_id = cursor.lastrowid
                conn.close()

                await ws.send_json({
                    "type":           "result",
                    "call_id":        call_id,
                    "caller_phone":   caller_phone,
                    "voice_score":    round(similarity, 4),
                    "behavioral_risk": behavioral_risk,
                    "risk_score":     risk_score,
                    "alert_level":    alert_level,
                    "signals":        signals,
                    "recommendation": rec,
                })
                break

    except WebSocketDisconnect:
        pass
