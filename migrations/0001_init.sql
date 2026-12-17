-- Saturday tutoring sign-ups
CREATE TABLE IF NOT EXISTS bookings (
  id            TEXT PRIMARY KEY,
  session_date  TEXT NOT NULL,             -- YYYY-MM-DD (the Saturday)
  parent_name   TEXT NOT NULL,
  parent_email  TEXT NOT NULL,
  parent_phone  TEXT,
  child_name    TEXT NOT NULL,
  grade         TEXT NOT NULL,             -- K, 1..8
  subject       TEXT NOT NULL,
  topic         TEXT,
  school        TEXT,
  first_time    INTEGER NOT NULL DEFAULT 0,
  photo_ok      INTEGER NOT NULL DEFAULT 0,
  notes         TEXT,
  status        TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | cancelled
  cancel_token  TEXT NOT NULL UNIQUE,
  created_at    TEXT NOT NULL,
  cancelled_at  TEXT,
  cancelled_by  TEXT
);
CREATE INDEX IF NOT EXISTS idx_bookings_session ON bookings (session_date, status);

-- One row per 30-minute block held by a confirmed booking.
CREATE TABLE IF NOT EXISTS booking_slots (
  booking_id   TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  session_date TEXT NOT NULL,
  slot         TEXT NOT NULL,              -- HH:MM, 24h, America/New_York
  PRIMARY KEY (booking_id, slot)
);
CREATE INDEX IF NOT EXISTS idx_slots_session ON booking_slots (session_date, slot);

-- Saturdays with no tutoring (holidays, library closures).
CREATE TABLE IF NOT EXISTS closures (
  session_date TEXT PRIMARY KEY,
  reason       TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
