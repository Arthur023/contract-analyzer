-- Migration 001: upload access on request + cached sample result. Run once:
--   npx wrangler d1 execute contract-demo --local  --file=migrations-001-access.sql
--   npx wrangler d1 execute contract-demo --remote --file=migrations-001-access.sql
ALTER TABLE users ADD COLUMN upload_access INTEGER NOT NULL DEFAULT 0;   -- 1 = may analyse own PDFs
ALTER TABLE users ADD COLUMN daily_limit INTEGER NOT NULL DEFAULT 5;     -- own-PDF analyses per 24 h
ALTER TABLE users ADD COLUMN access_requested_at INTEGER;                -- set when the user asks for access
ALTER TABLE users ADD COLUMN access_granted_at INTEGER;

-- The sample contract is analysed once (by the admin) and the result served to everyone.
CREATE TABLE IF NOT EXISTS sample_cache (
  id          TEXT    PRIMARY KEY,          -- 'default'
  name        TEXT    NOT NULL,
  pages_json  TEXT    NOT NULL,             -- extracted text per page (for the source viewer)
  result_json TEXT    NOT NULL,             -- the analysis result
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
