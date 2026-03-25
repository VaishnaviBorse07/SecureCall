"""
database.py
-----------
Sets up SQLite database and creates all tables on first run.
Tables: users, trusted_contacts, call_logs
"""

import sqlite3
import os

# Database file will be created in the backend directory
DB_PATH = os.path.join(os.path.dirname(__file__), "fraud_detection.db")


def get_connection():
    """Return a new SQLite connection with row_factory for dict-like access."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # rows behave like dicts
    return conn


def init_db():
    """Create all tables if they don't exist yet. Called once at startup."""
    conn = get_connection()
    cursor = conn.cursor()

    # ── Users table ─────────────────────────────────────────────────────────
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            username    TEXT    UNIQUE NOT NULL,
            password    TEXT    NOT NULL,           -- bcrypt hash
            created_at  TEXT    DEFAULT (datetime('now'))
        )
    """)

    # ── Trusted contacts table ───────────────────────────────────────────────
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS trusted_contacts (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER NOT NULL REFERENCES users(id),
            name        TEXT    NOT NULL,
            phone       TEXT    NOT NULL,
            embedding   TEXT,                       -- JSON-serialised float list
            created_at  TEXT    DEFAULT (datetime('now'))
        )
    """)

    # ── Call logs table ──────────────────────────────────────────────────────
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS call_logs (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id         INTEGER NOT NULL REFERENCES users(id),
            caller_phone    TEXT    NOT NULL,
            contact_id      INTEGER,                -- NULL = unknown caller
            voice_score     REAL,                   -- cosine similarity (0-1)
            behavioral_risk REAL,                   -- 0-1
            risk_score      REAL,                   -- final fused score
            alert_level     TEXT,                   -- safe / warning / danger
            signals         TEXT,                   -- JSON list of triggered signals
            was_confirmed_fraud INTEGER DEFAULT 0,  -- user feedback flag
            timestamp       TEXT    DEFAULT (datetime('now'))
        )
    """)

    conn.commit()
    conn.close()
    print("[DB] Database initialised at", DB_PATH)
