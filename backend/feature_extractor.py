"""
feature_extractor.py
--------------------
Extracts audio features from an uploaded WAV/audio file.

Features extracted:
  - MFCC  (40 coefficients) — captures the tonal texture of speech
  - Pitch (fundamental frequency via yin algorithm)
  - Spectral centroid
  - Zero-crossing rate
  - Chroma features

Generates a 192-dim voice embedding deterministically from the actual
acoustic features — same speaker = similar embedding, different speaker
= dissimilar embedding.
"""

import numpy as np
import librosa
import io
import json
import hashlib
from typing import List, Tuple


# ── Configuration ─────────────────────────────────────────────────────────────

SAMPLE_RATE   = 16_000   # 16 kHz mono is standard for speech models
N_MFCC        = 40       # MFCC coefficients
EMBED_DIM     = 192      # Matches ECAPA-TDNN output dimension
FRAME_SECONDS = 5.0      # Analyse up to 5 seconds for better speaker ID

# A fixed random projection matrix — same for every call, so embeddings are comparable
np.random.seed(42)
# Using 86 dims now since we drop mfcc[0] and mfcc_std[0] (40-1 + 40-1 + 4 + 4 = 86)
_FIXED_PROJ = (np.random.randn(86, EMBED_DIM) / np.sqrt(86)).astype(np.float32)


# ── Public API ────────────────────────────────────────────────────────────────

def extract_features(audio_bytes: bytes) -> dict:
    """
    Load audio from raw bytes and return a dict with:
      mfcc_mean, mfcc_std  – shape (N_MFCC,) each
      pitch_mean           – scalar Hz
      spectral_centroid    – scalar Hz
      zcr_mean             – zero crossing rate
      embedding            – list of EMBED_DIM floats
    """
    # Load into numpy array regardless of source format
    y, sr = librosa.load(io.BytesIO(audio_bytes), sr=SAMPLE_RATE, mono=True)

    # Clip to FRAME_SECONDS to keep latency predictable
    max_samples = int(FRAME_SECONDS * SAMPLE_RATE)
    y = y[:max_samples]

    # Pad with silence if audio is too short (< 0.5s)
    min_samples = int(0.5 * SAMPLE_RATE)
    if len(y) < min_samples:
        y = np.pad(y, (0, min_samples - len(y)))

    # ── MFCC ────────────────────────────────────────────────────────────────
    mfcc        = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=N_MFCC)
    mfcc_mean   = np.mean(mfcc, axis=1)          # (N_MFCC,)
    mfcc_std    = np.std(mfcc, axis=1)           # (N_MFCC,)

    # ── Pitch (YIN algorithm) ────────────────────────────────────────────────
    f0 = librosa.yin(y, fmin=60, fmax=400, sr=sr)
    voiced_f0   = f0[f0 > 60]  # filter out unvoiced frames
    pitch_mean  = float(np.mean(voiced_f0)) if len(voiced_f0) > 0 else 0.0
    pitch_std   = float(np.std(voiced_f0))  if len(voiced_f0) > 0 else 0.0

    # ── Spectral centroid ────────────────────────────────────────────────────
    centroid    = librosa.feature.spectral_centroid(y=y, sr=sr)
    spec_c      = float(np.mean(centroid))

    # ── Zero-crossing rate ────────────────────────────────────────────────────
    zcr         = librosa.feature.zero_crossing_rate(y)
    zcr_mean    = float(np.mean(zcr))

    # ── Voice embedding ──────────────────────────────────────────────────────
    embedding   = generate_embedding(mfcc_mean, mfcc_std, pitch_mean, pitch_std, spec_c, zcr_mean)

    return {
        "mfcc_mean":          mfcc_mean.tolist(),
        "mfcc_std":           mfcc_std.tolist(),
        "pitch_mean":         pitch_mean,
        "pitch_std":          pitch_std,
        "spectral_centroid":  spec_c,
        "zcr_mean":           zcr_mean,
        "embedding":          embedding,
    }


def generate_embedding(
    mfcc_mean:  np.ndarray,
    mfcc_std:   np.ndarray,
    pitch:      float,
    pitch_std:  float,
    centroid:   float,
    zcr:        float,
) -> List[float]:
    """
    Build a 192-dim embedding from acoustic features using a FIXED
    random projection matrix (seeded with 42). Because the same matrix
    is used for every call, embeddings produced from the same speaker
    will be similar, and embeddings from different speakers will differ.

    This is a deterministic linear encoder — it is NOT random per call.
    """
    # Normalize features to make them comparable across recordings
    # MFCC mean ~ [-50, 50], std ~ [0, 30]
    # pitch ~ [60, 400] Hz
    norm_pitch   = pitch / 300.0
    norm_pitch_s = pitch_std / 100.0
    norm_centroid = centroid / 4000.0
    norm_zcr     = zcr * 100.0

    # Concatenate base features, skipping the 0th MFCC component which is just volume/energy
    base = np.concatenate([
        mfcc_mean[1:] / 50.0,   # 39 dims
        mfcc_std[1:]  / 30.0,   # 39 dims
        [norm_pitch, norm_pitch_s, norm_centroid, norm_zcr],
        [norm_pitch * norm_centroid, norm_pitch_s * norm_zcr, norm_centroid * norm_zcr, norm_pitch * norm_zcr] # Extra non-linear features
    ]).astype(np.float32)  # length = 39 + 39 + 4 + 4 = 86

    # Pad to 86 dims if needed
    if len(base) < 86:
        base = np.pad(base, (0, 86 - len(base)))
    else:
        base = base[:86]

    # Project using the FIXED matrix — same projection for all callers
    embedding = base @ _FIXED_PROJ   # (192,)

    # L2-normalise so cosine similarity == dot product
    norm = np.linalg.norm(embedding)
    if norm > 0:
        embedding = embedding / norm

    return embedding.tolist()


def embedding_from_json(json_str: str) -> np.ndarray:
    """Deserialise a stored JSON embedding back to a numpy array."""
    return np.array(json.loads(json_str), dtype=np.float32)
