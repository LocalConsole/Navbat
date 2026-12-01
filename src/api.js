// JSON API for the Navbat Mini App (src/app.html). Every call is signed by Telegram initData (auth.js).
// The same database, booking rules and notifications as the chat bot.
import { checkInitData } from "./auth.js";
import * as db from "./db.js";
import { t, tx, CATS, CAT_ICON } from "./texts.js";
import { localNow, addDays, weekday, isDate, openDays, freeSlots, fmtMin, fmtDate, week, closedDates, customSlots, dayHours } from "./time.js";
import { normPhone } from "./ai.js";
import { send, ik, btn, link, esc, tg, tgFile, botUsername } from "./tg.js";
import { toAdmin, userRef } from "./admin.js";
import { log } from "./log.js";

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const fail = (status, error) => json({ ok: false, error }, status);
const tzOf = env => +(env.DEFAULT_TZ ?? 300) || 0;
const str = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const int = (v, a, b) => { const n = Math.round(+v); return Number.isFinite(n) && n >= a && n <= b ? n : null; };

const STEPS = [15, 20, 30, 45, 60], LEADS = [0, 15, 60, 120, 1440], HORIZONS = [7, 14, 30, 60];
const who = (name, username, phone, uid) =>
  `<a href="tg://user?id=${uid}">${esc(name || "—")}</a>` + (username ? ` @${esc(username)}` : "") + (phone ? ` · ${esc(phone)}` : "");
function dayLabel(lang, date, today) {
  const T = tx(lang);
  if (date === today) return `${T.today} ${fmtDate(date)}`;
  if (date === addDays(today, 1)) return `${T.tomorrow} ${fmtDate(date)}`;
  return `${T.wd[weekday(date)]} ${fmtDate(date)}`;
}
const venueLink = async (env, v) => `https://t.me/${await botUsername(env)}?start=v${v.id}`;
const base = (env, origin) => (env.PUBLIC_URL || origin).replace(/\/$/, "");

async function auth(req, env) {
  const a = req.headers.get("Authorization") || "";
  let from = null;
  if (env.DEV_USER && a.startsWith("dev")) from = { id: +(a.split(" ")[1] || env.DEV_USER), first_name: "Dev " + (a.split(" ")[1] || env.DEV_USER), language_code: "ru" };
  else if (a.startsWith("tma ")) from = await checkInitData(a.slice(4), env.BOT_TOKEN);
  if (!from) return null;
  const u = await db.upsertUser(env, from);
  if (!u.lang_set && /^uz/.test(from.language_code || "")) { await db.setLang(env, u.id, "uz"); u.lang = "uz"; }
  return u;
}

