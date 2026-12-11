// All SQL lives here.
import { startsAt, fitTables, tablesOf } from "./time.js";

const one = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results || [];
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();

// ---------- users
export const upsertUser = (env, from, ref = null) => one(env,
  `INSERT INTO users(id, name, username, ref, created) VALUES (?1, ?2, ?3, ?4, ?5)
   ON CONFLICT(id) DO UPDATE SET name = ?2, username = ?3
   RETURNING *`,
  from.id, [from.first_name, from.last_name].filter(Boolean).join(" ").slice(0, 80) || "—", from.username || null, ref, Date.now());

export const setState = (env, uid, state) => run(env, "UPDATE users SET state = ? WHERE id = ?", state ? JSON.stringify(state) : null, uid);
export const setLang = (env, uid, lang) => run(env, "UPDATE users SET lang = ?, lang_set = 1 WHERE id = ?", lang, uid);
export const setPhone = (env, uid, phone) => run(env, "UPDATE users SET phone = ? WHERE id = ?", phone, uid);
export const getUser =(env, uid) => one(env, "SELECT * FROM users WHERE id = ?", uid);

// ---------- venues
const searchText = v => [v.name, v.city, v.address].filter(Boolean).join(" ").toLowerCase();

export async function createVenue(env, uid, d, tz) {
  const v = { name: d.name, city: d.city || null, address: d.address || null };
  return one(env,
    `INSERT INTO venues(owner_id, name, category, city, address, phone, open_min, close_min, days_off, capacity, tz, search, created, description, lat, lng, updated, tables, subs)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    uid, d.name, d.category || null, v.city, v.address, d.phone || null, d.open_min ?? 540, d.close_min ?? 1080,
    d.days_off || "", d.capacity || 1, tz, searchText(v), Date.now(), d.description || null, d.lat ?? null, d.lng ?? null, Date.now(), d.tables?.length ? JSON.stringify(d.tables) : null, d.subs?.length ? [...new Set(d.subs)].join(",") : null);
}
export const getVenue = (env, id) => one(env, "SELECT * FROM venues WHERE id = ? AND COALESCE(deleted, 0) = 0", id);
export const ownerVenues = (env, uid) => all(env, "SELECT * FROM venues WHERE owner_id = ? AND COALESCE(deleted, 0) = 0 ORDER BY id", uid);

const EDITABLE = ["open_min", "close_min", "days_off", "capacity", "active", "schedule", "slots", "break_start", "break_end",
  "lead", "horizon", "closed", "step", "name", "category", "city", "address", "phone", "deleted", "description", "photo",
  "lat", "lng", "hidden", "mod_ok", "tables", "subs", "checkin", "nag_at"];
export async function updateVenue(env, id, fields) {
  const keys = Object.keys(fields).filter(k => EDITABLE.includes(k));
  if (!keys.length) return;
  await run(env, `UPDATE venues SET ${keys.map(k => k + " = ?").join(", ")}, updated = ? WHERE id = ?`, ...keys.map(k => fields[k]), Date.now(), id);
  if (keys.some(k => ["name", "city", "address"].includes(k))) {
    const v = await one(env, "SELECT name, city, address FROM venues WHERE id = ?", id);
    if (v) await run(env, "UPDATE venues SET search = ? WHERE id = ?", searchText(v), id);
  }
}
export async function countOnDates(env, vid, dates) {
  if (!dates.length) return 0;
  const r = await one(env, `SELECT COUNT(*) n FROM bookings WHERE venue_id = ? AND status = 'active' AND date IN (${dates.map(() => "?").join(",")})`, vid, ...dates.slice(0, 95));
  return r?.n || 0;
}
export const futureBookings =(env, vid) =>
  all(env, `SELECT b.*, s.name service FROM bookings b JOIN services s ON s.id = b.service_id WHERE b.venue_id = ? AND b.status = 'active' AND b.starts_at > ?`, vid, Date.now());

// only venues that accept bookings: active and with at least one service
const OPEN = "v.active = 1 AND COALESCE(v.deleted, 0) = 0 AND COALESCE(v.hidden, 0) = 0 AND EXISTS (SELECT 1 FROM services s WHERE s.venue_id = v.id AND s.active = 1)";
// sub: a subcategory key inside the category ("barber,nails" holds ",barber,")
const SUB = "(',' || COALESCE(v.subs, '') || ',') LIKE ?";
export const venuesByCat = (env, cat, limit = 30, sub = null) => sub
  ? all(env, `SELECT v.* FROM venues v WHERE ${OPEN} AND v.category = ? AND ${SUB} ORDER BY v.rating_n > 0 DESC, v.id DESC LIMIT ?`, cat, `%,${sub},%`, limit)
  : all(env, `SELECT v.* FROM venues v WHERE ${OPEN} AND v.category = ? ORDER BY v.rating_n > 0 DESC, v.id DESC LIMIT ?`, cat, limit);
// category + subcategories of every open venue (the filter tree counts them)
export const openCats = env => all(env, `SELECT v.category, v.subs FROM venues v WHERE ${OPEN} AND v.category IS NOT NULL LIMIT 5000`);
export async function searchVenues(env, words, cat = null, limit = 10, sub = null) {
  const ws = words.map(w => w.toLowerCase().replace(/[%_]/g, "")).filter(w => w.length >= 2).slice(0, 4);
  if (!ws.length && !cat) return [];
  const where = ws.map(() => "v.search LIKE ?");
  const args = ws.map(w => `%${w}%`);
  if (cat) { where.push("v.category = ?"); args.push(cat); }
  if (cat && sub) { where.push(SUB); args.push(`%,${sub},%`); }
  return all(env, `SELECT v.* FROM venues v WHERE ${OPEN} AND ${where.join(" AND ")} ORDER BY v.id DESC LIMIT ?`, ...args, limit);
}

// ---------- services
export const services = (env, vid) => all(env, "SELECT * FROM services WHERE venue_id = ? AND active = 1 ORDER BY id", vid);
export const getService = (env, id) => one(env, "SELECT * FROM services WHERE id = ?", id);
// any change of a venue's services bumps venues.updated: the app re-syncs the whole card
export const touchVenue = (env, vid) => run(env, "UPDATE venues SET updated = ? WHERE id = ?", Date.now(), vid);
export async function addService(env, vid, s) {
  const r = await one(env, "INSERT INTO services(venue_id, name, duration, price) VALUES (?, ?, ?, ?) RETURNING *", vid, s.name, s.duration, s.price || 0);
  await touchVenue(env, vid);
  return r;
}
export const deleteService = (env, id) => run(env, "UPDATE services SET active = 0 WHERE id = ?", id)
  .then(() => run(env, "UPDATE venues SET updated = ? WHERE id = (SELECT venue_id FROM services WHERE id = ?)", Date.now(), id));

// ---------- bookings
export const dayBookings = (env, vid, date) =>
  all(env, "SELECT start_min, end_min, table_no FROM bookings WHERE venue_id = ? AND date = ? AND status = 'active'", vid, date);

// One statement = atomic in D1: two clients pressing the same time at once can't both get it.
// Returns the new booking id, or "taken" / "mine" / "limit".
export async function book(env, { venue, service, uid, date, start, name, phone, guests, confirm = 1 }) {
  const end = start + service.duration, at = startsAt(date, start, venue.tz);
  const active = await one(env, "SELECT COUNT(*) n FROM bookings WHERE user_id = ? AND status = 'active' AND starts_at > ?", uid, Date.now());
  if ((active?.n || 0) >= 10) return "limit";
  // the same client can't be in two places at once (any venue)
  const mine = await one(env,
    "SELECT 1 FROM bookings WHERE user_id = ? AND status = 'active' AND starts_at < ? AND starts_at + (end_min - start_min) * 60000 > ?",
    uid, at + service.duration * 60000, at);
  if (mine) return "mine";
  const reminded = at - Date.now() < 75 * 60000 ? 1 : 0;   // booked less than ~an hour ahead: no reminder needed
  // table booking: try the tables that seat the guests, smallest first; each try is one atomic statement
  if (tablesOf(venue).length) {
    for (const no of fitTables(venue, guests || 1)) {
      const t = await env.DB.prepare(
        `INSERT INTO bookings(venue_id, service_id, user_id, date, start_min, end_min, starts_at, client_name, client_phone, created, reminded, updated, guests, table_no, confirm)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?10, ?12, ?13, ?14
         WHERE NOT EXISTS (SELECT 1 FROM bookings WHERE venue_id = ?1 AND date = ?4 AND table_no = ?13 AND status = 'active' AND start_min < ?6 AND end_min > ?5)
           AND EXISTS (SELECT 1 FROM venues WHERE id = ?1 AND active = 1 AND COALESCE(hidden, 0) = 0)
         RETURNING id`).bind(venue.id, service.id, uid, date, start, end, at, name, phone || null, Date.now(), reminded, guests || 1, no, confirm ? 1 : 0).first();
      if (t) return t.id;
    }
    return "taken";
  }
  const r = await env.DB.prepare(
    `INSERT INTO bookings(venue_id, service_id, user_id, date, start_min, end_min, starts_at, client_name, client_phone, created, reminded, updated, confirm)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?10, ?12
     WHERE (SELECT COUNT(*) FROM bookings WHERE venue_id = ?1 AND date = ?4 AND status = 'active' AND start_min < ?6 AND end_min > ?5)
         < (SELECT capacity FROM venues WHERE id = ?1 AND active = 1 AND COALESCE(hidden, 0) = 0)
     RETURNING id`).bind(venue.id, service.id, uid, date, start, end, at, name, phone || null, Date.now(), reminded, confirm ? 1 : 0)
    .first();
  return r ? r.id : "taken";
}

const BOOKING = `SELECT b.*, v.name venue, v.owner_id, v.tz, v.address, v.checkin, s.name service
  FROM bookings b JOIN venues v ON v.id = b.venue_id JOIN services s ON s.id = b.service_id`;
export const getBooking = (env, id) => one(env, `${BOOKING} WHERE b.id = ?`, id);
export const userBookings = (env, uid) =>
  all(env, `${BOOKING} WHERE b.user_id = ? AND b.status = 'active' AND b.starts_at > ? ORDER BY b.starts_at LIMIT 10`, uid, Date.now() - 3600000);
export const venueDay = (env, vid, date) =>
  all(env, `${BOOKING} WHERE b.venue_id = ? AND b.date = ? AND b.status = 'active' ORDER BY b.start_min LIMIT 60`, vid, date);
export const countDay = async (env, vid, date) =>
  (await one(env, "SELECT COUNT(*) n FROM bookings WHERE venue_id = ? AND date = ? AND status = 'active'", vid, date))?.n || 0;
// true only if it was still active (so a double press doesn't notify twice)
export const cancelBooking = async (env, id, status) =>
  ((await run(env, "UPDATE bookings SET status = ?, updated = ? WHERE id = ? AND status = 'active'", status, Date.now(), id)).meta?.changes || 0) > 0;

export const dueReminders = (env, now) =>
  all(env, `${BOOKING} WHERE b.status = 'active' AND b.reminded = 0 AND b.starts_at > ? AND b.starts_at <= ? LIMIT 50`, now, now + 3600000);
export const markReminded = (env, id) => run(env, "UPDATE bookings SET reminded = 1 WHERE id = ?", id);

// ---------- message journal
export const logMessage = (env, uid, messageId, kind, text) =>
  run(env, "INSERT INTO messages(ts, user_id, message_id, kind, text) VALUES (?, ?, ?, ?, ?)", Date.now(), uid, messageId ?? null, kind, text == null ? null : String(text).slice(0, 500));
export const pruneMessages = env => run(env, "DELETE FROM messages WHERE ts < ?", Date.now() - 30 * 86400000);

// ---------- admin: stats and full export
export async function stats(env, sinceMs) {
  const n = async (sql, ...a) => (await one(env, sql, ...a))?.n || 0;
  return {
    users: await n("SELECT COUNT(*) n FROM users"),
    usersNew: await n("SELECT COUNT(*) n FROM users WHERE created >= ?", sinceMs),
    venues: await n("SELECT COUNT(*) n FROM venues"),
    venuesActive: await n("SELECT COUNT(*) n FROM venues v WHERE v.active = 1 AND EXISTS (SELECT 1 FROM services s WHERE s.venue_id = v.id AND s.active = 1)"),
    venuesNew: await n("SELECT COUNT(*) n FROM venues WHERE created >= ?", sinceMs),
    bookingsNew: await n("SELECT COUNT(*) n FROM bookings WHERE created >= ?", sinceMs),
    upcoming: await n("SELECT COUNT(*) n FROM bookings WHERE status = 'active' AND starts_at > ?", Date.now()),
    cancelled: await n("SELECT COUNT(*) n FROM bookings WHERE status <> 'active' AND created >= ?", sinceMs),
    messages: await n("SELECT COUNT(*) n FROM messages WHERE ts >= ?", sinceMs),
  };
}
export async function exportAll(env) {
  const out = {};
  for (const tbl of ["users", "venues", "services", "bookings", "messages", "reviews", "complaints", "push_tokens", "inbox", "client_marks", "subcats", "subcat_suggest"]) out[tbl] = await all(env, `SELECT * FROM ${tbl} ORDER BY 1`);
  out.sessions = await all(env, "SELECT user_id, created, seen, app_ver FROM sessions ORDER BY created");   // never the token hashes
  return out;
}

// ---------- meta
export const getMeta = async (env, k) => (await one(env, "SELECT v FROM meta WHERE k = ?", k))?.v ?? null;
export const setMeta = (env, k, v) => run(env, "INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, String(v));

// ---------- Mini App helpers
export const updateService = (env, id, s) =>
  run(env, "UPDATE services SET name = ?, duration = ?, price = ? WHERE id = ? AND active = 1", s.name, s.duration, s.price || 0, id)
    .then(() => run(env, "UPDATE venues SET updated = ? WHERE id = (SELECT venue_id FROM services WHERE id = ?)", Date.now(), id));
export const venueSvcCounts = async (env, ids) => {
  if (!ids.length) return {};
  const rows = await all(env, `SELECT venue_id, COUNT(*) n, MIN(NULLIF(price, 0)) p FROM services WHERE active = 1 AND venue_id IN (${ids.map(() => "?").join(",")}) GROUP BY venue_id`, ...ids);
  return Object.fromEntries(rows.map(r => [r.venue_id, r]));
};
export const openVenues = (env, limit = 40) =>
  all(env, `SELECT v.* FROM venues v WHERE ${OPEN} ORDER BY v.id DESC LIMIT ?`, limit);
export const venueUpcoming = (env, vid, fromDate) =>
  all(env, `SELECT date, COUNT(*) n FROM bookings WHERE venue_id = ? AND status = 'active' AND date >= ? GROUP BY date ORDER BY date LIMIT 60`, vid, fromDate);
export const userHistory = (env, uid) =>
  all(env, `${BOOKING} WHERE b.user_id = ? AND (b.status <> 'active' OR b.starts_at <= ?) ORDER BY b.starts_at DESC LIMIT 10`, uid, Date.now() - 3600000);

// ================= Android app (migrations/004_app.sql) =================
// app users get negative ids: -1, -2, … (Telegram ids are positive). One statement, so two installs can't share an id.
export async function createAppUser(env, { lang, consent, age16 }) {
  for (let i = 0; i < 3; i++) {
    try {
      return await one(env,
        `INSERT INTO users(id, name, lang, lang_set, kind, consent, age16, created)
         VALUES ((SELECT MIN(0, COALESCE(MIN(id), 0)) - 1 FROM users), '—', ?, 1, 'app', ?, ?, ?) RETURNING *`,
        lang, consent, age16 ? 1 : 0, Date.now());
    } catch (e) { if (i === 2) throw e; }
  }
}
export const setName = (env, uid, name) => run(env, "UPDATE users SET name = ? WHERE id = ?", name, uid);
export const setConsent = (env, uid, consent) => run(env, "UPDATE users SET consent = ?, age16 = 1 WHERE id = ?", consent, uid);

// sessions: only the SHA-256 of the token is stored
export const addSession = (env, hash, uid, ver) =>
  run(env, "INSERT INTO sessions(token_hash, user_id, created, seen, app_ver) VALUES (?, ?, ?, ?, ?)", hash, uid, Date.now(), Date.now(), ver || null);
export const sessionUser = (env, hash) =>
  one(env, "SELECT u.*, s.seen s_seen, s.app_ver s_ver FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?", hash);
export const touchSession = (env, hash, ver) => run(env, "UPDATE sessions SET seen = ?, app_ver = ? WHERE token_hash = ?", Date.now(), ver || null, hash);
export const dropSession = (env, hash) => run(env, "DELETE FROM sessions WHERE token_hash = ?", hash);

export const setRecovery = (env, uid, hash) => run(env, "UPDATE users SET recovery_hash = ? WHERE id = ?", hash, uid);
export const userByRecovery = (env, hash) => one(env, "SELECT * FROM users WHERE recovery_hash = ?", hash);

export const addLinkCode = (env, code, uid, kind, ttlMs) =>
  run(env, "INSERT OR REPLACE INTO link_codes(code, user_id, kind, expires) VALUES (?, ?, ?, ?)", code, uid, kind, Date.now() + ttlMs);
// one use: the code is deleted as it is read
export const takeLinkCode = async (env, code, kind) => {
  await run(env, "DELETE FROM link_codes WHERE expires < ?", Date.now());
  return one(env, "DELETE FROM link_codes WHERE code = ? AND kind = ? RETURNING *", code, kind);
};
export const peekLinkCode = (env, code, kind) => one(env, "SELECT * FROM link_codes WHERE code = ? AND kind = ? AND expires >= ?", code, kind, Date.now());

// moves everything of user `from` (an app account) into user `to` (a Telegram account), then deletes `from`
export async function mergeUser(env, from, to) {
  if (from === to) return;
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("UPDATE bookings SET user_id = ?, updated = ? WHERE user_id = ?").bind(to, now, from),
    env.DB.prepare("UPDATE venues SET owner_id = ?, updated = ? WHERE owner_id = ?").bind(to, now, from),
    env.DB.prepare("UPDATE reviews SET user_id = ? WHERE user_id = ?").bind(to, from),
    env.DB.prepare("UPDATE client_marks SET user_id = ? WHERE user_id = ?").bind(to, from),
    env.DB.prepare("UPDATE subcat_suggest SET user_id = ? WHERE user_id = ?").bind(to, from),
    env.DB.prepare("UPDATE OR IGNORE complaints SET user_id = ? WHERE user_id = ?").bind(to, from),
    env.DB.prepare("DELETE FROM complaints WHERE user_id = ?").bind(from),
    env.DB.prepare("UPDATE sessions SET user_id = ? WHERE user_id = ?").bind(to, from),
    env.DB.prepare("UPDATE push_tokens SET user_id = ? WHERE user_id = ?").bind(to, from),
    env.DB.prepare("UPDATE inbox SET user_id = ? WHERE user_id = ?").bind(to, from),
    env.DB.prepare("UPDATE admin_msgs SET user_id = ? WHERE user_id = ?").bind(to, from),
    // keep the app's phone / consent if the Telegram account has none
    env.DB.prepare(`UPDATE users SET phone = COALESCE(NULLIF(phone, ''), (SELECT phone FROM users WHERE id = ?1)),
      consent = COALESCE(consent, (SELECT consent FROM users WHERE id = ?1)), age16 = MAX(COALESCE(age16, 0), (SELECT COALESCE(age16, 0) FROM users WHERE id = ?1)),
      recovery_hash = COALESCE(recovery_hash, (SELECT recovery_hash FROM users WHERE id = ?1)) WHERE id = ?2`).bind(from, to),
    env.DB.prepare("DELETE FROM link_codes WHERE user_id = ?").bind(from),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(from),
  ]);
}

// push
export const addPush = (env, token, uid) =>
  run(env, "INSERT INTO push_tokens(token, user_id, created, seen) VALUES (?1, ?2, ?3, ?3) ON CONFLICT(token) DO UPDATE SET user_id = ?2, seen = ?3", token, uid, Date.now());
export const delPush = (env, token) => run(env, "DELETE FROM push_tokens WHERE token = ?", token);
export const pushTokens = (env, uid) => all(env, "SELECT token FROM push_tokens WHERE user_id = ?", uid);

// inbox (kept 60 days)
export const addInbox = (env, uid, kind, title, body, data) =>
  one(env, "INSERT INTO inbox(user_id, ts, kind, title, body, data) VALUES (?, ?, ?, ?, ?, ?) RETURNING id", uid, Date.now(), kind, title, body, data ? JSON.stringify(data) : null);
export const inboxSince = (env, uid, since) => all(env, "SELECT * FROM inbox WHERE user_id = ? AND ts > ? ORDER BY ts DESC LIMIT 100", uid, since);
export const inboxRead = (env, uid, ids) => ids?.length
  ? run(env, `UPDATE inbox SET read = 1 WHERE user_id = ? AND id IN (${ids.map(() => "?").join(",")})`, uid, ...ids.slice(0, 100))
  : run(env, "UPDATE inbox SET read = 1 WHERE user_id = ?", uid);

// reviews
export const reviewByBooking = (env, bid) => one(env, "SELECT * FROM reviews WHERE booking_id = ?", bid);
export const getReview = (env, id) => one(env, "SELECT r.*, v.owner_id, v.name venue FROM reviews r JOIN venues v ON v.id = r.venue_id WHERE r.id = ?", id);
export async function recalcRating(env, vid) {
  await run(env, `UPDATE venues SET rating_sum = (SELECT COALESCE(SUM(stars), 0) FROM reviews WHERE venue_id = ?1 AND hidden = 0),
    rating_n = (SELECT COUNT(*) FROM reviews WHERE venue_id = ?1 AND hidden = 0), updated = ?2 WHERE id = ?1`, vid, Date.now());
}
export async function addReview(env, b, uid, stars, text) {
  const r = await one(env, "INSERT OR IGNORE INTO reviews(booking_id, venue_id, user_id, stars, text, created) VALUES (?, ?, ?, ?, ?, ?) RETURNING *",
    b.id, b.venue_id, uid, stars, text || null, Date.now());
  if (r) await recalcRating(env, b.venue_id);
  return r;
}
export const setReviewText = (env, id, uid, text) => run(env, "UPDATE reviews SET text = ? WHERE id = ? AND user_id = ? AND text IS NULL", text, id, uid);
export const setReply = async (env, id, text) => ((await run(env, "UPDATE reviews SET reply = ? WHERE id = ? AND reply IS NULL", text, id)).meta?.changes || 0) > 0;
export const hideReview = async (env, id) => {
  const r = await one(env, "UPDATE reviews SET hidden = 1 WHERE id = ? RETURNING venue_id", id);
  if (r) await recalcRating(env, r.venue_id);
  return r;
};
export const venueReviews = (env, vid, limit = 20) =>
  all(env, "SELECT r.id, r.stars, r.text, r.reply, r.created, u.name FROM reviews r LEFT JOIN users u ON u.id = r.user_id WHERE r.venue_id = ? AND r.hidden = 0 ORDER BY r.created DESC LIMIT ?", vid, limit);
export const userReviewedIds = async (env, uid, bids) => {
  if (!bids.length) return new Set();
  const rows = await all(env, `SELECT booking_id FROM reviews WHERE user_id = ? AND booking_id IN (${bids.map(() => "?").join(",")})`, uid, ...bids.slice(0, 90));
  return new Set(rows.map(r => r.booking_id));
};
// visits that ended ≥ 1 hour ago (in the last 2 days), not asked yet
export const reviewDue = (env, now) =>
  all(env, `${BOOKING} WHERE b.status = 'active' AND b.review_asked = 0 AND b.starts_at > ? AND b.starts_at + (b.end_min - b.start_min) * 60000 + 3600000 <= ? LIMIT 50`,
    now - 2 * 86400000, now);
export const markReviewAsked = (env, id) => run(env, "UPDATE bookings SET review_asked = 1 WHERE id = ?", id);
export const setNoShow = async (env, id) => ((await run(env, "UPDATE bookings SET status = 'noshow', updated = ? WHERE id = ? AND status = 'active'", Date.now(), id)).meta?.changes || 0) > 0;

// complaints
export const addComplaint = (env, vid, uid, reason, text, counted) =>
  one(env, "INSERT OR IGNORE INTO complaints(venue_id, user_id, reason, text, counted, created) VALUES (?, ?, ?, ?, ?, ?) RETURNING *", vid, uid, reason, text || null, counted ? 1 : 0, Date.now());
export const countedComplaints = (env, vid, since) =>
  all(env, "SELECT * FROM complaints WHERE venue_id = ? AND counted = 1 AND created > ? ORDER BY created", vid, since);
export const userComplaintsSince = async (env, uid, since) => (await one(env, "SELECT COUNT(*) n FROM complaints WHERE user_id = ? AND created > ?", uid, since))?.n || 0;
export const userHasBooking = async (env, uid) => !!(await one(env, "SELECT 1 FROM bookings WHERE user_id = ? LIMIT 1", uid));

// offline queue: remembers the result of an operation for 7 days
export const getOp = (env, id, uid) => one(env, "SELECT result FROM ops WHERE op_id = ? AND user_id = ?", id, uid);
export const saveOp = (env, id, uid, result) => run(env, "INSERT OR IGNORE INTO ops(op_id, user_id, result, ts) VALUES (?, ?, ?, ?)", id, uid, result, Date.now());

// sync: everything that changed after `since`
export const venuesChanged = (env, since, limit = 2000) =>
  all(env, "SELECT * FROM venues WHERE updated > ? ORDER BY updated LIMIT ?", since, limit);
export const servicesOf = async (env, ids) => {
  if (!ids.length) return {};
  const out = {};
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    for (const s of await all(env, `SELECT id, venue_id, name, duration, price FROM services WHERE active = 1 AND venue_id IN (${part.map(() => "?").join(",")}) ORDER BY id`, ...part))
      (out[s.venue_id] ||= []).push(s);
  }
  return out;
};
export const userBookingsSince = (env, uid, since) =>
  all(env, `${BOOKING} WHERE b.user_id = ? AND b.updated > ? AND b.starts_at > ? ORDER BY b.starts_at LIMIT 200`, uid, since, Date.now() - 90 * 86400000);
export const ownerBookingsSince = (env, vid, since, fromDate) =>
  all(env, `${BOOKING} WHERE b.venue_id = ? AND b.updated > ? AND b.date >= ? ORDER BY b.date, b.start_min LIMIT 500`, vid, since, fromDate);
export const venuesWithPoint = (env, limit = 500) =>
  all(env, `SELECT v.* FROM venues v WHERE ${OPEN} AND v.lat IS NOT NULL AND v.lng IS NOT NULL LIMIT ?`, limit);

// admin-chat messages that mention a user (deleted with the user) and daily backups (deleted after 30 days)
export const addAdminMsg = (env, chat, msgId, uid) =>
  run(env, "INSERT OR IGNORE INTO admin_msgs(chat, msg_id, user_id, ts) VALUES (?, ?, ?, ?)", chat, msgId, uid, Date.now());
export const adminMsgsOf = (env, uid) => all(env, "SELECT * FROM admin_msgs WHERE user_id = ?", uid);
export const oldBackups = (env, before) => all(env, "SELECT * FROM admin_msgs WHERE user_id = 0 AND ts < ?", before);
export const delAdminMsg = (env, chat, msgId) => run(env, "DELETE FROM admin_msgs WHERE chat = ? AND msg_id = ?", chat, msgId);

// rate limit: n-th hit of key k in the current window
export async function hit(env, k, windowMs) {
  const now = Date.now();
  const r = await one(env, `INSERT INTO hits(k, n, until) VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET
    n = CASE WHEN until < ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until < ?3 THEN ?2 ELSE until END RETURNING n`, k, now + windowMs, now);
  return r?.n || 1;
}

// cron housekeeping
export async function pruneApp(env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM inbox WHERE ts < ?").bind(now - 60 * 86400000),
    env.DB.prepare("DELETE FROM ops WHERE ts < ?").bind(now - 7 * 86400000),
    env.DB.prepare("DELETE FROM link_codes WHERE expires < ?").bind(now),
    env.DB.prepare("DELETE FROM hits WHERE until < ?").bind(now),
    env.DB.prepare("DELETE FROM admin_msgs WHERE user_id <> 0 AND ts < ?").bind(now - 30 * 86400000),
  ]);
}

// full deletion of a user (erase.js decides what to cancel and whom to notify first)
export async function eraseUserRows(env, uid) {
  const vids = (await all(env, "SELECT id FROM venues WHERE owner_id = ?", uid)).map(v => v.id);
  const touched = (await all(env, "SELECT DISTINCT venue_id FROM reviews WHERE user_id = ?", uid)).map(r => r.venue_id);
  const st = [];
  for (const vid of vids) st.push(
    env.DB.prepare("DELETE FROM bookings WHERE venue_id = ?").bind(vid),
    env.DB.prepare("DELETE FROM services WHERE venue_id = ?").bind(vid),
    env.DB.prepare("DELETE FROM reviews WHERE venue_id = ?").bind(vid),
    env.DB.prepare("DELETE FROM complaints WHERE venue_id = ?").bind(vid),
    env.DB.prepare("DELETE FROM client_marks WHERE venue_id = ?").bind(vid),
    env.DB.prepare("DELETE FROM subcat_suggest WHERE venue_id = ?").bind(vid),
    // the row stays as a tombstone for the app's sync, with nothing personal in it
    env.DB.prepare(`UPDATE venues SET owner_id = 0, name = '—', city = NULL, address = NULL, phone = NULL, description = NULL, photo = NULL,
      search = NULL, lat = NULL, lng = NULL, active = 0, deleted = 1, updated = ? WHERE id = ?`).bind(Date.now(), vid));
  st.push(
    env.DB.prepare("DELETE FROM bookings WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM reviews WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM complaints WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM client_marks WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM push_tokens WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM link_codes WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM inbox WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM messages WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM ops WHERE user_id = ?").bind(uid),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(uid));
  await env.DB.batch(st);
  for (const vid of touched) if (!vids.includes(vid)) await recalcRating(env, vid);
  return vids;
}

// ---------- 1.0.2: subcategory suggestions (owner → admin chat → one button)
export const addSuggest = (env, vid, uid, cat, name) =>
  one(env, "INSERT INTO subcat_suggest(venue_id, user_id, cat, name, created) VALUES (?, ?, ?, ?, ?) RETURNING *", vid, uid, cat, name, Date.now());
export const getSuggest = (env, id) => one(env, "SELECT * FROM subcat_suggest WHERE id = ?", id);
export const doneSuggest = (env, id) => run(env, "UPDATE subcat_suggest SET done = 1 WHERE id = ?", id);
export const addSubcat = (env, key, cat, ru, uz) =>
  run(env, "INSERT OR IGNORE INTO subcats(key, cat, ru, uz, created) VALUES (?, ?, ?, ?, ?)", key, cat, ru, uz, Date.now());
// venues that need a reminder: no point or no category; once per 3 days (nag_at holds the last one)
export const venuesToNag = (env, now) => all(env, `SELECT * FROM venues WHERE COALESCE(deleted, 0) = 0 AND active = 1
  AND (lat IS NULL OR category IS NULL) AND COALESCE(nag_at, 0) < ? AND created < ? LIMIT 30`, now - 3 * 86400000, now - 86400000);
