// JSON API for the Navbat Mini App (src/app.html) and the Android app.
// Mini App calls are signed by Telegram initData (auth.js); the app sends "Authorization: Bearer nv_…" (a session token).
// The same database, booking rules and notifications as the chat bot (core.js).
import { checkInitData } from "./auth.js";
import * as db from "./db.js";
import { t, tx, CATS, CAT_ICON } from "./texts.js";
import { localNow, addDays, weekday, isDate, openDays, freeSlots, fmtMin, fmtDate, week, closedDates, customSlots, dayHours, tablesOf, maxGuests } from "./time.js";
import { normPhone } from "./ai.js";
import { send, ik, btn, link, esc, tg, tgFile, botUsername } from "./tg.js";
import { toAdmin, userRef } from "./admin.js";
import { log } from "./log.js";
import * as core from "./core.js";
import { appPublic, appSession } from "./appauth.js";
import { catTree, fullTree, extraSubs, parseSubs, isCat } from "./cats.js";
import * as trust from "./trust.js";
import { revGeo } from "./geo.js";

// the filter tree (only non-empty) + every category for owners
async function cats(env) {
  const extra = await extraSubs(env);
  return { tree: catTree(await db.openCats(env), extra), all: fullTree(extra) };
}
// a point is required for a new venue
const point = b => core.validPoint(b?.lat, b?.lng) ? { lat: +(+b.lat).toFixed(6), lng: +(+b.lng).toFixed(6) } : null;

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const fail = (status, error) => json({ ok: false, error }, status);
const tzOf = env => +(env.DEFAULT_TZ ?? 300) || 0;
const str = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const int = (v, a, b) => { const n = Math.round(+v); return Number.isFinite(n) && n >= a && n <= b ? n : null; };

const STEPS = [15, 20, 30, 45, 60], LEADS = [0, 15, 60, 120, 1440], HORIZONS = [7, 14, 30, 60];
const dayLabel = core.dayLabel;
const venueLink = async (env, v) => `https://t.me/${await botUsername(env)}?start=v${v.id}`;
const base = (env, origin) => (env.PUBLIC_URL || origin).replace(/\/$/, "");

async function auth(req, env) {
  const a = req.headers.get("Authorization") || "";
  if (a.startsWith("Bearer ")) return appSession(env, a.slice(7), req.headers.get("X-App-Version"));
  let from = null;
  if (env.DEV_USER && a.startsWith("dev")) from = { id: +(a.split(" ")[1] || env.DEV_USER), first_name: "Dev " + (a.split(" ")[1] || env.DEV_USER), language_code: "ru" };
  else if (a.startsWith("tma ")) from = await checkInitData(a.slice(4), env.BOT_TOKEN);
  if (!from) return null;
  const u = await db.upsertUser(env, from);
  if (!u.lang_set && /^uz/.test(from.language_code || "")) { await db.setLang(env, u.id, "uz"); u.lang = "uz"; }
  return u;
}

// what a client sees about a venue
export function publicVenue(v, svcs, origin, env) {
  const w = week(v);
  return {
    id: v.id, name: v.name, category: v.category, subs: parseSubs(v.subs), city: v.city, address: v.address, phone: v.phone, description: v.description,
    logo: v.photo ? `${base(env, origin)}/logo/${v.id}?${v.photo.slice(-8)}` : null, active: !!v.active && !v.hidden && !v.deleted,
    onCheck: !!v.hidden, week: w, breakStart: v.break_start, breakEnd: v.break_end,
    lat: v.lat ?? null, lng: v.lng ?? null, rating: v.rating_n ? Math.round(v.rating_sum / v.rating_n * 10) / 10 : null, ratingN: v.rating_n || 0,
    step: v.step || 30, lead: v.lead ?? 15, horizon: v.horizon || 14, slots: customSlots(v), closed: closedDates(v), tz: v.tz, capacity: v.capacity || 1, tables: tablesOf(v),
    services: svcs.map(s => ({ id: s.id, name: s.name, duration: s.duration, price: s.price })),
  };
}
// everything the owner can change
function ownerVenue(v, svcs, origin, env) {
  return {
    ...publicVenue(v, svcs, origin, env), step: v.step || 30, capacity: v.capacity || 1, lead: v.lead ?? 15, horizon: v.horizon || 14,
    slots: customSlots(v), closed: closedDates(v).filter(d => d >= localNow(v.tz).date), tz: v.tz, checkin: !!v.checkin, needPoint: v.lat == null, needCat: !v.category,
  };
}

