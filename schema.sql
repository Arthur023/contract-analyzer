-- D1 schema for the contract analysis demo. Idempotent: safe to re-run.
--   npm run db:local    (local dev)
--   npm run db:remote   (production)
-- Timestamps are INTEGER Unix seconds.

-- One row per person. Email is the identity (passwordless login by code).
-- runs_allowed starts at 1: one free analysis; the admin can raise it.
CREATE TABLE IF NOT EXISTS users (
  id            TEXT    PRIMARY KEY,
  email         TEXT    UNIQUE NOT NULL,
  runs_allowed  INTEGER NOT NULL DEFAULT 1,
  runs_used     INTEGER NOT NULL DEFAULT 0,
  is_admin      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  last_login_at INTEGER
);

-- Short-lived one-time login codes. Only the SHA-256 hash is stored.
CREATE TABLE IF NOT EXISTS login_codes (
  id              TEXT    PRIMARY KEY,
  email           TEXT    NOT NULL,
  code_hash       TEXT    NOT NULL,
  expires_at      INTEGER NOT NULL,
  used_at         INTEGER,
  attempts        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  request_ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_login_codes_email ON login_codes (email);

-- Server-side sessions so logout revokes immediately.
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);

-- One row per analysis: usage and cost tracking. The contract text itself is
-- never stored, only its name, size and the outcome.
CREATE TABLE IF NOT EXISTS runs (
  id            TEXT    PRIMARY KEY,
  user_id       TEXT    NOT NULL REFERENCES users(id),
  document_name TEXT,
  pages         INTEGER,
  fields_total  INTEGER,
  fields_verified INTEGER,
  input_tokens  INTEGER,
  output_tokens INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_runs_user_id ON runs (user_id);
