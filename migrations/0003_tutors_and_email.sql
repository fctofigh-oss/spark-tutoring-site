-- People who want to volunteer as tutors (from /volunteer).
CREATE TABLE IF NOT EXISTS tutor_applications (
  id            TEXT PRIMARY KEY,
  created_at    TEXT NOT NULL,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  phone         TEXT,
  school        TEXT NOT NULL,
  grade         TEXT NOT NULL,            -- 9..12, College, Adult
  subjects      TEXT NOT NULL,            -- comma-separated
  grade_levels  TEXT,                     -- comma-separated: K-2, 3-5, 6-8
  availability  TEXT NOT NULL,
  ssl_hours     INTEGER NOT NULL DEFAULT 0,
  experience    TEXT,
  heard_from    TEXT,
  status        TEXT NOT NULL DEFAULT 'new', -- new | contacted | accepted | declined
  updated_by    TEXT,
  updated_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_tutor_apps_created ON tutor_applications (created_at);

-- Every automatic email sent, so the bot never sends the same one twice.
CREATE TABLE IF NOT EXISTS email_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ref       TEXT NOT NULL,                -- booking id or tutor application id
  kind      TEXT NOT NULL,                -- confirmation | reminder | cancelled | tutor-thanks | tutor-alert
  recipient TEXT NOT NULL,
  sent_at   TEXT NOT NULL,
  ok        INTEGER NOT NULL DEFAULT 1,
  error     TEXT,
  UNIQUE (ref, kind)
);
