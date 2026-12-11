-- Navbat: any venue registers itself, clients book a time.
-- Times are stored in the venue's local time: date 'YYYY-MM-DD' + minutes from midnight.
-- starts_at (UTC ms) is only for reminders.

CREATE TABLE IF NOT EXISTS users (
  id        INTEGER PRIMARY KEY,          -- Telegram user id
  name      TEXT,
  username  TEXT,
  lang      TEXT DEFAULT 'ru',
  lang_set  INTEGER DEFAULT 0,
  phone     TEXT,
  state     TEXT,                         -- JSON {s, d} of the step the user is in
  ref       TEXT,                         -- start parameter they came with
  created   INTEGER,
  kind      TEXT DEFAULT 'tg',            -- tg | app (app users have negative ids)
  recovery_hash TEXT,                     -- SHA-256 of the app recovery code
  consent   TEXT,                         -- accepted privacy policy version
  age16     INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS users_recovery ON users(recovery_hash);

CREATE TABLE IF NOT EXISTS venues (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id  INTEGER NOT NULL,
  name      TEXT NOT NULL,
  category  TEXT,                         -- src/cats.js CATS; NULL = not picked yet (not in filters)
  city      TEXT,
  address   TEXT,
  phone     TEXT,
  open_min  INTEGER DEFAULT 540,          -- 09:00
  close_min INTEGER DEFAULT 1080,         -- 18:00
  days_off  TEXT DEFAULT '',              -- weekday digits, 0 = Sunday ... 6 = Saturday
  step      INTEGER DEFAULT 30,           -- slot grid, minutes
  capacity  INTEGER DEFAULT 1,            -- clients at the same time (chairs, masters)
  tz        INTEGER DEFAULT 300,          -- UTC offset, minutes (Tashkent +5)
  active    INTEGER DEFAULT 1,
  search    TEXT,                         -- lower-cased name + city + address (SQLite LIKE ignores case only for ASCII)
  created   INTEGER,
  schedule  TEXT,                         -- JSON {dow: [open, close] | null}, overrides open/close/days_off
  slots     TEXT,                         -- own start times "600,690,840"; empty = grid by step
  break_start INTEGER,
  break_end   INTEGER,
  lead      INTEGER DEFAULT 15,           -- book at least N minutes ahead
  horizon   INTEGER DEFAULT 14,           -- days ahead a client can book
  closed    TEXT DEFAULT '',              -- closed dates "YYYY-MM-DD,..."
  deleted   INTEGER DEFAULT 0,
  description TEXT,                       -- shown to clients on the venue card
  photo     TEXT,                         -- Telegram file_id of the logo / photo
  updated   INTEGER DEFAULT 0,            -- ms, for the app's offline sync
  lat       REAL,
  lng       REAL,
  hidden    INTEGER DEFAULT 0,            -- hidden by complaints, waits for the admin
  mod_ok    INTEGER DEFAULT 0,            -- admin restored it: earlier complaints don't count
  rating_sum INTEGER DEFAULT 0,
  rating_n  INTEGER DEFAULT 0,
  tables    TEXT,                         -- JSON seats per table [2,4,6]: table booking (cafes); NULL = by capacity
  subs      TEXT,                         -- subcategory keys "barber,nails"
  checkin   INTEGER DEFAULT 0,            -- 1 = the venue marks "came"; 0 = a visit counts by itself
  nag_at    INTEGER DEFAULT 0             -- last reminder: add a point / pick a category
);
CREATE INDEX IF NOT EXISTS venues_updated ON venues(updated);
CREATE INDEX IF NOT EXISTS venues_owner ON venues(owner_id);
CREATE INDEX IF NOT EXISTS venues_cat   ON venues(active, category);

CREATE TABLE IF NOT EXISTS services (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id  INTEGER NOT NULL,
  name      TEXT NOT NULL,
  duration  INTEGER NOT NULL,             -- minutes
  price     INTEGER DEFAULT 0,
  active    INTEGER DEFAULT 1
);
CREATE INDEX IF NOT EXISTS services_venue ON services(venue_id, active);

CREATE TABLE IF NOT EXISTS bookings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id     INTEGER NOT NULL,
  service_id   INTEGER NOT NULL,
  user_id      INTEGER NOT NULL,
  date         TEXT NOT NULL,
  start_min    INTEGER NOT NULL,
  end_min      INTEGER NOT NULL,
  starts_at    INTEGER NOT NULL,
  status       TEXT DEFAULT 'active',     -- active | cancelled_client | cancelled_venue | noshow
  reminded     INTEGER DEFAULT 0,
  client_name  TEXT,
  client_phone TEXT,
  created      INTEGER,
  updated      INTEGER DEFAULT 0,
  review_asked INTEGER DEFAULT 0,
  guests       INTEGER,                   -- table booking: guests
  table_no     INTEGER,                   -- table booking: 1-based index in venues.tables
  settled      INTEGER DEFAULT 0,         -- reliability counted for this visit
  confirm      INTEGER DEFAULT 1,         -- 0 = waits for the venue (client reliability < 50%)
  came         INTEGER DEFAULT 0          -- the venue marked "came"
);
CREATE INDEX IF NOT EXISTS bookings_user_upd  ON bookings(user_id, updated);
CREATE INDEX IF NOT EXISTS bookings_venue_upd ON bookings(venue_id, updated);
CREATE INDEX IF NOT EXISTS bookings_review    ON bookings(status, review_asked, starts_at);
CREATE INDEX IF NOT EXISTS bookings_day    ON bookings(venue_id, date, status);
CREATE INDEX IF NOT EXISTS bookings_user   ON bookings(user_id, status);
CREATE INDEX IF NOT EXISTS bookings_remind ON bookings(status, reminded, starts_at);
CREATE INDEX IF NOT EXISTS bookings_table  ON bookings(venue_id, date, table_no, status);

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);   -- webhook, admin_chat, last_report

-- every incoming message / button press, kept 30 days (goes into the daily backup)
CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         INTEGER,
  user_id    INTEGER,
  message_id INTEGER,
  kind       TEXT,                        -- text | button | contact | other
  text       TEXT
);
CREATE INDEX IF NOT EXISTS messages_ts ON messages(ts);

CREATE TABLE IF NOT EXISTS logs (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  ts    INTEGER,
  level TEXT,
  place TEXT,
  msg   TEXT
);

-- Android app (see migrations/004_app.sql)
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

-- 1.0.2: reliability and subcategories (migrations/006_cats_trust.sql)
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
