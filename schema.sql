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
  created   INTEGER
);

CREATE TABLE IF NOT EXISTS venues (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id  INTEGER NOT NULL,
  name      TEXT NOT NULL,
  category  TEXT DEFAULT 'other',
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
  photo     TEXT                          -- Telegram file_id of the logo / photo
);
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
  status       TEXT DEFAULT 'active',     -- active | cancelled_client | cancelled_venue
  reminded     INTEGER DEFAULT 0,
  client_name  TEXT,
  client_phone TEXT,
  created      INTEGER
);
CREATE INDEX IF NOT EXISTS bookings_day    ON bookings(venue_id, date, status);
CREATE INDEX IF NOT EXISTS bookings_user   ON bookings(user_id, status);
CREATE INDEX IF NOT EXISTS bookings_remind ON bookings(status, reminded, starts_at);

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
