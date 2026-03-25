"""
voice_matcher.py
----------------
Compares an incoming voice embedding against stored embeddings of
trusted contacts and returns a similarity score.

Score interpretation:
  >= 0.85  →  strong match — very likely the same speaker (safe)
  0.70–0.85 → good match — probably same speaker (safe/low risk)
  0.50–0.70 → uncertain — may or may not be same speaker (medium risk)
  < 0.50   →  poor match — likely different speaker (high risk)

When no voiceprint is enrolled for any contact, we return a NEUTRAL
risk (0.50) rather than maximum risk, since absence of a voiceprint
is NOT evidence of fraud — it just means we cannot verify.
"""

import numpy as np
import json
from typing import Optional, List, Tuple


# ── Threshold constants ───────────────────────────────────────────────────────

STRONG_MATCH   = 0.85   # Very likely same speaker
GOOD_MATCH     = 0.70   # Probably same speaker
UNCERTAIN_LOW  = 0.50   # Below this = likely different speaker

# Risk when we genuinely cannot compare (no voiceprint enrolled in system)
NO_VOICEPRINT_RISK = 0.45   # Neutral-ish — "unknown, not suspicious by itself"


def cosine_similarity(vec_a: List[float], vec_b: List[float]) -> float:
    """
    Compute cosine similarity between two embedding vectors.

    Returns a value in [-1, 1]; 1 = identical, 0 = orthogonal, -1 = opposite.
    Since embeddings are L2-normalised this is equivalent to dot product.
    """
    a = np.array(vec_a, dtype=np.float32)
    b = np.array(vec_b, dtype=np.float32)

    norm_a = np.linalg.norm(a)
    norm_b = np.linalg.norm(b)

    if norm_a == 0 or norm_b == 0:
        return 0.0   # Cannot compare zero vectors

    return float(np.dot(a, b) / (norm_a * norm_b))


def voice_risk_from_similarity(similarity: float) -> float:
    """
    Convert a cosine similarity score to a voice-risk score in [0, 1].

    Uses a tiered approach:
      similarity >= 0.85  →  risk ~0.05  (strong match, very safe)
      similarity >= 0.70  →  risk ~0.20  (good match, low risk)
      similarity >= 0.50  →  risk ~0.55  (uncertain)
      similarity <  0.50  →  risk ~0.80+ (poor match, high risk)
    """
    # Clip to [0, 1] range
    similarity = max(0.0, min(1.0, similarity))

    if similarity >= STRONG_MATCH:
        # Strong match: minimal risk
        return round(0.05 + (1.0 - similarity) * 0.5, 4)
    elif similarity >= GOOD_MATCH:
        # Good match: low risk, scales from 0.05 to 0.30
        t = (similarity - GOOD_MATCH) / (STRONG_MATCH - GOOD_MATCH)
        return round(0.30 - t * 0.25, 4)
    elif similarity >= UNCERTAIN_LOW:
        # Uncertain zone: medium risk
        t = (similarity - UNCERTAIN_LOW) / (GOOD_MATCH - UNCERTAIN_LOW)
        return round(0.65 - t * 0.35, 4)
    else:
        # Poor match: high risk, scales from 0.65 to 0.95
        t = similarity / UNCERTAIN_LOW
        return round(0.95 - t * 0.30, 4)


def match_against_contact(
    incoming_embedding: List[float],
    stored_embedding_json: Optional[str],
) -> Tuple[float, float]:
    """
    Compare the incoming embedding against a stored trusted-contact embedding.

    Returns:
      (similarity, voice_risk)
      If the contact has no stored voiceprint, returns (0.5, NO_VOICEPRINT_RISK)
      — neutral risk, since absence of voiceprint is not evidence of fraud.
    """
    if not stored_embedding_json:
        # No voiceprint enrolled for this contact — neutral uncertainty, not max risk
        return (0.5, NO_VOICEPRINT_RISK)

    stored     = json.loads(stored_embedding_json)
    similarity = cosine_similarity(incoming_embedding, stored)
    voice_risk = voice_risk_from_similarity(similarity)
    return (similarity, voice_risk)


def find_best_match(
    incoming_embedding: List[float],
    contacts: List[dict],            # list of trusted_contacts rows
) -> Tuple[Optional[dict], float, float]:
    """
    Search all trusted contacts for the best voice match.

    Returns:
      (best_contact_row | None, best_similarity, best_voice_risk)

    Logic:
    - If contacts have voiceprints: compare and find best match
    - If NO contacts have voiceprints: return neutral risk (0.45)
    - If no contacts at all: return unknown-caller risk (0.70)
    """
    if not contacts:
        # Completely unknown caller — no contacts in system
        return (None, 0.0, 0.70)

    best_contact    = None
    best_similarity = -1.0
    best_risk       = None
    has_any_voiceprint = False

    for contact in contacts:
        emb_json = contact.get("embedding")
        if not emb_json:
            continue
        has_any_voiceprint = True
        sim, risk = match_against_contact(incoming_embedding, emb_json)
        if sim > best_similarity:
            best_similarity = sim
            best_risk       = risk
            best_contact    = contact

    if not has_any_voiceprint:
        # Contacts exist but none has a voiceprint enrolled
        # Return the first contact as "match" (phone matched), but neutral risk
        return (contacts[0] if contacts else None, 0.5, NO_VOICEPRINT_RISK)

    # Clamp similarity to [0, 1] for display
    display_similarity = max(0.0, best_similarity)
    return (best_contact, display_similarity, best_risk)