// what a client sees about a venue
function publicVenue(v, svcs, origin, env) {
  const w = week(v);
  return {
    id: v.id, name: v.name, category: v.category, city: v.city, address: v.address, phone: v.phone, description: v.description,
    logo: v.photo ? `${base(env, origin)}/logo/${v.id}?${v.photo.slice(-8)}` : null, active: !!v.active,
    week: w, breakStart: v.break_start, breakEnd: v.break_end,
    services: svcs.map(s => ({ id: s.id, name: s.name, duration: s.duration, price: s.price })),
  };
}
// everything the owner can change
function ownerVenue(v, svcs, origin, env) {
  return {
    ...publicVenue(v, svcs, origin, env), step: v.step || 30, capacity: v.capacity || 1, lead: v.lead ?? 15, horizon: v.horizon || 14,
    slots: customSlots(v), closed: closedDates(v).filter(d => d >= localNow(v.tz).date), tz: v.tz,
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
function cleanService(s) {
  const name = str(s?.name, 60), duration = int(s?.duration, 5, 600), price = int(s?.price || 0, 0, 1e9);
  return name.length >= 2 && duration != null && price != null ? { name, duration, price } : null;
}

// ---------- notifications (same texts as the chat bot)
async function notifyBooked(env, u, v, s, date, min, id) {
  const day = dayLabel(u.lang, date, localNow(v.tz).date);
  await send(env, u.id, t(u.lang, "booked", v, s, day, fmtMin(min)));
  const owner = await db.getUser(env, v.owner_id), ol = owner?.lang || "ru";
  await send(env, v.owner_id, t(ol, "newBooking", v, s, dayLabel(ol, date, localNow(v.tz).date), fmtMin(min), who(u.name, u.username, u.phone, u.id)),
    ik([[btn(t(ol, "ownerCancelBtn", fmtMin(min)), "OX:" + id)]]));
  await toAdmin(env, `📅 <b>Новая запись</b> #${id} (app)\n🏪 ${esc(v.name)} — ${esc(s.name)}\n🕘 ${fmtDate(date)}, ${fmtMin(min)}\n👤 ${userRef(u.name, u.username, u.id)}`);
}

export async function handleApi(req, env, ctx) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/^\/api/, "");
  const M = req.method;
  const u = await auth(req, env);
  if (!u) return fail(401, "auth");
  const body = M === "POST" || M === "PUT" ? (req.headers.get("Content-Type") || "").startsWith("application/json") ? await req.json().catch(() => ({})) : null : null;
  const bg = promise => ctx.waitUntil(promise.catch(e => log(env, "error", "api.notify", (e && e.stack) || String(e))));
  let m;

  // ---------- common
  if (p === "/me" && M === "GET") {
    const T = tx(u.lang);
    return json({ ok: true, user: { id: u.id, name: u.name, phone: u.phone, lang: u.lang || "ru" }, cats: CATS, catIcons: CAT_ICON,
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
    const q = str(url.searchParams.get("q"), 60);
    const list = q ? await db.searchVenues(env, q.split(/\s+/), cat, 30) : cat ? await db.venuesByCat(env, cat, 40) : await db.openVenues(env, 40);
    const counts = await db.venueSvcCounts(env, list.map(v => v.id));
    return json({ ok: true, venues: list.map(v => ({ id: v.id, name: v.name, category: v.category, city: v.city, address: v.address,
      logo: v.photo ? `${base(env, url.origin)}/logo/${v.id}?${v.photo.slice(-8)}` : null, services: counts[v.id]?.n || 0, from: counts[v.id]?.p || 0 })) });
  }
  if ((m = p.match(/^\/venues\/(\d+)$/)) && M === "GET") {
    const v = await db.getVenue(env, +m[1]);
    if (!v) return fail(404, "venue");
    const svcs = await db.services(env, v.id);
    const days = v.active ? openDays(v) : [];
    return json({ ok: true, venue: { ...publicVenue(v, svcs, url.origin, env), days, today: localNow(v.tz).date, mine: v.owner_id === u.id } });
  }
  if (p === "/slots" && M === "GET") {
    const s = await db.getService(env, +url.searchParams.get("service"));
    const v = s && s.active ? await db.getVenue(env, s.venue_id) : null;
    const date = url.searchParams.get("date");
    if (!v || !v.active || !isDate(date)) return fail(404, "service");
    const slots = openDays(v).includes(date) ? freeSlots(v, s.duration, date, await db.dayBookings(env, v.id, date)) : [];
    return json({ ok: true, slots });
  }
  if (p === "/book" && M === "POST") {
    const s = await db.getService(env, int(body?.service, 1, 1e12));
    const v = s && s.active ? await db.getVenue(env, s.venue_id) : null;
    const date = body?.date, start = int(body?.start, 0, 1439);
    if (!v || !v.active) return fail(404, "venue");
    if (!isDate(date) || start == null) return fail(400, "time");
    const name = str(body.name, 80) || u.name;
    let phone = u.phone || null;
    if (body.phone) { phone = normPhone(body.phone); if (!phone) return fail(400, "phone"); }
    if (phone && phone !== u.phone) await db.setPhone(env, u.id, phone);
    const slots = openDays(v).includes(date) ? freeSlots(v, s.duration, date, await db.dayBookings(env, v.id, date)) : [];
    const r = slots.includes(start) ? await db.book(env, { venue: v, service: s, uid: u.id, date, start, name, phone }) : "taken";
    if (typeof r === "string") return fail(409, r);
    bg(notifyBooked(env, { ...u, name, phone }, v, s, date, start, r));
    return json({ ok: true, id: r });
  }
  if (p === "/my" && M === "GET") {
    const map = b => ({ id: b.id, venueId: b.venue_id, venue: b.venue, address: b.address, service: b.service, date: b.date, start: b.start_min, end: b.end_min,
      status: b.status, canCancel: b.status === "active" && b.starts_at > Date.now() });
    return json({ ok: true, upcoming: (await db.userBookings(env, u.id)).map(map), history: (await db.userHistory(env, u.id)).map(map) });
  }
  if ((m = p.match(/^\/my\/(\d+)\/cancel$/)) && M === "POST") {
    const b = await db.getBooking(env, +m[1]);
    if (!b || b.user_id !== u.id) return fail(404, "booking");
    if (b.status !== "active" || b.starts_at <= Date.now()) return fail(409, "past");
    if (await db.cancelBooking(env, b.id, "cancelled_client")) {
      bg((async () => {
        const owner = await db.getUser(env, b.owner_id);
        await send(env, b.owner_id, t(owner?.lang, "clientCancelled", { name: b.venue }, b.service, fmtDate(b.date), fmtMin(b.start_min), who(u.name, u.username, u.phone, u.id)));
      })());
    }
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
    const svcs = (Array.isArray(body.services) ? body.services : []).map(cleanService).filter(Boolean).slice(0, 30);
    if (!svcs.length) return fail(400, "services");
    const phone = body.phone ? normPhone(body.phone) : null;
    const v = await db.createVenue(env, u.id, { name, category: CATS.includes(body.category) ? body.category : "other", city: str(body.city, 40) || null,
      address: str(body.address, 110) || null, phone, open_min: 540, close_min: 1080, days_off: "", capacity: int(body.capacity, 1, 50) || 1,
      description: str(body.description, 300) || null }, tzOf(env));
    await db.updateVenue(env, v.id, { schedule: JSON.stringify(w) });
    for (const s of svcs) await db.addService(env, v.id, s);
    const l = await venueLink(env, v);
    bg(toAdmin(env, `🏪 <b>Новое заведение</b> #${v.id} (app)\n${CAT_ICON[v.category] || "✨"} ${esc(v.name)}` + (v.city ? ` · ${esc(v.city)}` : "") +
      (v.phone ? `\n📞 ${esc(v.phone)}` : "") + `\n✂️ Услуг: ${svcs.length}\n👤 ${userRef(u.name, u.username, u.id)}\n🔗 ${l}`));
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
        today, upcoming: await db.venueUpcoming(env, v.id, today) } });
    }
    if (sub === "/day" && M === "GET") {
      const date = url.searchParams.get("date");
      if (!isDate(date)) return fail(400, "date");
      const list = await db.venueDay(env, v.id, date);
      const users = {};
      for (const b of list) if (!users[b.user_id]) users[b.user_id] = await db.getUser(env, b.user_id);
      return json({ ok: true, date, open: !!dayHours(v, date), bookings: list.map(b => ({ id: b.id, start: b.start_min, end: b.end_min, service: b.service,
        name: b.client_name, phone: b.client_phone, username: users[b.user_id]?.username || null, userId: b.user_id, canCancel: b.starts_at > Date.now() })) });
    }
    if (sub === "" && M === "PUT") {
      const f = {}, b = body || {};
      if ("name" in b) { const x = str(b.name, 60); if (x.length < 2) return fail(400, "name"); f.name = x; }
      if ("category" in b) { if (!CATS.includes(b.category)) return fail(400, "category"); f.category = b.category; }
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
      await db.updateVenue(env, v.id, f);
      const nv = await db.getVenue(env, v.id);
      // how many existing bookings fall on newly closed dates (the owner decides what to do with them)
      const clash = f.closed ? await db.countOnDates(env, v.id, closedDates(nv)) : 0;
      return json({ ok: true, venue: ownerVenue(nv, await db.services(env, v.id), url.origin, env), clash });
    }
    if (sub === "" && M === "DELETE") {
      for (const bk of await db.futureBookings(env, v.id)) {
        if (await db.cancelBooking(env, bk.id, "cancelled_venue")) {
          const c = await db.getUser(env, bk.user_id);
          bg(send(env, bk.user_id, t(c?.lang, "venueCancelled", { name: v.name }, bk.service, fmtDate(bk.date), fmtMin(bk.start_min))));
        }
      }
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
      // Telegram keeps the file: we send it to the owner's own chat and store its file_id (as the bot does)
      const r = await tgFile(env, "sendPhoto", { chat_id: u.id, caption: t(u.lang, "saved") + " — " + v.name, disable_notification: true },
        { field: "photo", name: "logo." + type.split("/")[1], bytes: new Uint8Array(bytes), type });
      const fid = r.ok ? r.result.photo?.at(-1)?.file_id : null;
      if (!fid) { await log(env, "warn", "api.logo", `${r.error_code} ${r.description}`); return fail(502, "telegram"); }
      await db.updateVenue(env, v.id, { photo: fid });
      return json({ ok: true, logo: `${base(env, url.origin)}/logo/${v.id}?${fid.slice(-8)}` });
    }
    if (sub === "/logo" && M === "DELETE") { await db.updateVenue(env, v.id, { photo: null }); return json({ ok: true }); }
  }

  if ((m = p.match(/^\/owner\/booking\/(\d+)\/cancel$/)) && M === "POST") {
    const b = await db.getBooking(env, +m[1]);
    if (!b || b.owner_id !== u.id) return fail(404, "booking");
    if (b.status !== "active") return json({ ok: true });
    if (await db.cancelBooking(env, b.id, "cancelled_venue")) {
      bg((async () => {
        const c = await db.getUser(env, b.user_id);
        await send(env, b.user_id, t(c?.lang, "venueCancelled", { name: b.venue }, b.service, fmtDate(b.date), fmtMin(b.start_min)));
      })());
    }
    return json({ ok: true });
  }

  return fail(404, "no_route");
}
