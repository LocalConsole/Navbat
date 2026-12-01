// All SQL lives here.
import { startsAt } from "./time.js";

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
// /delete_my_data: personal fields go, bookings keep only anonymous times (venues' history stays consistent)
export async function forgetUser(env, uid) {
  await run(env, "UPDATE users SET name = '—', username = NULL, phone = NULL, state = NULL WHERE id = ?", uid);
  await run(env, "UPDATE bookings SET client_name = '—', client_phone = NULL WHERE user_id = ?", uid);
}
export const getUser =(env, uid) => one(env, "SELECT * FROM users WHERE id = ?", uid);

// ---------- venues
const searchText = v => [v.name, v.city, v.address].filter(Boolean).join(" ").toLowerCase();

export async function createVenue(env, uid, d, tz) {
  const v = { name: d.name, city: d.city || null, address: d.address || null };
  return one(env,
    `INSERT INTO venues(owner_id, name, category, city, address, phone, open_min, close_min, days_off, capacity, tz, search, created, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    uid, d.name, d.category || "other", v.city, v.address, d.phone || null, d.open_min ?? 540, d.close_min ?? 1080,
    d.days_off || "", d.capacity || 1, tz, searchText(v), Date.now(), d.description || null);
}
export const getVenue = (env, id) => one(env, "SELECT * FROM venues WHERE id = ? AND COALESCE(deleted, 0) = 0", id);
export const ownerVenues = (env, uid) => all(env, "SELECT * FROM venues WHERE owner_id = ? AND COALESCE(deleted, 0) = 0 ORDER BY id", uid);

const EDITABLE = ["open_min", "close_min", "days_off", "capacity", "active", "schedule", "slots", "break_start", "break_end",
  "lead", "horizon", "closed", "step", "name", "category", "city", "address", "phone", "deleted", "description", "photo"];
export async function updateVenue(env, id, fields) {
  const keys = Object.keys(fields).filter(k => EDITABLE.includes(k));
  if (!keys.length) return;
  await run(env, `UPDATE venues SET ${keys.map(k => k + " = ?").join(", ")} WHERE id = ?`, ...keys.map(k => fields[k]), id);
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
const OPEN = "v.active = 1 AND COALESCE(v.deleted, 0) = 0 AND EXISTS (SELECT 1 FROM services s WHERE s.venue_id = v.id AND s.active = 1)";
export const venuesByCat = (env, cat, limit = 30) =>
  all(env, `SELECT v.* FROM venues v WHERE ${OPEN} AND v.category = ? ORDER BY v.id DESC LIMIT ?`, cat, limit);
export async function searchVenues(env, words, cat = null, limit = 10) {
  const ws = words.map(w => w.toLowerCase().replace(/[%_]/g, "")).filter(w => w.length >= 2).slice(0, 4);
  if (!ws.length && !cat) return [];
  const where = ws.map(() => "v.search LIKE ?");
  const args = ws.map(w => `%${w}%`);
  if (cat) { where.push("v.category = ?"); args.push(cat); }
  return all(env, `SELECT v.* FROM venues v WHERE ${OPEN} AND ${where.join(" AND ")} ORDER BY v.id DESC LIMIT ?`, ...args, limit);
}

// ---------- services
export const services = (env, vid) => all(env, "SELECT * FROM services WHERE venue_id = ? AND active = 1 ORDER BY id", vid);
export const getService = (env, id) => one(env, "SELECT * FROM services WHERE id = ?", id);
export const addService = (env, vid, s) =>
  one(env, "INSERT INTO services(venue_id, name, duration, price) VALUES (?, ?, ?, ?) RETURNING *", vid, s.name, s.duration, s.price || 0);
export const deleteService = (env, id) => run(env, "UPDATE services SET active = 0 WHERE id = ?", id);

// ---------- bookings
export const dayBookings = (env, vid, date) =>
  all(env, "SELECT start_min, end_min FROM bookings WHERE venue_id = ? AND date = ? AND status = 'active'", vid, date);

// One statement = atomic in D1: two clients pressing the same time at once can't both get it.
// Returns the new booking id, or "taken" / "mine" / "limit".
export async function book(env, { venue, service, uid, date, start, name, phone }) {
  const end = start + service.duration, at = startsAt(date, start, venue.tz);
  const active = await one(env, "SELECT COUNT(*) n FROM bookings WHERE user_id = ? AND status = 'active' AND starts_at > ?", uid, Date.now());
  if ((active?.n || 0) >= 10) return "limit";
  // the same client can't be in two places at once (any venue)
  const mine = await one(env,
    "SELECT 1 FROM bookings WHERE user_id = ? AND status = 'active' AND starts_at < ? AND starts_at + (end_min - start_min) * 60000 > ?",
    uid, at + service.duration * 60000, at);
  if (mine) return "mine";
  const r = await env.DB.prepare(
    `INSERT INTO bookings(venue_id, service_id, user_id, date, start_min, end_min, starts_at, client_name, client_phone, created, reminded)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
     WHERE (SELECT COUNT(*) FROM bookings WHERE venue_id = ?1 AND date = ?4 AND status = 'active' AND start_min < ?6 AND end_min > ?5)
         < (SELECT capacity FROM venues WHERE id = ?1 AND active = 1)
     RETURNING id`).bind(venue.id, service.id, uid, date, start, end, at, name, phone || null, Date.now(),
       at - Date.now() < 75 * 60000 ? 1 : 0)   // booked less than ~an hour ahead: no reminder needed
    .first();
  return r ? r.id : "taken";
}

const BOOKING = `SELECT b.*, v.name venue, v.owner_id, v.tz, v.address, s.name service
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
  ((await run(env, "UPDATE bookings SET status = ? WHERE id = ? AND status = 'active'", status, id)).meta?.changes || 0) > 0;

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
  for (const tbl of ["users", "venues", "services", "bookings", "messages"]) out[tbl] = await all(env, `SELECT * FROM ${tbl} ORDER BY 1`);
  return out;
}

// ---------- meta
export const getMeta = async (env, k) => (await one(env, "SELECT v FROM meta WHERE k = ?", k))?.v ?? null;
export const setMeta = (env, k, v) => run(env, "INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, String(v));

// ---------- Mini App helpers
export const updateService = (env, id, s) =>
  run(env, "UPDATE services SET name = ?, duration = ?, price = ? WHERE id = ? AND active = 1", s.name, s.duration, s.price || 0, id);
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
