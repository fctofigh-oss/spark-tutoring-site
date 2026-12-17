-- Google accounts allowed into the team dashboard (besides the owners set in ADMIN_EMAILS).
CREATE TABLE IF NOT EXISTS admins (
  email          TEXT PRIMARY KEY,          -- lower-case Google account email
  name           TEXT,
  added_by       TEXT NOT NULL,
  added_at       TEXT NOT NULL,
  last_sign_in   TEXT
);

-- What the team did in the dashboard, newest first.
CREATE TABLE IF NOT EXISTS activity (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      TEXT NOT NULL,
  actor   TEXT NOT NULL,
  action  TEXT NOT NULL,
  detail  TEXT
);
CREATE INDEX IF NOT EXISTS idx_activity_at ON activity (at);
