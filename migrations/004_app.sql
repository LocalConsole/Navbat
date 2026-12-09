-- Android app, ratings, complaints, map, offline sync (2026-12-09). Only adds; the bot and Mini App keep working.
--   npx wrangler d1 execute navbat-bot --remote --file=migrations/004_app.sql
-- App users have NEGATIVE ids (Telegram ids are positive), so bookings.user_id / venues.owner_id work unchanged.
ALTER TABLE users ADD COLUMN kind TEXT DEFAULT 'tg';          -- tg | app
ALTER TABLE users ADD COLUMN recovery_hash TEXT;              -- SHA-256 of the recovery code
ALTER TABLE users ADD COLUMN consent TEXT;                    -- version of the accepted privacy policy
ALTER TABLE users ADD COLUMN age16 INTEGER DEFAULT 0;
CREATE INDEX IF NOT EXISTS users_recovery ON users(recovery_hash);

ALTER TABLE venues ADD COLUMN updated INTEGER DEFAULT 0;      -- ms, for the app's offline sync
ALTER TABLE venues ADD COLUMN lat REAL;
ALTER TABLE venues ADD COLUMN lng REAL;
ALTER TABLE venues ADD COLUMN hidden INTEGER DEFAULT 0;       -- hidden by complaints, waits for the admin
ALTER TABLE venues ADD COLUMN mod_ok INTEGER DEFAULT 0;       -- admin restored it: complaints before this don't count
ALTER TABLE venues ADD COLUMN rating_sum INTEGER DEFAULT 0;
ALTER TABLE venues ADD COLUMN rating_n INTEGER DEFAULT 0;
CREATE INDEX IF NOT EXISTS venues_updated ON venues(updated);

ALTER TABLE bookings ADD COLUMN updated INTEGER DEFAULT 0;
ALTER TABLE bookings ADD COLUMN review_asked INTEGER DEFAULT 0;
CREATE INDEX IF NOT EXISTS bookings_user_upd  ON bookings(user_id, updated);
CREATE INDEX IF NOT EXISTS bookings_venue_upd ON bookings(venue_id, updated);
CREATE INDEX IF NOT EXISTS bookings_review    ON bookings(status, review_asked, starts_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,                -- SHA-256 of the app token; the token itself is never stored
  user_id    INTEGER NOT NULL,
  created    INTEGER,
  seen       INTEGER,
  app_ver    TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS push_tokens (
  token   TEXT PRIMARY KEY,                   -- FCM registration token
  user_id INTEGER NOT NULL,
  created INTEGER,
  seen    INTEGER
);
CREATE INDEX IF NOT EXISTS push_user ON push_tokens(user_id);

CREATE TABLE IF NOT EXISTS link_codes (
  code    TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  kind    TEXT NOT NULL,                      -- app2tg (link from the app) | tg2app (code from the bot)
  expires INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS inbox (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  ts      INTEGER NOT NULL,
  kind    TEXT,
  title   TEXT,
  body    TEXT,
  data    TEXT,                               -- JSON
  read    INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS inbox_user ON inbox(user_id, ts);

CREATE TABLE IF NOT EXISTS reviews (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL UNIQUE,         -- one review per visit
  venue_id   INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  stars      INTEGER NOT NULL,
  text       TEXT,
  reply      TEXT,
  created    INTEGER,
  hidden     INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS reviews_venue ON reviews(venue_id, hidden, created);
CREATE INDEX IF NOT EXISTS reviews_user  ON reviews(user_id);

CREATE TABLE IF NOT EXISTS complaints (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL,
  user_id  INTEGER NOT NULL,
  reason   TEXT,
  text     TEXT,
  counted  INTEGER DEFAULT 0,                 -- counts toward auto-hide (author has a booking or an account ≥ 3 days)
  created  INTEGER,
  UNIQUE(venue_id, user_id)
);
CREATE INDEX IF NOT EXISTS complaints_user ON complaints(user_id, created);

CREATE TABLE IF NOT EXISTS ops (                -- offline queue: an operation sent twice runs once
  op_id   TEXT PRIMARY KEY,
  user_id INTEGER,
  result  TEXT,
  ts      INTEGER
);

CREATE TABLE IF NOT EXISTS admin_msgs (         -- admin-chat messages: deleted with the user / backups after 30 days
  chat    INTEGER,
  msg_id  INTEGER,
  user_id INTEGER,                            -- 0 = daily backup
  ts      INTEGER,
  PRIMARY KEY (chat, msg_id)
);
CREATE INDEX IF NOT EXISTS admin_msgs_user ON admin_msgs(user_id);

CREATE TABLE IF NOT EXISTS hits (               -- simple rate limits (recover by code, complaints)
  k     TEXT PRIMARY KEY,
  n     INTEGER,
  until INTEGER
);
