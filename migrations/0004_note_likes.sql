CREATE TABLE IF NOT EXISTS note_likes (
  note_id TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (note_id, visitor_hash)
);

CREATE INDEX IF NOT EXISTS note_likes_created_idx
ON note_likes (created_at);
