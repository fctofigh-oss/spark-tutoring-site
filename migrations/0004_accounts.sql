-- Bookings made while signed in are saved to that Google account.
ALTER TABLE bookings ADD COLUMN account_email TEXT;
CREATE INDEX IF NOT EXISTS idx_bookings_account ON bookings (account_email);
-- Bookings made with the same email before signing in show up too.
CREATE INDEX IF NOT EXISTS idx_bookings_parent_email ON bookings (lower(parent_email));