function cleanWeek(w) {
  if (!w || typeof w !== "object") return null;
  const out = {};
  for (let d = 0; d < 7; d++) {
    const x = w[d];
    if (x == null || x === false) { out[d] = null; continue; }
    const a = int(x[0], 0, 1439), b = int(x[1], 1, 1440);
    if (a == null || b == null || a >= b) return null;
    out[d] = [a, b];
  }
  return Object.values(out).some(Boolean) ? out : null;
}
// seats per table: [2, 2, 4, 6]; [] = no table booking. null = not understood
export function cleanTables(t) {
  if (t == null || (Array.isArray(t) && !t.length)) return [];
  if (!Array.isArray(t) || t.length > 100) return null;
  const out = t.map(x => int(x, 1, 50));
  return out.some(x => x == null) ? null : out;
}
// a new cafe gets a usual hall: 2 tables for 2, 2 for 4, one for 6; the booking holds a table 2 hours
export const FOOD_TABLES = [2, 2, 4, 4, 6];
// guests from a request: 1..50 (2 when the old Mini App does not send it); more than the biggest table → no free slots
const guestsOf = (v, g) => int(g, 1, 50) || 2;
function cleanService(s) {
  const name = str(s?.name, 60), duration = int(s?.duration, 5, 600), price = int(s?.price || 0, 0, 1e9);
  return name.length >= 2 && duration != null && price != null ? { name, duration, price } : null;
}

// ---------- notifications (same texts as the chat bot)
async function notifyBooked(env, u, v, s, date, min, id, src, extra = {}) {
  const day = dayLabel(u.lang, date, localNow(v.tz).date);
  if (u.id > 0 && src === "mini") await send(env, u.id, t(u.lang, "booked", v, core.svcWith(u.lang, s, extra.guests), day, fmtMin(min)));   // the app shows its own ticket
  await core.bookedNotify(env, u, v, s, date, min, id, src === "mini" ? " (Mini App)" : " (📱 приложение)", extra);
}
const mapBooking = (b, reviewed) => ({ id: b.id, waitConfirm: b.status === "active" && b.confirm === 0, venueId: b.venue_id, venue: b.venue, address: b.address, service: b.service, date: b.date, start: b.start_min, end: b.end_min,
  guests: b.guests || null, table: b.table_no || null,
  startsAt: b.starts_at, status: b.status, canCancel: b.status === "active" && b.starts_at > Date.now(),
  canReview: b.status === "active" && core.visitEnded(b) && !reviewed?.has(b.id) && b.starts_at > Date.now() - 30 * 86400000, reviewed: !!reviewed?.has(b.id), updated: b.updated || 0 });

// what an owner sees about a booking (day list and the app's sync)
const MARK_MS = trust.MARK_HOURS * 3600000;
function ownerBooking(b, marks = {}) {
  const now = Date.now(), end = b.starts_at + (b.end_min - b.start_min) * 60000;
  return { id: b.id, date: b.date, start: b.start_min, end: b.end_min, service: b.service, guests: b.guests || null, table: b.table_no || null,
    name: b.client_name, phone: b.client_phone, app: b.user_id < 0, status: b.status, startsAt: b.starts_at, updated: b.updated || 0,
    waitConfirm: b.status === "active" && b.confirm === 0, came: !!b.came, mark: marks[b.id] || null,
    canCancel: b.status === "active" && b.starts_at > now,
    canMark: ["active", "noshow"].includes(b.status) && b.starts_at <= now && now <= end + MARK_MS && !marks[b.id],
    canNoShow: b.status === "active" && b.starts_at <= now && now <= end + MARK_MS && !marks[b.id] };
}
async function ownerMarksOf(env, ids) {
  if (!ids.length) return {};
  const out = {};
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const rows = (await env.DB.prepare(`SELECT booking_id, kind, text FROM client_marks WHERE removed = 0 AND kind IN ('noshow','late','conflict','good') AND booking_id IN (${part.map(() => "?").join(",")})`).bind(...part).all()).results || [];
    for (const r of rows) out[r.booking_id] = { kind: r.kind, text: r.text };
  }
  return out;
}

