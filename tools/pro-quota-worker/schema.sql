CREATE TABLE IF NOT EXISTS pro_quota (
  device       TEXT PRIMARY KEY,
  cycle_start  INTEGER NOT NULL,
  teacher      INTEGER NOT NULL DEFAULT 0,
  voice        INTEGER NOT NULL DEFAULT 0,
  interp       INTEGER NOT NULL DEFAULT 0,
  refunds      INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL,
  hits         INTEGER NOT NULL DEFAULT 0,
  hits_window  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS pro_sessions (
  session     TEXT PRIMARY KEY,
  device      TEXT NOT NULL,
  feature     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  refunded    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS pro_sessions_created ON pro_sessions(created_at);
