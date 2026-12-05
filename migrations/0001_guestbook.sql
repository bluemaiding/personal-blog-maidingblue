CREATE TABLE IF NOT EXISTS site_stats (
  id TEXT PRIMARY KEY,
  total_visits INTEGER NOT NULL DEFAULT 0 CHECK (total_visits >= 0),
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO site_stats (id, total_visits, updated_at)
VALUES ('site', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  moderated_at TEXT
);

CREATE INDEX IF NOT EXISTS messages_status_created_idx
ON messages (status, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS submission_limits (
  fingerprint TEXT PRIMARY KEY,
  last_submitted_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS submission_limits_time_idx
ON submission_limits (last_submitted_at);