export async function handleApi(req, env, ctx, depth = 0) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/^\/api/, "");
  const M = req.method;
  // the app before it has an account: config, register, recover
  const pub = await appPublic(req, env, p, M);
  if (pub) return pub;
  const u = await auth(req, env);
  if (!u) return fail(401, "auth");
  const src = (req.headers.get("Authorization") || "").startsWith("Bearer ") ? "app" : "mini";
  const body = M === "POST" || M === "PUT" || M === "DELETE" ? (req.headers.get("Content-Type") || "").startsWith("application/json") ? await req.json().catch(() => ({})) : null : null;
  const bg = promise => ctx.waitUntil(promise.catch(e => log(env, "error", "api.notify", (e && e.stack) || String(e))));
  let m;

  // ---------- Android app: account, push, inbox, sync, offline queue
  if (p.startsWith("/app/")) {
    const r = await appRoutes(req, env, ctx, u, p, M, body, url, depth);
    if (r) return r;
  }

  // ---------- common
  if (p === "/geo" && M === "GET") return json({ ok: true, ...(await revGeo(url.searchParams.get("lat"), url.searchParams.get("lng"), url.searchParams.get("lang") || u.lang, ctx)) });
  if (p === "/me" && M === "GET") {
    const T = tx(u.lang);
    const c = await cats(env);
    return json({ ok: true, user: { id: u.id, name: u.name, phone: u.phone, lang: u.lang || "ru", telegram: u.id > 0, username: u.username || null, consent: u.consent || null },
      tree: c.tree, allCats: c.all, trust: await trust.myTrust(env, u.id), cats: CATS, catIcons: CAT_ICON,
      catNames: { ru: tx("ru").cat, uz: tx("uz").cat }, wd: { ru: tx("ru").wd, uz: tx("uz").wd }, owner: (await db.ownerVenues(env, u.id)).length, today: localNow(tzOf(env)).date, bot: await botUsername(env), base: base(env, url.origin), off: T.off });
  }
  if (p === "/lang" && M === "POST") {
    if (!["ru", "uz"].includes(body?.lang)) return fail(400, "lang");
    await db.setLang(env, u.id, body.lang);
    return json({ ok: true });
  }

  // ---------- client: find
  if (p === "/venues" && M === "GET") {
    const cat = CATS.includes(url.searchParams.get("cat")) ? url.searchParams.get("cat") : null;
    const sub = cat ? str(url.searchParams.get("sub"), 30) || null : null;
    const q = str(url.searchParams.get("q"), 60);
    const near = (url.searchParams.get("near") || "").split(",");
    const list = near.length === 2 && core.validPoint(near[0], near[1]) ? await core.nearVenues(env, near[0], near[1], 30)
      : q ? await db.searchVenues(env, q.split(/\s+/), cat, 30, sub) : cat ? await db.venuesByCat(env, cat, 40, sub) : await db.openVenues(env, 40);
    const counts = await db.venueSvcCounts(env, list.map(v => v.id));
    return json({ ok: true, venues: list.map(v => ({ id: v.id, name: v.name, category: v.category, subs: parseSubs(v.subs), city: v.city, address: v.address,
      logo: v.photo ? `${base(env, url.origin)}/logo/${v.id}?${v.photo.slice(-8)}` : null, services: counts[v.id]?.n || 0, from: counts[v.id]?.p || 0,
      rating: v.rating_n ? Math.round(v.rating_sum / v.rating_n * 10) / 10 : null, ratingN: v.rating_n || 0, lat: v.lat ?? null, lng: v.lng ?? null, km: v.km ?? null })) });
  }
  if ((m = p.match(/^\/venues\/(\d+)$/)) && M === "GET") {
    const v = await db.getVenue(env, +m[1]);
    if (!v) return fail(404, "venue");
    const svcs = await db.services(env, v.id);
    const days = v.active && !v.hidden ? openDays(v) : [];
    return json({ ok: true, venue: { ...publicVenue(v, svcs, url.origin, env), days, today: localNow(v.tz).date, mine: v.owner_id === u.id } });
  }
  if (p === "/slots" && M === "GET") {
    const s = await db.getService(env, +url.searchParams.get("service"));
    const v = s && s.active ? await db.getVenue(env, s.venue_id) : null;
    const date = url.searchParams.get("date");
    if (!v || !v.active || v.hidden || !isDate(date)) return fail(404, "service");
    const guests = guestsOf(v, url.searchParams.get("guests"));
    const slots = openDays(v).includes(date) ? freeSlots(v, s.duration, date, await db.dayBookings(env, v.id, date), Date.now(), v.lead ?? 15, guests) : [];
    return json({ ok: true, slots, guests });
  }
  if (p === "/book" && M === "POST") {
    const s = await db.getService(env, int(body?.service, 1, 1e12));
    const v = s && s.active ? await db.getVenue(env, s.venue_id) : null;
    const date = body?.date, start = int(body?.start, 0, 1439);
    if (!v || !v.active || v.hidden) return fail(404, "venue");
    if (!isDate(date) || start == null) return fail(400, "time");
    let name = str(body.name, 80) || (u.name !== "—" ? u.name : "");
    let phone = u.phone || null;
    if (body.phone) { phone = normPhone(body.phone); if (!phone) return fail(400, "phone"); }
    // app users have no Telegram: the owner reaches them by phone, so name + phone are required
    if (u.id < 0 && (!phone || name.length < 2)) return fail(400, "phone_required");
    if (phone && phone !== u.phone) await db.setPhone(env, u.id, phone);
    if (u.id < 0 && name !== u.name) await db.setName(env, u.id, name);
    name = name || u.name;
    let confirm = 1, score = 100;
    if (v.owner_id !== u.id) {
      const can = await trust.canBook(env, u.id);
      if (!can.ok) return json({ ok: false, error: can.error, until: can.until || null, score: can.score, message: trust.refuseText(u.lang, can) }, 403);
      confirm = can.confirm; score = can.score;
    }
    const guests = tablesOf(v).length ? guestsOf(v, body.guests) : null;
    const slots = openDays(v).includes(date) ? freeSlots(v, s.duration, date, await db.dayBookings(env, v.id, date), Date.now(), v.lead ?? 15, guests || 1) : [];
    const r = slots.includes(start) ? await db.book(env, { venue: v, service: s, uid: u.id, date, start, name, phone, guests, confirm }) : "taken";
    if (typeof r === "string") return fail(409, r);
    const nb = await db.getBooking(env, r);
    bg(notifyBooked(env, { ...u, name, phone }, v, s, date, start, r, src, { guests, table: nb?.table_no, pending: !confirm, score }));
    return json({ ok: true, id: r, booking: mapBooking(nb), waitConfirm: !confirm, notice: confirm ? null : trust.tt(u.lang).needConfirm(score) });
  }
  if (p === "/my" && M === "GET") {
    const up = await db.userBookings(env, u.id), hist = await db.userHistory(env, u.id);
    const rev = await db.userReviewedIds(env, u.id, hist.map(b => b.id));
    return json({ ok: true, upcoming: up.map(b => mapBooking(b, rev)), history: hist.map(b => mapBooking(b, rev)), trust: await trust.myTrust(env, u.id) });
  }
  if (p === "/me/trust" && M === "GET") return json({ ok: true, trust: await trust.myTrust(env, u.id) });
  if ((m = p.match(/^\/me\/marks\/(\d+)\/dispute$/)) && M === "POST") {
    const r = await trust.dispute(env, u, +m[1], body?.text);
    return r.error ? fail(r.error === "exists" ? 409 : 404, r.error) : json({ ok: true });
  }
  if ((m = p.match(/^\/my\/(\d+)\/cancel$/)) && M === "POST") {
    const b = await db.getBooking(env, +m[1]);
    if (!b || b.user_id !== u.id) return fail(404, "booking");
    if (b.status !== "active" || b.starts_at <= Date.now()) return fail(409, "past");
    if (await db.cancelBooking(env, b.id, "cancelled_client")) bg(core.clientCancelledNotify(env, b, u).then(() => trust.onClientCancel(env, b)));
    return json({ ok: true });
  }

  // ---------- reviews and complaints
  if ((m = p.match(/^\/venues\/(\d+)\/reviews$/)) && M === "GET")
    return json({ ok: true, reviews: (await db.venueReviews(env, +m[1], 30)).map(r => ({ id: r.id, stars: r.stars, text: r.text, reply: r.reply, created: r.created, name: r.name || "—" })) });
  if (p === "/reviews" && M === "POST") {
    const r = await core.addReview(env, u, int(body?.booking, 1, 1e12), body?.stars, body?.text);
    if (r.error) return fail(r.error === "exists" || r.error === "not_yet" ? 409 : 400, r.error);
    return json({ ok: true, id: r.review.id });
  }
  if ((m = p.match(/^\/reviews\/(\d+)\/report$/)) && M === "POST") {
    const r = await core.reportReview(env, u, +m[1]);
    return r.error ? fail(r.error === "limit" ? 429 : 404, r.error) : json({ ok: true });
  }
  if ((m = p.match(/^\/venues\/(\d+)\/complaint$/)) && M === "POST") {
    const r = await core.complain(env, u, +m[1], body?.reason, body?.text);
    if (r.error) return fail({ venue: 404, own: 403, reason: 400, limit: 429, exists: 409 }[r.error] || 400, r.error);
    return json({ ok: true });
  }

  // ---------- owner
  if (p === "/owner" && M === "GET") {
    const vs = await db.ownerVenues(env, u.id);
    const out = [];
    for (const v of vs) out.push({ id: v.id, name: v.name, category: v.category, active: !!v.active,
      logo: v.photo ? `${base(env, url.origin)}/logo/${v.id}?${v.photo.slice(-8)}` : null, today: await db.countDay(env, v.id, localNow(v.tz).date),
      services: (await db.services(env, v.id)).length });
    return json({ ok: true, venues: out, max: 5 });
  }
  if (p === "/owner/venues" && M === "POST") {
    if ((await db.ownerVenues(env, u.id)).length >= 5) return fail(403, "max");
    const name = str(body?.name, 60);
    if (name.length < 2) return fail(400, "name");
    const w = cleanWeek(body.week) || cleanWeek({ 1: [540, 1080], 2: [540, 1080], 3: [540, 1080], 4: [540, 1080], 5: [540, 1080], 6: [540, 1080], 0: null });
    if (!isCat(body.category)) return fail(400, "category");
    const category = body.category;
    const subs = await core.cleanSubs(env, category, body.subs);
    const pt = point(body);
    if (!pt) return fail(400, "point");   // 1.0.2: a new venue needs a point on the map
    const tables = cleanTables(body.tables) ?? [];
    const svcs = (Array.isArray(body.services) ? body.services : []).map(cleanService).filter(Boolean).slice(0, 30);
    // a cafe needs no "services" from the owner: one "table" booking of 2 hours
    if (!svcs.length && category === "food") svcs.push({ name: tx(u.lang).tableSvc, duration: 120, price: 0 });
    if (!svcs.length) return fail(400, "services");
    const phone = body.phone ? normPhone(body.phone) : null;
    if (u.id < 0 && !phone) return fail(400, "phone");   // app owners: clients must be able to call
    const v = await db.createVenue(env, u.id, { name, category, subs, tables: tables.length ? tables : category === "food" ? FOOD_TABLES : [], city: str(body.city, 40) || null,
      address: str(body.address, 110) || null, phone, open_min: 540, close_min: 1080, days_off: "", capacity: int(body.capacity, 1, 50) || 1,
      description: str(body.description, 300) || null, ...pt }, tzOf(env));
    await db.updateVenue(env, v.id, { schedule: JSON.stringify(w) });
    for (const s of svcs) await db.addService(env, v.id, s);
    const l = await venueLink(env, v);
    if (str(body.ownSub, 40).length >= 2) bg(core.suggestSub(env, u, v, body.ownSub));
    bg(toAdmin(env, `🏪 <b>Новое заведение</b> #${v.id} (${src === "app" ? "📱 приложение" : "Mini App"})\n${CAT_ICON[v.category] || "✨"} ${esc(v.name)}` + (v.city ? ` · ${esc(v.city)}` : "") +
      (v.phone ? `\n📞 ${esc(v.phone)}` : "") + `\n✂️ Услуг: ${svcs.length}\n👤 ${u.id > 0 ? userRef(u.name, u.username, u.id) : esc(u.name) + " 📱"}\n🔗 ${l}`, { uid: u.id }));
    return json({ ok: true, id: v.id, link: l });
  }

  if ((m = p.match(/^\/owner\/v\/(\d+)(\/.*)?$/))) {
    const v = await db.getVenue(env, +m[1]);
    if (!v || v.owner_id !== u.id) return fail(404, "venue");
    const sub = m[2] || "";
    const today = localNow(v.tz).date;

    if (sub === "" && M === "GET") {
      const svcs = await db.services(env, v.id);
      const l = await venueLink(env, v);
      return json({ ok: true, venue: { ...ownerVenue(v, svcs, url.origin, env), link: l, qr: `${base(env, url.origin)}/qr/${v.id}.png`, card: `${base(env, url.origin)}/card/${v.id}?l=${u.lang}`,
        today, upcoming: await db.venueUpcoming(env, v.id, today), reviews: await db.venueReviews(env, v.id, 30) } });
    }
    if (sub === "/day" && M === "GET") {
      const date = url.searchParams.get("date");
      if (!isDate(date)) return fail(400, "date");
      const list = await db.venueDay(env, v.id, date);
      const users = {}, cards = {};
      for (const b of list) if (!users[b.user_id]) { users[b.user_id] = await db.getUser(env, b.user_id); cards[b.user_id] = await trust.clientCard(env, b.user_id); }
      const marks = await ownerMarksOf(env, list.map(b => b.id));
      return json({ ok: true, date, open: !!dayHours(v, date), checkin: !!v.checkin, bookings: list.map(b => ({ ...ownerBooking(b, marks), username: users[b.user_id]?.username || null, userId: b.user_id,
        client: cards[b.user_id] })) });
    }
    if (sub === "" && M === "PUT") {
      const f = {}, b = body || {};
      if ("name" in b) { const x = str(b.name, 60); if (x.length < 2) return fail(400, "name"); f.name = x; }
      if ("category" in b) { if (!isCat(b.category)) return fail(400, "category"); f.category = b.category; if (b.category !== v.category && !("subs" in b)) f.subs = null; }
      if ("subs" in b) { const ss = await core.cleanSubs(env, f.category || v.category, b.subs); f.subs = ss.length ? ss.join(",") : null; }
      if ("checkin" in b) f.checkin = b.checkin ? 1 : 0;
      if ("city" in b) f.city = str(b.city, 40) || null;
      if ("address" in b) f.address = str(b.address, 110) || null;
      if ("phone" in b) { if (b.phone && !normPhone(b.phone)) return fail(400, "phone"); f.phone = b.phone ? normPhone(b.phone) : null; }
      if ("description" in b) f.description = str(b.description, 300) || null;
      if ("week" in b) { const w = cleanWeek(b.week); if (!w) return fail(400, "week"); f.schedule = JSON.stringify(w); }
      if ("break" in b) {
        if (!b.break) { f.break_start = null; f.break_end = null; }
        else { const x = int(b.break[0], 0, 1439), y = int(b.break[1], 1, 1440); if (x == null || y == null || x >= y) return fail(400, "break"); f.break_start = x; f.break_end = y; }
      }
      if ("step" in b) { if (!STEPS.includes(+b.step)) return fail(400, "step"); f.step = +b.step; }
      if ("capacity" in b) { const c = int(b.capacity, 1, 50); if (c == null) return fail(400, "capacity"); f.capacity = c; }
      if ("lead" in b) { if (!LEADS.includes(+b.lead)) return fail(400, "lead"); f.lead = +b.lead; }
      if ("horizon" in b) { if (!HORIZONS.includes(+b.horizon)) return fail(400, "horizon"); f.horizon = +b.horizon; }
      if ("slots" in b) { const s = (Array.isArray(b.slots) ? b.slots : []).map(x => int(x, 0, 1439)); if (s.some(x => x == null) || s.length > 48) return fail(400, "slots"); f.slots = [...new Set(s)].sort((a, c) => a - c).join(","); }
      if ("closed" in b) { const c = (Array.isArray(b.closed) ? b.closed : []).filter(d => isDate(d) && d >= today); f.closed = [...new Set(c)].sort().slice(0, 120).join(","); }
      if ("active" in b) f.active = b.active ? 1 : 0;
      if ("tables" in b) { const tb = cleanTables(b.tables); if (tb == null) return fail(400, "tables"); f.tables = tb.length ? JSON.stringify(tb) : null; }
      if ("lat" in b || "lng" in b) {
        if (!core.validPoint(b.lat, b.lng)) return fail(400, "point");   // the point can be moved, not removed
        f.lat = +(+b.lat).toFixed(6); f.lng = +(+b.lng).toFixed(6);
      }
      await db.updateVenue(env, v.id, f);
      const nv = await db.getVenue(env, v.id);
      // how many existing bookings fall on newly closed dates (the owner decides what to do with them)
      const clash = f.closed ? await db.countOnDates(env, v.id, closedDates(nv)) : 0;
      return json({ ok: true, venue: ownerVenue(nv, await db.services(env, v.id), url.origin, env), clash });
    }
    if (sub === "" && M === "DELETE") {
      await core.cancelVenueFuture(env, v);
      await db.updateVenue(env, v.id, { active: 0, deleted: 1 });
      return json({ ok: true });
    }
    if (sub === "/services" && M === "POST") {
      const s = cleanService(body);
      if (!s) return fail(400, "service");
      if ((await db.services(env, v.id)).length >= 30) return fail(403, "max");
      return json({ ok: true, service: await db.addService(env, v.id, s) });
    }
    if ((m = sub.match(/^\/services\/(\d+)$/))) {
      const s = await db.getService(env, +m[1]);
      if (!s || s.venue_id !== v.id || !s.active) return fail(404, "service");
      if (M === "DELETE") {
        if ((await db.services(env, v.id)).length <= 1) return fail(409, "last");
        await db.deleteService(env, s.id); return json({ ok: true });
      }
      if (M === "PUT") { const c = cleanService(body); if (!c) return fail(400, "service"); await db.updateService(env, s.id, c); return json({ ok: true }); }
    }
    if (sub === "/logo" && M === "POST") {
      const type = (req.headers.get("Content-Type") || "").split(";")[0];
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return fail(415, "type");
      const bytes = await req.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 5e6) return fail(413, "size");
      // Telegram keeps the file: we send it to the owner's own chat and store its file_id (as the bot does).
      // App users have no chat: the photo goes to the files chat (FILES_CHAT) or the admin chat.
      const chat = u.id > 0 ? u.id : +(env.FILES_CHAT || await db.getMeta(env, "admin_chat") || 0);
      if (!chat) return fail(503, "no_storage");
      const r = await tgFile(env, "sendPhoto", { chat_id: chat, caption: (u.id > 0 ? t(u.lang, "saved") + " — " : "🖼 logo #" + v.id + " ") + v.name, disable_notification: true },
        { field: "photo", name: "logo." + type.split("/")[1], bytes: new Uint8Array(bytes), type });
      const fid = r.ok ? r.result.photo?.at(-1)?.file_id : null;
      if (!fid) { await log(env, "warn", "api.logo", `${r.error_code} ${r.description}`); return fail(502, "telegram"); }
      await db.updateVenue(env, v.id, { photo: fid });
      return json({ ok: true, logo: `${base(env, url.origin)}/logo/${v.id}?${fid.slice(-8)}` });
    }
    if (sub === "/suggest" && M === "POST") {
      const r = await core.suggestSub(env, u, v, body?.name);
      return r.error ? fail(r.error === "limit" ? 429 : 400, r.error) : json({ ok: true });
    }
    if (sub === "/logo" && M === "DELETE") { await db.updateVenue(env, v.id, { photo: null }); return json({ ok: true }); }
  }

  if ((m = p.match(/^\/owner\/booking\/(\d+)\/cancel$/)) && M === "POST") {
    const b = await db.getBooking(env, +m[1]);
    if (!b || b.owner_id !== u.id) return fail(404, "booking");
    if (b.status !== "active") return json({ ok: true });
    if (await db.cancelBooking(env, b.id, "cancelled_venue")) bg(core.venueCancelledNotify(env, b));
    return json({ ok: true });
  }
  // a visit: came / noshow / late / conflict / good (+ text only venues see)
  if ((m = p.match(/^\/owner\/booking\/(\d+)\/(noshow|mark)$/)) && M === "POST") {
    const b = await db.getBooking(env, +m[1]);
    if (!b || b.owner_id !== u.id) return fail(404, "booking");
    const r = await trust.ownerMark(env, u, b, m[2] === "noshow" ? "noshow" : body?.kind, body?.text);
    if (r.error) return fail(r.error === "booking" ? 404 : r.error === "kind" ? 400 : 409, r.error);
    return json({ ok: true });
  }
  if ((m = p.match(/^\/owner\/booking\/(\d+)\/confirm$/)) && M === "POST") {
    const b = await db.getBooking(env, +m[1]);
    const r = await trust.confirmBooking(env, u, b, body?.yes !== false, (l, x) => dayLabel(l, x.date, localNow(x.tz).date));
    return r.error ? fail(404, r.error) : json({ ok: true });
  }
  if ((m = p.match(/^\/owner\/booking\/(\d+)\/client$/)) && M === "GET") {
    const b = await db.getBooking(env, +m[1]);
    if (!b || b.owner_id !== u.id) return fail(404, "booking");
    return json({ ok: true, client: await trust.clientCard(env, b.user_id) });
  }
  if ((m = p.match(/^\/owner\/reviews\/(\d+)\/reply$/)) && M === "POST") {
    const r = await core.replyReview(env, u, +m[1], body?.text);
    if (r.error) return fail(r.error === "exists" ? 409 : r.error === "text" ? 400 : 404, r.error);
    return json({ ok: true });
  }

  return fail(404, "no_route");
}

