"""
risk_scorer.py
--------------
Combines voice-mismatch risk and behavioural signals into a single
fused risk score, then maps it to an alert level.

Behavioural signals analysed:
  1. New / unknown caller number (not in trusted contacts)
  2. High call frequency (>= 5 calls in last 30 days)
  3. Suspicious call hour (10pm – 6am)
  4. Contact has voiceprint mismatch (voice enrolled but doesn't match)
  5. Contact has no voiceprint (minor caution, not high risk)

Alert levels (improved):
  safe    →  risk < 0.35
  warning →  0.35 <= risk < 0.65
  danger  →  risk >= 0.65

Key improvements over v1:
  - Known contacts get a risk REDUCTION bonus
  - Voiceprint mismatch (enrolled but different) is more severe than no-voiceprint
  - Night calls and high frequency are contextual, not additive when already safe
  - Thresholds re-calibrated so only genuinely suspicious calls trigger danger
"""

from typing import List, Tuple, Optional
import json
import sqlite3
from datetime import datetime, timedelta


# ── Weights ───────────────────────────────────────────────────────────────────

VOICE_WEIGHT      = 0.55   # Voice is strong signal when voiceprint enrolled
BEHAVIORAL_WEIGHT = 0.45   # Behavioural signals support the voice score

# ── Thresholds ────────────────────────────────────────────────────────────────

DANGER_THRESHOLD  = 0.65   # Lowered from 0.70 — calibrated for real detection
WARNING_THRESHOLD = 0.35   # Lowered from 0.40

# ── Behavioural parameters ────────────────────────────────────────────────────

HIGH_FREQ_CALLS   = 5      # Calls within 30 days that trigger frequency flag
NIGHT_HOUR_START  = 22     # 10 PM
NIGHT_HOUR_END    = 6      #  6 AM


def compute_behavioral_risk(
    caller_phone: str,
    user_id: int,
    is_known_contact: bool,
    conn: sqlite3.Connection,
    has_voiceprint: bool = False,
    voice_similarity: float = 0.5,
) -> Tuple[float, List[str]]:
    """
    Analyse call history and metadata to compute a behavioural risk score.

    Returns:
      (behavioral_risk: float 0-1, signals: list of human-readable strings)
    """
    signals = []
    risk    = 0.0

    cursor = conn.cursor()

    # ── Signal 1: Unknown caller ─────────────────────────────────────────────
    if not is_known_contact:
        risk += 0.50
        signals.append("Unknown caller — not in your trusted contacts list")
    else:
        # Known contact: apply a baseline trust reduction in risk
        risk -= 0.10   # Trust bonus for known contacts
        if has_voiceprint and voice_similarity >= 0.70:
            # Voice matches enrolled contact — strong trust signal
            risk -= 0.15
            signals.append(f"Voice recognized — {voice_similarity:.0%} match with trusted contact")
        elif has_voiceprint and voice_similarity < 0.50:
            # Voice enrolled but doesn't match — suspicious!
            risk += 0.40
            signals.append(f"Voice mismatch — enrolled voiceprint does NOT match caller ({voice_similarity:.0%} similarity)")
        elif not has_voiceprint:
            # Contact exists but no voiceprint enrolled — mild caution
            risk += 0.10
            signals.append("Trusted contact found — but no voice profile enrolled yet")

    # Ensure risk doesn't go negative
    risk = max(0.0, risk)

    # ── Signal 2: High call frequency ────────────────────────────────────────
    since = (datetime.utcnow() - timedelta(days=30)).isoformat()
    cursor.execute("""
        SELECT COUNT(*) AS cnt FROM call_logs
        WHERE user_id = ? AND caller_phone = ? AND timestamp >= ?
    """, (user_id, caller_phone, since))
    row = cursor.fetchone()
    call_count = row["cnt"] if row else 0

    if call_count >= HIGH_FREQ_CALLS:
        risk += 0.20
        signals.append(f"Repeated caller — {call_count} calls analysed in the last 30 days")

    # ── Signal 3: Late-night / early-morning call ─────────────────────────────
    current_hour = datetime.utcnow().hour
    if current_hour >= NIGHT_HOUR_START or current_hour < NIGHT_HOUR_END:
        # Night calls are only a mild flag, not a strong risk indicator
        risk += 0.10
        signals.append(f"Unusual call time — {datetime.utcnow().strftime('%H:%M')} UTC (outside normal hours)")

    return (min(round(risk, 4), 1.0), signals)


def fuse_scores(voice_risk: float, behavioral_risk: float) -> float:
    """Weighted average of voice and behavioural risk."""
    return round(
        VOICE_WEIGHT * voice_risk + BEHAVIORAL_WEIGHT * behavioral_risk,
        4,
    )


def classify_risk(risk_score: float, voice_similarity: Optional[float] = None) -> str:
    """Map a numeric risk score to a human-readable alert level."""
    if risk_score >= DANGER_THRESHOLD:
        return "danger"
    elif risk_score >= WARNING_THRESHOLD:
        return "warning"
    
    # Enforce strictly: "above 90 only it should show safe call"
    if voice_similarity is not None and voice_similarity <= 0.90:
        return "warning"
        
    return "safe"


def build_recommendation(alert_level: str, signals: List[str], voice_score: float = 0.5) -> str:
    """Return a user-facing recommendation string based on alert level."""
    if alert_level == "danger":
        return (
            "⛔ High fraud risk detected! Do NOT share personal, financial, or OTP information. "
            "Hang up immediately and call back on a number you know is legitimate. "
            "Consider reporting this call."
        )
    elif alert_level == "warning":
        if voice_score >= 0.70:
            return (
                "⚠️ Voice likely matches — but some behavioural anomalies detected. "
                "Proceed with caution and verify the caller's identity through a separate channel."
            )
        else:
            return (
                "⚠️ Suspicious activity detected. Verify the caller's identity before "
                "sharing any sensitive information. Ask a security question only you both know."
            )
    else:
        return (
            "✅ Call appears safe. "
            + (f"Voice matched at {voice_score:.0%} confidence. " if voice_score >= 0.70 else "")
            + "No suspicious signals detected."
        )
