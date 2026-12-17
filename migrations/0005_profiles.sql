-- Details a signed-in family chooses to save, so the booking form fills itself in.
CREATE TABLE IF NOT EXISTS profiles (
  email       TEXT PRIMARY KEY,           -- Google account email (lower-case)
  full_name   TEXT NOT NULL,
  phone       TEXT,
  children    TEXT NOT NULL DEFAULT '[]', -- JSON: [{ name, grade, school }]
  photo_ok    INTEGER,                    -- default answer for the photo question (NULL = ask each time)
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