// ================= Android app routes (/api/app/*) =================
const OPS = /^\/(book|my\/\d+\/cancel|me\/marks\/\d+\/dispute|reviews|reviews\/\d+\/report|venues\/\d+\/complaint|owner\/.+)$/;

async function appRoutes(req, env, ctx, u, p, M, body, url, depth) {
  const origin = url.origin;
  if (p === "/app/consent" && M === "POST") {
    if (!body?.age16 || !str(body.consent, 20)) return fail(400, "consent");
    await db.setConsent(env, u.id, str(body.consent, 20));
    return json({ ok: true });
  }
  if (p === "/app/profile" && M === "POST") {   // name + phone (asked at the first booking)
    const name = str(body?.name, 80), phone = body?.phone ? normPhone(body.phone) : null;
    if (body?.phone && !phone) return fail(400, "phone");
    if (name.length >= 2 && u.id < 0) await db.setName(env, u.id, name);
    if (phone) await db.setPhone(env, u.id, phone);
    return json({ ok: true });
  }
  if (p === "/app/recovery-code" && M === "POST") {
    const code = core.randomCode(12);
    await db.setRecovery(env, u.id, await core.sha256(code));
    return json({ ok: true, code: code.replace(/(.{4})(?=.)/g, "$1-") });
  }
  if (p === "/app/link/start" && M === "POST") {   // → open t.me/<bot>?start=link_<code>, the bot asks "link?"
    if (u.id > 0) return json({ ok: true, linked: true });
    const code = core.randomCode(16);
    await db.addLinkCode(env, code, u.id, "app2tg", 15 * 60000);
    return json({ ok: true, url: `https://t.me/${await botUsername(env)}?start=link_${code}` });
  }
  if (p === "/app/link/code" && M === "POST") {    // the 6 digits the bot gave
    const code = String(body?.code || "").replace(/\D/g, "");
    if (code.length !== 6) return fail(400, "code");
    if ((await db.hit(env, `lc:${u.id}`, 3600000)) > 10) return fail(429, "limit");
    const c = await db.takeLinkCode(env, code, "tg2app");
    if (!c) return fail(404, "code");
    if (u.id < 0) await core.linkAccounts(env, u.id, c.user_id);
    else if (u.id !== c.user_id) return fail(409, "other_account");
    return json({ ok: true, userId: c.user_id });
  }
  if (p === "/app/push-token" && (M === "POST" || M === "DELETE")) {
    const token = str(body?.token, 400);
    if (token.length < 20) return fail(400, "token");
    if (M === "POST") await db.addPush(env, token, u.id); else await db.delPush(env, token);
    return json({ ok: true });
  }
  if (p === "/app/inbox" && M === "GET")
    return json({ ok: true, items: (await db.inboxSince(env, u.id, +url.searchParams.get("since") || 0)).map(x => ({ ...x, data: x.data ? JSON.parse(x.data) : {} })) });
  if (p === "/app/inbox/read" && M === "POST") {
    await db.inboxRead(env, u.id, Array.isArray(body?.ids) ? body.ids.map(Number).filter(Number.isInteger) : null);
    return json({ ok: true });
  }

  // everything that changed since the last sync: catalog, my bookings, my venues and their bookings, inbox
  if (p === "/app/sync" && M === "GET") {
    const now = Date.now(), since = Math.max(0, +url.searchParams.get("since") || 0), q = since || -1;
    const changed = url.searchParams.get("catalog") === "0" ? [] : await db.venuesChanged(env, q);
    const svcs = await db.servicesOf(env, changed.map(v => v.id));
    const catalog = changed.map(v => {
      const open = v.active && !v.deleted && !v.hidden && (svcs[v.id] || []).length;
      return open ? publicVenue(v, svcs[v.id], origin, env) : { id: v.id, removed: true };
    });
    const mine = await db.userBookingsSince(env, u.id, q);
    const rev = await db.userReviewedIds(env, u.id, mine.map(b => b.id));
    const owner = [], cards = {};
    for (const v of await db.ownerVenues(env, u.id)) {
      const vs = await db.services(env, v.id);
      const bs = await db.ownerBookingsSince(env, v.id, q, addDays(localNow(v.tz).date, -1));
      const marks = await ownerMarksOf(env, bs.map(b => b.id));
      for (const b of bs) if (!(b.user_id in cards)) cards[b.user_id] = await trust.clientCard(env, b.user_id);
      owner.push({ venue: { ...ownerVenue(v, vs, origin, env), deleted: !!v.deleted },
        bookings: bs.map(b => ({ ...ownerBooking(b, marks), client: cards[b.user_id] })) });
    }
    const inbox = (await db.inboxSince(env, u.id, since)).map(x => ({ ...x, data: x.data ? JSON.parse(x.data) : {} }));
    const c = await cats(env);
    return json({ ok: true, now, full: !since, catalog, my: mine.map(b => mapBooking(b, rev)), owner, inbox, tree: c.tree, allCats: c.all, trust: await trust.myTrust(env, u.id),
      user: { id: u.id, name: u.name, phone: u.phone, lang: u.lang, telegram: u.id > 0, consent: u.consent || null } });
  }

  // offline queue: [{id, method, path, body}] → each runs once (a repeat returns the saved result)
  if (p === "/app/ops" && M === "POST") {
    if (depth) return fail(400, "nested");
    const out = [];
    for (const op of (Array.isArray(body?.ops) ? body.ops : []).slice(0, 50)) {
      const id = str(op?.id, 64), path = String(op?.path || ""), method = String(op?.method || "POST").toUpperCase();
      if (id.length < 8 || !OPS.test(path) || !["POST", "PUT", "DELETE"].includes(method)) { out.push({ id, status: 400, body: { ok: false, error: "op" } }); continue; }
      const saved = await db.getOp(env, id, u.id);
      if (saved) { out.push({ id, ...JSON.parse(saved.result), repeat: true }); continue; }
      const sub = new Request(origin + "/api" + path, { method, headers: { Authorization: req.headers.get("Authorization"), "Content-Type": "application/json",
        "X-App-Version": req.headers.get("X-App-Version") || "" }, body: JSON.stringify(op.body ?? {}) });
      const r = await handleApi(sub, env, ctx, depth + 1);
      const res = { status: r.status, body: await r.json().catch(() => ({})) };
      if (r.status < 500) await db.saveOp(env, id, u.id, JSON.stringify(res));   // server errors are retried later
      out.push({ id, ...res });
    }
    return json({ ok: true, results: out });
  }

  if (p === "/app/logout" && M === "POST") {
    await db.dropSession(env, await core.sha256(req.headers.get("Authorization").slice(7)));
    return json({ ok: true });
  }
  if (p === "/app/delete" && M === "POST") {   // "delete all my data" — really deletes
    if (body?.confirm !== true) return fail(400, "confirm");
    await core.eraseUser(env, u.id);
    return json({ ok: true });
  }
  return null;
}
