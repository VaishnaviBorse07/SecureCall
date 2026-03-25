"""
models.py
---------
Pydantic models (schemas) used by FastAPI for request validation
and response serialisation.
"""

from pydantic import BaseModel
from typing import Optional, List


# ── Auth ────────────────────────────────────────────────────────────────────

class SignupRequest(BaseModel):
    username: str
    password: str


class LoginRequest(BaseModel):
    username: str
    password: str


class AuthResponse(BaseModel):
    message: str
    user_id: int
    username: str


# ── Contacts ─────────────────────────────────────────────────────────────────

class AddContactRequest(BaseModel):
    user_id: int
    name: str
    phone: str


class ContactResponse(BaseModel):
    id: int
    name: str
    phone: str
    has_voiceprint: bool
    created_at: str


# ── Audio / Analysis ─────────────────────────────────────────────────────────

class AnalysisResult(BaseModel):
    call_id: int
    caller_phone: str
    voice_score: float          # cosine similarity to trusted contact (0-1)
    behavioral_risk: float      # 0-1
    risk_score: float           # final fused score (0-1)
    alert_level: str            # safe | warning | danger
    signals: List[str]          # human-readable anomaly descriptions
    recommendation: str
    latency_ms: int


# ── Call history ─────────────────────────────────────────────────────────────

class CallLogEntry(BaseModel):
    id: int
    caller_phone: str
    risk_score: float
    alert_level: str
    signals: List[str]
    timestamp: str
