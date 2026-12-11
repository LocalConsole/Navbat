-- 1.0.2 (PLAN_1.0.2.md): categories → subcategories, client reliability, venue notes about clients.
--   npx wrangler d1 execute navbat-bot --remote --file=migrations/006_cats_trust.sql
-- Only adds columns/tables and moves old category keys; old apps keep working (unknown keys are just not filtered).

ALTER TABLE venues ADD COLUMN subs TEXT;                    -- "barber,nails": subcategory keys (src/cats.js + subcats)
ALTER TABLE venues ADD COLUMN checkin INTEGER DEFAULT 0;    -- 1 = the venue marks "came" itself; 0 = a visit counts by itself
ALTER TABLE venues ADD COLUMN nag_at INTEGER DEFAULT 0;     -- last reminder "add a point / pick a category" (ms)

ALTER TABLE bookings ADD COLUMN settled INTEGER DEFAULT 0;  -- reliability already counted for this visit
ALTER TABLE bookings ADD COLUMN confirm INTEGER DEFAULT 1;  -- 0 = waits for the venue (client reliability < 50%)
ALTER TABLE bookings ADD COLUMN came INTEGER DEFAULT 0;     -- the venue marked "came" (venues with checkin = 1)

-- old categories → new (src/cats.js OLD)
UPDATE venues SET subs = 'barber', category = 'beauty' WHERE category = 'barber';
UPDATE venues SET subs = 'nails',  category = 'beauty' WHERE category = 'nails';
UPDATE venues SET category = NULL WHERE category = 'other';
UPDATE venues SET updated = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE deleted = 0 OR deleted IS NULL;

-- what happened with a client: the score is 100 + SUM(delta) of the last 90 days, 0..100
CREATE TABLE IF NOT EXISTS client_marks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,                 -- the client
  venue_id   INTEGER,
  booking_id INTEGER,
  kind       TEXT NOT NULL,                    -- visit | noshow | late | late_cancel | conflict | good
  delta      INTEGER NOT NULL,
  text       TEXT,                             -- the venue's note (only venues see it)
  created    INTEGER NOT NULL,
  disputed   INTEGER DEFAULT 0,                -- the client disputed it (once)
  removed    INTEGER DEFAULT 0,                -- the admin removed it after a dispute
  UNIQUE(booking_id, kind)
);
CREATE INDEX IF NOT EXISTS marks_user ON client_marks(user_id, created);

-- subcategories the admin added from owners' suggestions; key = "x" || id
CREATE TABLE IF NOT EXISTS subcats (
  key     TEXT PRIMARY KEY,
  cat     TEXT NOT NULL,
  ru      TEXT NOT NULL,
  uz      TEXT NOT NULL,
  created INTEGER
);
CREATE TABLE IF NOT EXISTS subcat_suggest (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL,
  user_id  INTEGER NOT NULL,
  cat      TEXT NOT NULL,
  name     TEXT NOT NULL,
  created  INTEGER,
  done     INTEGER DEFAULT 0
);
