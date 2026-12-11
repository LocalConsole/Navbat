// Telegram update handling: client booking flow, owner panel, venue registration.
import { send, show, answer, ik, btn, link, reply, chunk, esc, botUsername, tg, tgFile } from "./tg.js";
import { qrPng } from "./qr.js";
import { t, tx, CATS, CAT_ICON } from "./texts.js";
import * as db from "./db.js";
import { localNow, addDays, weekday, isDate, openDays, freeSlots, fmtMin, fmtDate, parseHours, daysLabel, tablesOf, maxGuests } from "./time.js";
import { parseIntent, parseService, parseStep, parseVenueFree, normPhone } from "./ai.js";
import { log } from "./log.js";
import { groupMessage, toAdmin, userRef, isAdmin } from "./admin.js";
import * as core from "./core.js";
import { settingsCallback, settingsText, settingsScreen, schedLabel } from "./settings.js";
import { inlineAd, sendPromo } from "./promo.js";
import { catTree, extraSubs, subsOf, catName, parseSubs } from "./cats.js";
import * as trust from "./trust.js";

const SEEN = new Set();   // update ids already handled in this isolate (Telegram retries on slow answers)
const tzOf = env => +(env.DEFAULT_TZ ?? 300) || 0;
const parseState = u => { try { return u.state ? JSON.parse(u.state) : null; } catch { return null; } };

export async function handleUpdate(env, upd) {
  if (SEEN.has(upd.update_id)) return;
  SEEN.add(upd.update_id); if (SEEN.size > 500) SEEN.delete(SEEN.values().next().value);
  if (upd.inline_query) return inlineAd(env, upd.inline_query).catch(e => log(env, "error", "inline", String(e)));
  const from = upd.message?.from || upd.callback_query?.from;
  if (!from || from.is_bot) return;
  if (upd.message && upd.message.chat.type !== "private") {   // groups: only the owner's admin chat
    if (["group", "supergroup"].includes(upd.message.chat.type)) await groupMessage(env, upd.message).catch(e => log(env, "error", "group", String(e)));
    return;
  }
  if (upd.callback_query && upd.callback_query.message?.chat?.type && upd.callback_query.message.chat.type !== "private") {
    // moderation buttons in the admin chat (only ADMIN_IDS)
    if (isAdmin(env, from.id)) await adminCallback(env, upd.callback_query).catch(e => log(env, "error", "admin.cb", (e && e.stack) || String(e)));
    else await answer(env, upd.callback_query.id);
    return;
  }
  let u;
  try {
    const start = upd.message?.text?.match(/^\/start(?:\s+(\S+))?/);
    u = await db.upsertUser(env, from, start?.[1] || null);
    const m = upd.message, q = upd.callback_query;
    await db.logMessage(env, from.id, m ? m.message_id : q.message?.message_id,
      q ? "button" : m.text != null ? "text" : m.contact ? "contact" : "other",
      q ? q.data : m.text ?? (m.contact ? m.contact.phone_number : Object.keys(m).find(k => !["message_id", "from", "chat", "date"].includes(k))));
    if (upd.callback_query) await onCallback(env, u, upd.callback_query);
    else await onMessage(env, u, upd.message);
  } catch (e) {
    await log(env, "error", "update", (e && e.stack) || String(e));
    const chat = upd.message?.chat.id || upd.callback_query?.message?.chat.id;
    if (upd.callback_query) await answer(env, upd.callback_query.id);
    if (chat) await send(env, chat, t(u?.lang, "error"), menuKb(u?.lang));
  }
}

// ---------- keyboards & small screens
const menuKb = lang => { const T = tx(lang); return reply([[T.menuFind, T.menuMy], [T.menuVenue, T.menuHelp], [{ text: T.nearBtn, request_location: true }, T.menuLang]]); };
const MENU = {};
for (const lang of ["ru", "uz"]) { const T = tx(lang); Object.assign(MENU, { [T.menuFind]: "find", [T.menuMy]: "my", [T.menuVenue]: "venue", [T.menuHelp]: "help", [T.menuLang]: "lang" }); }

const hoursLabel = v => `${fmtMin(v.open_min)}–${fmtMin(v.close_min)}`;
const offLabel = (lang, v) => daysLabel(v.days_off, tx(lang).wd);
const catLabel = (lang, c) => `${CAT_ICON[c] || "✨"} ${catName(lang, c)}`;
// only categories that have venues (a filter with nothing in it is not shown)
async function catRows(env, lang, prefix = "C:") {
  const tree = catTree(await db.openCats(env), await extraSubs(env));
  return chunk(tree.map(c => btn(`${c.icon} ${lang === "uz" ? c.uz : c.ru} · ${c.n}`, prefix + c.k)), 2);
}
function dayLabel(lang, date, today) {
  const T = tx(lang);
  if (date === today) return `${T.today} ${fmtDate(date)}`;
  if (date === addDays(today, 1)) return `${T.tomorrow} ${fmtDate(date)}`;
  return `${T.wd[weekday(date)]} ${fmtDate(date)}`;
}
const who = core.who;   // app clients (negative ids) are shown by name + phone
const appUrl = (env, hash = "") => env.PUBLIC_URL ? env.PUBLIC_URL.replace(/\/$/, "") + "/app" + hash : null;
const appBtn = (lang, env, hash = "") => appUrl(env) ? [{ text: t(lang, "appBtn"), web_app: { url: appUrl(env, hash) } }] : null;
const venueLink = async (env, v) => `https://t.me/${await botUsername(env)}?start=v${v.id}`;

async function mainMenu(env, u, text) { await db.setState(env, u.id, null); await send(env, u.id, text || t(u.lang, "mainMenu"), menuKb(u.lang)); }

// ---------- messages
async function onMessage(env, u, m) {
  const text = (m.text || "").trim();
  const st = parseState(u);

  if (text.startsWith("/start")) {
    await db.setState(env, u.id, null);
    const p = text.split(/\s+/)[1] || "";
    if (!u.lang_set) {
      if (p) await db.setState(env, u.id, { s: "after_lang", p });
      return send(env, u.id, t("ru", "chooseLang"), ik([[btn("🇺🇿 O'zbekcha", "L:uz"), btn("🇷🇺 Русский", "L:ru")]]));
    }
    return startParam(env, u, p);
  }
  if (text === "/cancel") return mainMenu(env, u, t(u.lang, "cancelled"));
  if (text === "/promo") return sendPromo(env, u.id);
  if (text === "/delete_my_data")   // deletes everything, so it asks first
    return send(env, u.id, t(u.lang, "eraseAsk"), ik([[btn(t(u.lang, "eraseYes"), "ER")], [btn(t(u.lang, "eraseNo"), "ERN")]]));
  if (text === "/app" || text === t(u.lang, "appMenuBtn")) return appScreen(env, u);
  if (text === "/help") return helpScreen(env, u);
  if (text === "/my") return myBookings(env, u);
  if (text === "/venue") return venueHome(env, u);
  if (text === "/lang") return send(env, u.id, t(u.lang, "chooseLang"), ik([[btn("🇺🇿 O'zbekcha", "L:uz"), btn("🇷🇺 Русский", "L:ru")]]));
  if (!u.lang_set && !st) return send(env, u.id, t("ru", "chooseLang"), ik([[btn("🇺🇿 O'zbekcha", "L:uz"), btn("🇷🇺 Русский", "L:ru")]]));

  const action = MENU[text];
  if (action) {
    await db.setState(env, u.id, null);
    if (action === "find") return pickCategory(env, u);
    if (action === "my") return myBookings(env, u);
    if (action === "venue") return venueHome(env, u);
    if (action === "help") return helpScreen(env, u);
    if (action === "lang") return send(env, u.id, t(u.lang, "chooseLang"), ik([[btn("🇺🇿 O'zbekcha", "L:uz"), btn("🇷🇺 Русский", "L:ru")]]));
  }

  if (m.location) return onLocation(env, u, st, m.location);
  if (st?.s === "review_text" && text && !text.startsWith("/")) {
    await core.reviewText(env, u, st.rid, text);
    await db.setState(env, u.id, null);
    return send(env, u.id, t(u.lang, "reviewSaved"), menuKb(u.lang));
  }
  if (st?.s === "reply_text" && text && !text.startsWith("/")) {
    const r = await core.replyReview(env, u, st.rid, text);
    await db.setState(env, u.id, null);
    return send(env, u.id, r.ok ? t(u.lang, "replySaved") : t(u.lang, "reviewExists"), menuKb(u.lang));
  }
  if (st?.s === "set_loc") { await db.setState(env, u.id, null); return panel(env, u, null, st.vid); }
  if (st?.s === "mark_text" && text && !text.startsWith("/")) {
    await db.setState(env, u.id, null);
    const bk = await db.getBooking(env, st.bid);
    const r = await trust.ownerMark(env, u, bk, "conflict", text);
    await send(env, u.id, r.ok ? t(u.lang, "markDone") : t(u.lang, "markErr")[r.error] || "—", menuKb(u.lang));
    return bk ? ownerDay(env, u, null, bk.venue_id, bk.date) : null;
  }
  if (st?.s === "dispute_text" && text && !text.startsWith("/")) {
    await db.setState(env, u.id, null);
    const r = await trust.dispute(env, u, st.mid, text === "-" ? "" : text);
    return send(env, u.id, r.ok ? trust.tt(u.lang).disputed : t(u.lang, "cancelled"), menuKb(u.lang));
  }
  if (st?.s === "phone") return phoneStep(env, u, st, m);
  if (st?.s === "reg") return regText(env, u, st, m);
  if (st?.s === "edit_hours") return editHoursText(env, u, st, text);
  if (st?.s === "svc_add") return svcAddText(env, u, st, text);
  if (st?.s === "set_logo") {
    const v = await ownedVenue(env, u, st.vid);
    const f = photoId(m);
    if (!v) { await db.setState(env, u.id, null); return mainMenu(env, u); }
    if (!f) return send(env, u.id, t(u.lang, "needPhoto"));
    await db.updateVenue(env, v.id, { photo: f });
    await db.setState(env, u.id, null);
    return settingsScreen(env, u, null, v.id, t(u.lang, "logoSaved"));
  }
  if (await settingsText(env, u, st, text)) return;

  if (!text) return send(env, u.id, t(u.lang, "unknown"), menuKb(u.lang));
  if (text.startsWith("/")) return send(env, u.id, t(u.lang, "help"), menuKb(u.lang));
  return freeSearch(env, u, text);
}

async function startParam(env, u, p) {
  const lm = p.match(/^link_([A-Z0-9]{16})$/);   // "link with Telegram" from the Android app
  if (lm) {
    const c = await db.peekLinkCode(env, lm[1], "app2tg");
    if (!c) return send(env, u.id, t(u.lang, "linkBad"), menuKb(u.lang));
    return send(env, u.id, t(u.lang, "linkAsk"), ik([[btn(t(u.lang, "linkYes"), "LK:" + lm[1])], [btn(t(u.lang, "eraseNo"), "ERN")]]));
  }
  const vm = p.match(/^v(\d+)$/);
  if (vm) {
    await send(env, u.id, t(u.lang, "welcome", u.name), menuKb(u.lang));
    return venueCard(env, u, +vm[1]);
  }
  await send(env, u.id, t(u.lang, "welcome", u.name), menuKb(u.lang));
  if (appUrl(env)) await send(env, u.id, t(u.lang, "appHint"), ik([appBtn(u.lang, env)]));
}

// ---------- client: find
async function pickCategory(env, u, msgId) {
  return show(env, u.id, msgId, t(u.lang, "pickCat"), ik(await catRows(env, u.lang)));
}

async function venueList(env, u, msgId, venues, title, hint = "") {
  const rows = venues.map(v => [btn(`${CAT_ICON[v.category] || "✨"} ${v.name}${v.city ? " · " + v.city : ""}`.slice(0, 60), `V:${v.id}${hint}`)]);
  rows.push([btn(t(u.lang, "back"), "cats")]);
  return show(env, u.id, msgId, title, ik(rows));
}

async function freeSearch(env, u, text) {
  const today = localNow(tzOf(env)).date;
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").split(/\s+/);
  // 1) the text is a venue name
  let venues = await db.searchVenues(env, words);
  let hint = "";
  if (!venues.length) {
    // 2) rules, then AI: category / date / time
    const it = await parseIntent(env, text, today);
    if (it.date && it.date >= today) hint = `:${it.date}` + (it.time ? `:${it.time.replace(":", "")}` : "");
    else if (it.time) hint = `:${today}:${it.time.replace(":", "")}`;
    if (it.words.length) venues = await db.searchVenues(env, it.words, it.category);
    if (!venues.length && it.category && it.sub) venues = await db.venuesByCat(env, it.category, 20, it.sub);
    if (!venues.length && it.category) venues = await db.venuesByCat(env, it.category, 20);
  }
  if (!venues.length) return send(env, u.id, t(u.lang, "notFound"), ik(await catRows(env, u.lang)));
  return venueList(env, u, null, venues.slice(0, 20), t(u.lang, "found"), hint);
}

async function venueCard(env, u, vid, msgId, hint = "") {
  const v = await db.getVenue(env, vid);
  if (!v) return show(env, u.id, msgId, t(u.lang, "notFound"), ik(await catRows(env, u.lang)));
  const rating = t(u.lang, "ratingLine", v);
  const card = t(u.lang, "venueCard", v, CAT_ICON[v.category] || "✨", schedLabel(u.lang, v), "") + (rating ? "\n" + rating : "") + (v.description ? `\n\n<i>${esc(v.description)}</i>` : "");
  if (v.hidden) return show(env, u.id, msgId, card + "\n\n" + t(u.lang, "venueOnCheck"), ik([[btn(t(u.lang, "back"), "cats")]]));
  if (!v.active) return show(env, u.id, msgId, card + "\n\n" + t(u.lang, "venueOff"), ik([[btn(t(u.lang, "back"), "cats")]]));
  const svcs = await db.services(env, vid);
  if (!svcs.length) return show(env, u.id, msgId, card + "\n\n" + t(u.lang, "noServices"), ik([[btn(t(u.lang, "back"), "cats")]]));
  const rows = svcs.map(s => [btn(t(u.lang, "svc", s), `S:${s.id}${hint}`)]);
  if (appUrl(env)) rows.push(appBtn(u.lang, env, "#v=" + v.id));
  const extra = [];
  if (v.rating_n) extra.push(btn(t(u.lang, "reviewsBtn", v.rating_n), "RVL:" + v.id));
  if (v.lat != null) extra.push(link(t(u.lang, "mapBtn"), core.mapUrl(v)));
  if (extra.length) rows.push(extra);
  if (v.owner_id !== u.id) rows.push([btn(t(u.lang, "complainBtn"), "CM:" + v.id)]);
  rows.push([btn(t(u.lang, "back"), "cats")]);
  // with a logo: the card is a photo with a caption (a photo message can't be edited into text, so it is a new message)
  if (v.photo) {
    const r = await tg(env, "sendPhoto", { chat_id: u.id, photo: v.photo, caption: (card + "\n\n" + t(u.lang, "pickService")).slice(0, 1024), parse_mode: "HTML", reply_markup: ik(rows) }, { quiet: true });
    if (r.ok) { if (msgId) await tg(env, "deleteMessage", { chat_id: u.id, message_id: msgId }, { quiet: true }); return r; }
  }
  return show(env, u.id, msgId, card + "\n\n" + t(u.lang, "pickService"), ik(rows));
}

// loads service + venue and checks that booking is possible
async function svcVenue(env, sid) {
  const s = await db.getService(env, sid);
  if (!s || !s.active) return {};
  const v = await db.getVenue(env, s.venue_id);
  if (!v || !v.active || v.hidden) return {};
  return { s, v };
}

// table booking: the guests number travels with the service id in callback data, "12g4" = service 12, 4 guests
const sg = a => { const [sid, g] = String(a).split("g"); return { sid: +sid, g: g ? +g : null }; };
const sk = (sid, g) => g ? `${sid}g${g}` : String(sid);
const clampG = (v, g) => tablesOf(v).length && g ? Math.min(Math.max(1, Math.round(+g) || 1), maxGuests(v)) : null;

async function pickGuests(env, u, msgId, s, v) {
  const n = Math.min(maxGuests(v), 12);
  const rows = chunk(Array.from({ length: n }, (_, i) => btn(String(i + 1), `S:${sk(s.id, i + 1)}`)), 4);
  rows.push([btn(t(u.lang, "back"), "V:" + v.id)]);
  return show(env, u.id, msgId, t(u.lang, "pickGuests", v, s), ik(rows));
}

async function pickDay(env, u, msgId, sid, g = null) {
  const { s, v } = await svcVenue(env, sid);
  if (!s) return show(env, u.id, msgId, t(u.lang, "venueOff"), ik([[btn(t(u.lang, "back"), "cats")]]));
  g = clampG(v, g);
  if (tablesOf(v).length && !g) return pickGuests(env, u, msgId, s, v);
  const today = localNow(v.tz).date;
  const days = openDays(v);
  const rows = chunk(days.map(d => btn(dayLabel(u.lang, d, today), `D:${sk(s.id, g)}:${d}`)), 3);
  rows.push([btn(t(u.lang, "back"), "V:" + v.id)]);
  return show(env, u.id, msgId, t(u.lang, "pickDay", core.svcWith(u.lang, s, g)), ik(rows));
}

async function pickTime(env, u, msgId, sid, date, want = null, g = null) {
  const { s, v } = await svcVenue(env, sid);
  if (!s) return show(env, u.id, msgId, t(u.lang, "venueOff"), ik([[btn(t(u.lang, "back"), "cats")]]));
  g = clampG(v, g);
  if (tablesOf(v).length && !g) return pickGuests(env, u, msgId, s, v);
  if (!isDate(date) || !openDays(v).includes(date)) return pickDay(env, u, msgId, sid, g);
  const slots = freeSlots(v, s.duration, date, await db.dayBookings(env, v.id, date), Date.now(), v.lead ?? 15, g || 1);
  const today = localNow(v.tz).date;
  const day = dayLabel(u.lang, date, today);
  if (!slots.length) return show(env, u.id, msgId, `<b>${esc(core.svcWith(u.lang, s, g).name)}</b>, ${day}\n\n${t(u.lang, "noTime")}`, ik([[btn(t(u.lang, "otherDay"), "S:" + sk(s.id, g))]]));
  // the slot closest to the asked time gets a 👉
  let near = -1;
  if (want != null) near = slots.reduce((best, x) => Math.abs(x - want) < Math.abs(best - want) ? x : best, slots[0]);
  const rows = chunk(slots.slice(0, 60).map(m => btn((m === near ? "👉 " : "") + fmtMin(m), `T:${sk(s.id, g)}:${date}:${m}`)), 4);
  rows.push([btn(t(u.lang, "otherDay"), "S:" + sk(s.id, g))]);
  return show(env, u.id, msgId, t(u.lang, "pickTime", core.svcWith(u.lang, s, g), day), ik(rows));
}

async function confirmScreen(env, u, msgId, sid, date, min, g = null) {
  if (!Number.isInteger(min) || min < 0 || min >= 1440 || !isDate(date)) return pickDay(env, u, msgId, sid, g);
  const { s, v } = await svcVenue(env, sid);
  if (!s) return show(env, u.id, msgId, t(u.lang, "venueOff"), ik([[btn(t(u.lang, "back"), "cats")]]));
  g = clampG(v, g);
  const day = dayLabel(u.lang, date, localNow(v.tz).date);
  return show(env, u.id, msgId, t(u.lang, "confirm", v, core.svcWith(u.lang, s, g), day, fmtMin(min)),
    ik([[btn(t(u.lang, "yes"), `B:${sk(s.id, g)}:${date}:${min}`)], [btn(t(u.lang, "back"), `D:${sk(s.id, g)}:${date}`)]]));
}

async function bookPressed(env, u, msgId, sid, date, min, g = null) {
  if (u.phone == null) {   // never asked yet: ask once, then book
    await db.setState(env, u.id, { s: "phone", b: { sid, date, min, g } });
    if (msgId) await tg(env, "editMessageReplyMarkup", { chat_id: u.id, message_id: msgId, reply_markup: { inline_keyboard: [] } }, { quiet: true });
    return send(env, u.id, t(u.lang, "askPhone"),
      { keyboard: [[{ text: t(u.lang, "sharePhone"), request_contact: true }], [{ text: t(u.lang, "skip") }]], resize_keyboard: true, one_time_keyboard: true });
  }
  return doBook(env, u, msgId, sid, date, min, g);
}

async function phoneStep(env, u, st, m) {
  let phone = "";
  if (m.contact && (!m.contact.user_id || m.contact.user_id === u.id)) phone = String(m.contact.phone_number || "").slice(0, 20);
  else if (m.text && m.text !== t(u.lang, "skip") && /^[+\d][\d\s()\-]{6,18}$/.test(m.text.trim())) phone = m.text.trim();
  else if (m.text !== t(u.lang, "skip")) {
    return send(env, u.id, t(u.lang, "askPhone"),
      { keyboard: [[{ text: t(u.lang, "sharePhone"), request_contact: true }], [{ text: t(u.lang, "skip") }]], resize_keyboard: true, one_time_keyboard: true });
  }
  await db.setPhone(env, u.id, phone);   // "" = skipped, don't ask again
  await db.setState(env, u.id, null);
  u.phone = phone;
  const { sid, date, min, g } = st.b || {};
  return doBook(env, u, null, sid, date, min, g);
}

async function doBook(env, u, msgId, sid, date, min, g = null) {
  const { s, v } = await svcVenue(env, sid);
  if (!s) return show(env, u.id, msgId, t(u.lang, "venueOff"), menuKb(u.lang));
  g = clampG(v, g);
  if (tablesOf(v).length && !g) return pickGuests(env, u, null, s, v);
  // the slot must still be free and in the future (the screen may be old)
  const slots = isDate(date) && openDays(v).includes(date) ? freeSlots(v, s.duration, date, await db.dayBookings(env, v.id, date), Date.now(), v.lead ?? 15, g || 1) : [];
  let can = { ok: true, confirm: 1, score: 100 };
  if (v.owner_id !== u.id) can = await trust.canBook(env, u.id);
  if (!can.ok) return send(env, u.id, trust.refuseText(u.lang, can), menuKb(u.lang));
  let r = slots.includes(+min) ? await db.book(env, { venue: v, service: s, uid: u.id, date, start: +min, name: u.name, phone: u.phone, guests: g, confirm: can.confirm }) : "taken";
  if (r === "mine") return send(env, u.id, t(u.lang, "alreadyBooked"), menuKb(u.lang));
  if (r === "limit") return send(env, u.id, t(u.lang, "tooMany"), menuKb(u.lang));
  if (r === "taken") {
    await send(env, u.id, t(u.lang, "slotTaken"), menuKb(u.lang));
    return pickTime(env, u, null, sid, date, null, g);
  }
  const day = dayLabel(u.lang, date, localNow(v.tz).date), sv = core.svcWith(u.lang, s, g);
  const okText = t(u.lang, "booked", v, sv, day, fmtMin(+min)) + (can.confirm ? "" : "\n\n" + trust.tt(u.lang).needConfirm(can.score));
  if (msgId) await show(env, u.id, msgId, okText, null);
  else await send(env, u.id, okText, menuKb(u.lang));
  // tell the owner (chat + app push), in the owner's language; and the admin chat
  const nb = g ? await db.getBooking(env, r) : null;
  await core.bookedNotify(env, u, v, s, date, +min, r, "", { guests: g, table: nb?.table_no, pending: !can.confirm, score: can.score });
}

// ---------- client: my bookings
async function myBookings(env, u, msgId) {
  const list = await db.userBookings(env, u.id);
  const tr = await trust.myTrust(env, u.id);
  const trow = [btn(t(u.lang, "trustBtn") + " " + tr.score + "%", "TR")];
  if (!list.length) return show(env, u.id, msgId, t(u.lang, "noBookings"), ik([trow]));
  const lines = [], rows = [];
  for (const b of list) {
    const day = dayLabel(u.lang, b.date, localNow(b.tz).date);
    b.time = fmtMin(b.start_min);
    lines.push(t(u.lang, "bookingLine", b, day) + (b.confirm === 0 ? " · " + t(u.lang, "pendingTag") : ""));
    if (b.starts_at > Date.now()) rows.push([btn(t(u.lang, "cancelBtn", fmtDate(b.date), b.time), "X:" + b.id)]);
  }
  rows.push(trow);
  return show(env, u.id, msgId, t(u.lang, "myBookings") + "\n\n" + lines.join("\n") + "\n\n" + t(u.lang, "trustLine", tr.score, tr.low), ik(rows));
}
async function trustScreen(env, u, msgId) {
  const tr = await trust.myTrust(env, u.id), T = trust.tt(u.lang);
  const lines = tr.marks.map(m => `${m.delta > 0 ? "➕" : "➖"} ${fmtDate(new Date(m.created + 5 * 3600000).toISOString().slice(0, 10))} · ${esc(m.venue)} · ${T.kind[m.kind]} (${m.delta > 0 ? "+" : ""}${m.delta}%)` + (m.disputed ? " ⚖️" : ""));
  const rows = tr.marks.filter(m => m.canDispute).slice(0, 8).map(m => [btn(`${T.dispute}: ${T.kind[m.kind]} · ${m.venue}`.slice(0, 60), "TD:" + m.id)]);
  rows.push([btn(t(u.lang, "back"), "my")]);
  return show(env, u.id, msgId, t(u.lang, "trustTitle", tr.score) + "\n\n" + (lines.length ? lines.join("\n") : t(u.lang, "trustNone")), ik(rows));
}

async function clientCancel(env, u, msgId, bid, sure) {
  const b = await db.getBooking(env, bid);
  if (!b || b.user_id !== u.id || b.status !== "active" || b.starts_at <= Date.now()) return myBookings(env, u, msgId);
  if (!sure) return show(env, u.id, msgId, t(u.lang, "cancelAsk") + "\n\n" + t(u.lang, "bookingLine", { ...b, time: fmtMin(b.start_min) }, fmtDate(b.date)),
    ik([[btn(t(u.lang, "cancelYes"), "XY:" + b.id), btn(t(u.lang, "cancelNo"), "my")]]));
  if (await db.cancelBooking(env, b.id, "cancelled_client")) { await core.clientCancelledNotify(env, b, u); await trust.onClientCancel(env, b); }
  await show(env, u.id, msgId, t(u.lang, "cancelDone"), null);
  return myBookings(env, u);
}

// ---------- owner
async function ownedVenue(env, u, vid) {
  const v = await db.getVenue(env, vid);
  return v && v.owner_id === u.id ? v : null;
}

async function venueHome(env, u, msgId) {
  const vs = await db.ownerVenues(env, u.id);
  if (!vs.length) return show(env, u.id, msgId, t(u.lang, "noVenue"), ik([[btn(t(u.lang, "addVenue"), "new")]]));
  if (vs.length === 1) return panel(env, u, msgId, vs[0].id);
  const rows = [];
  for (const v of vs) {
    const n = await db.countDay(env, v.id, localNow(v.tz).date);
    rows.push([btn(`${CAT_ICON[v.category] || "✨"} ${v.name}${v.active ? "" : " ⏸"} · 📅 ${n}`.slice(0, 60), "P:" + v.id)]);
  }
  if (vs.length < 5) rows.push([btn(t(u.lang, "pNew"), "new")]);
  return show(env, u.id, msgId, t(u.lang, "myVenues"), ik(rows));
}

async function panel(env, u, msgId, vid) {
  const v = await ownedVenue(env, u, vid);
  if (!v) return show(env, u.id, msgId, t(u.lang, "notOwner"), null);
  const T = tx(u.lang), today = localNow(v.tz).date;
  const n = await db.countDay(env, v.id, today);
  const rows = [
    [btn(T.pToday, `PD:${v.id}:${today}`), btn(T.pTomorrow, `PD:${v.id}:${addDays(today, 1)}`)],
    [btn(T.pServices, "PS:" + v.id), btn(T.pSettings, "G:" + v.id)],
    [btn(T.pLink, "PL:" + v.id), btn(T.pQr, "PQ:" + v.id)],
    [btn(T.reviewsBtn(v.rating_n || 0), "RVL:" + v.id), btn(T.pMap + (v.lat != null ? " ✅" : ""), "PM:" + v.id)],
    [btn(v.active ? T.pPause : T.pResume, "PP:" + v.id)],
  ];
  const all = await db.ownerVenues(env, u.id);
  if (all.length > 1) rows.push([btn(T.pAll, "PV")]);
  else if (all.length < 5) rows.push([btn(T.pNew, "new")]);
  const rating = t(u.lang, "ratingLine", v);
  return show(env, u.id, msgId, t(u.lang, "panel", v, catLabel(u.lang, v.category), schedLabel(u.lang, v), "", n) + (rating ? "\n" + rating : "") +
    (v.hidden ? "\n\n" + t(u.lang, "venueHiddenOwner", v.name) : ""), ik(rows));
}

async function ownerDay(env, u, msgId, vid, date) {
  const v = await ownedVenue(env, u, vid);
  if (!v || !isDate(date)) return venueHome(env, u, msgId);
  const list = await db.venueDay(env, v.id, date);
  const day = dayLabel(u.lang, date, localNow(v.tz).date);
  const back = [btn(t(u.lang, "back"), "P:" + v.id)];
  const nav = [btn("◀️", `PD:${v.id}:${addDays(date, -1)}`), btn("▶️", `PD:${v.id}:${addDays(date, 1)}`)];
  if (!list.length) return show(env, u.id, msgId, t(u.lang, "dayEmpty", day), ik([nav, back]));
  const cards = {};
  for (const b of list) if (!cards[b.user_id]) cards[b.user_id] = await trust.clientCard(env, b.user_id);
  const marked = new Set((await env.DB.prepare(`SELECT booking_id FROM client_marks WHERE removed = 0 AND kind IN ('noshow','late','conflict','good') AND booking_id IN (${list.map(() => "?").join(",")})`).bind(...list.map(b => b.id)).all()).results.map(r => r.booking_id));
  const lines = list.map(b => t(u.lang, "dayLine", { time: fmtMin(b.start_min), service: core.svcWith(u.lang, { name: b.service }, b.guests, b.table_no).name, who: who(b.client_name, null, b.client_phone, b.user_id) }) +
    ` · ${t(u.lang, "clientTrust", cards[b.user_id].score, cards[b.user_id].counts)}` + (b.confirm === 0 ? " · " + t(u.lang, "pendingTag") : "") + (b.came ? " · ✅" : ""));
  const now = Date.now(), T = trust.tt(u.lang);
  const rows = list.filter(b => b.starts_at > now).slice(0, 20).map(b => b.confirm === 0
    ? [btn(`${T.confirmBtn} ${fmtMin(b.start_min)}`, "OK:" + b.id), btn(T.declineBtn, "OKN:" + b.id)]
    : [btn(t(u.lang, "ownerCancelBtn", fmtMin(b.start_min)), "OX:" + b.id)]);
  // a visit started: the owner can mark it for 24 h after it ended (came / didn't come / late / conflict / all good)
  const markable = b => b.starts_at <= now && now <= b.starts_at + (b.end_min - b.start_min) * 60000 + trust.MARK_HOURS * 3600000 && !marked.has(b.id);
  rows.unshift(...list.filter(markable).slice(0, 10).map(b => [btn(t(u.lang, "markBtn", fmtMin(b.start_min)), "MK:" + b.id)]));
  return show(env, u.id, msgId, t(u.lang, "dayList", day) + "\n\n" + lines.join("\n"), ik([...rows, nav, back]));
}

async function ownerCancel(env, u, msgId, bid, sure) {
  const b = await db.getBooking(env, bid);
  if (!b || b.owner_id !== u.id) return show(env, u.id, msgId, t(u.lang, "notOwner"), null);
  if (b.status !== "active") return show(env, u.id, msgId, t(u.lang, "cancelDone"), ik([[btn(t(u.lang, "back"), `PD:${b.venue_id}:${b.date}`)]]));
  if (!sure) return show(env, u.id, msgId, t(u.lang, "cancelAsk") + `\n\n📅 ${fmtDate(b.date)}, <b>${fmtMin(b.start_min)}</b> — ${esc(b.service)}\n👤 ${who(b.client_name, null, b.client_phone, b.user_id)}`,
    ik([[btn(t(u.lang, "cancelYes"), "OXY:" + b.id), btn(t(u.lang, "cancelNo"), `PD:${b.venue_id}:${b.date}`)]]));
  if (await db.cancelBooking(env, b.id, "cancelled_venue")) await core.venueCancelledNotify(env, b);
  return ownerDay(env, u, msgId, b.venue_id, b.date);
}

async function servicesScreen(env, u, msgId, vid, note = "") {
  const v = await ownedVenue(env, u, vid);
  if (!v) return venueHome(env, u, msgId);
  const svcs = await db.services(env, v.id);
  const rows = svcs.map(s => [btn("🗑 " + t(u.lang, "svc", s), "SD:" + s.id)]);
  rows.push([btn(t(u.lang, "svcAdd"), "SA:" + v.id)], [btn(t(u.lang, "back"), "P:" + v.id)]);
  return show(env, u.id, msgId, (note ? note + "\n\n" : "") + t(u.lang, "services") + (svcs.length ? "" : "\n\n" + t(u.lang, "needSvc")), ik(rows));
}

async function svcAddText(env, u, st, text) {
  const v = await ownedVenue(env, u, st.vid);
  if (!v) return mainMenu(env, u);
  const s = await parseService(env, text);
  if (!s) return send(env, u.id, t(u.lang, "badSvc"));
  const svcs = await db.services(env, v.id);
  if (svcs.length >= 30) return mainMenu(env, u);
  await db.addService(env, v.id, s);
  await db.setState(env, u.id, null);
  return servicesScreen(env, u, null, v.id, t(u.lang, "svcAdded", s));
}

const HOURS = [[540, 1080], [600, 1200], [540, 1260], [600, 1320], [480, 1320], [0, 1440]];
const hoursKb = (lang, prefix) => ik([...chunk(HOURS.map(([a, b]) => btn(`${fmtMin(a)}–${fmtMin(b)}`, `${prefix}:${a}-${b}`)), 2), [btn(t(lang, "ownHours"), prefix + ":own")]]);
function daysKb(lang, off, prefix) {
  const T = tx(lang);
  const rows = chunk([1, 2, 3, 4, 5, 6, 0].map(d => btn((String(off).includes(String(d)) ? "🚫 " : "✅ ") + T.wd[d], `${prefix}:${d}`)), 4);
  rows.push([btn(T.done, prefix + ":ok")]);
  return ik(rows);
}
// hour buttons carry minutes: "540-1080"
const minRange = s => { const [a, b] = String(s).split("-").map(Number); return Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a < b && b <= 1440 ? [a, b] : null; };
const toggleDay =(off, d) => String(off).includes(d) ? String(off).replace(d, "") : String(off) + d;

async function editHoursText(env, u, st, text) {
  const h = parseHours(text);
  if (!h) return send(env, u.id, t(u.lang, "badHours"));
  await db.updateVenue(env, st.vid, { open_min: h[0], close_min: h[1] });
  await db.setState(env, u.id, null);
  await send(env, u.id, t(u.lang, "saved"), menuKb(u.lang));
  return panel(env, u, null, st.vid);
}

// ---------- registration: name → category → city/address → phone → hours → days off → services
// Two ways: one free-text message the AI parses, or 7 short steps. Free text fills what it can,
// the missing fields are asked as steps. Every step also understands free answers (rules, then AI).
// After the venue exists: services → description → logo (both optional) → link.
const aiOn = env => !env.AI_OFF && !!(env.AI || env.AI_KEY || env.GROQ_KEY);

async function regStart(env, u, msgId) {
  const vs = await db.ownerVenues(env, u.id);
  if (vs.length >= 5) return show(env, u.id, msgId, t(u.lang, "maxVenues"), null);
  if (msgId) await show(env, u.id, msgId, t(u.lang, "addVenue"), null);
  if (!aiOn(env)) return regSteps(env, u);
  await db.setState(env, u.id, { s: "reg", step: "how", d: {} });
  return send(env, u.id, t(u.lang, "regHow"), ik([[btn(t(u.lang, "regFreeBtn"), "RF")], [btn(t(u.lang, "regStepsBtn"), "RS")]]));
}
async function regSteps(env, u) {
  await db.setState(env, u.id, { s: "reg", step: "name", d: {} });
  return send(env, u.id, t(u.lang, "regName"));
}

// which question is next for the collected data
function nextStep(d) {
  if (!d.name) return "name";
  if (!d.category) return "cat";
  if (!d.subsDone) return "subs";
  if (!d.city && !d.address) return "city";
  if (d.lat == null) return "loc";
  if (!d.phone) return "phone";
  if (d.open_min == null) return "hours";
  if (!d.daysDone) return "days";
  if (!d.capacity) return "cap";
  return d.free ? "confirm" : "create";
}
// subcategory checkboxes: "<p>:<key>" toggles, "<p>O" = own, "<p>D" = done (prefix RB in registration, EB:<vid> in settings)
async function subsKb(env, lang, cat, chosen, p) {
  const rows = chunk(subsOf(cat, await extraSubs(env)).map(x => btn((chosen.includes(x.k) ? "✅ " : "") + (lang === "uz" ? x.uz : x.ru), `${p}:${x.k}`)), 2);
  rows.push([btn(t(lang, "subsOwn"), p + "O"), btn(t(lang, "subsDone"), p + "D")]);
  return ik(rows);
}
const locKb = lang => ({ keyboard: [[{ text: t(lang, "mapSendHere"), request_location: true }]], resize_keyboard: true, one_time_keyboard: true });
const capKb = lang => ik([[1, 2, 3, 4, 5, 6].map(n => btn(String(n), "RCP:" + n)), [7, 8, 9, 10].map(n => btn(String(n), "RCP:" + n))]);
async function regNext(env, u, st, d) {
  const step = nextStep(d);
  if (step === "create") return regCreate(env, u, d);
  await db.setState(env, u.id, { s: "reg", step, d });
  switch (step) {
    case "confirm": return send(env, u.id, t(u.lang, "regFreeHave", d) + "\n\n" + t(u.lang, "regFreeOk"), ik([[btn(t(u.lang, "regYes"), "RY")], [btn(t(u.lang, "regRedo"), "RS")]]));
    case "name": return send(env, u.id, t(u.lang, "regName"));
    case "cat": return send(env, u.id, t(u.lang, "regCat"), ik(chunk(CATS.map(c => btn(catLabel(u.lang, c), "RC:" + c)), 2)));
    case "subs": return send(env, u.id, t(u.lang, "regSubs", catLabel(u.lang, d.category), (d.subs || []).length), await subsKb(env, u.lang, d.category, d.subs || [], "RB"));
    case "loc": return send(env, u.id, t(u.lang, "regLoc"), locKb(u.lang));
    case "city": return send(env, u.id, t(u.lang, "regCity"));
    case "phone": return send(env, u.id, t(u.lang, "regPhone"), { keyboard: [[{ text: t(u.lang, "sharePhone"), request_contact: true }]], resize_keyboard: true, one_time_keyboard: true });
    case "hours": return send(env, u.id, t(u.lang, "regHours"), hoursKb(u.lang, "RH"));
    case "days": return send(env, u.id, t(u.lang, "regDaysOff"), daysKb(u.lang, d.days_off || "", "RO"));
    case "cap": return send(env, u.id, t(u.lang, "regCap"), capKb(u.lang));
  }
}

async function regCreate(env, u, d) {
  if ((await db.ownerVenues(env, u.id)).length >= 5) return mainMenu(env, u, t(u.lang, "maxVenues"));
  if (d.category === "food") {   // cafes book tables: a usual hall + one "table, 2 hours" service, no services step
    d = { ...d, tables: d.tables?.length ? d.tables : [2, 2, 4, 4, 6] };
    if (!(d.services || []).length) d.services = [{ name: tx(u.lang).tableSvc, duration: 120, price: 0 }];
  }
  const v = await db.createVenue(env, u.id, d, tzOf(env));
  if (d.ownSub) await core.suggestSub(env, u, v, d.ownSub);
  for (const s of (d.services || []).slice(0, 30)) await db.addService(env, v.id, s);
  if (!(d.services || []).length) {
    await db.setState(env, u.id, { s: "reg", step: "svc", vid: v.id, d: {} });
    return send(env, u.id, t(u.lang, "regSvc"), menuKb(u.lang));
  }
  return regAfterServices(env, u, v.id, null);
}
async function regAfterServices(env, u, vid, msgId) {
  const v = await ownedVenue(env, u, vid);
  if (!v) return mainMenu(env, u);
  if (msgId) await show(env, u.id, msgId, "✅", null);
  if (!v.description) {
    await db.setState(env, u.id, { s: "reg", step: "desc", vid, d: {} });
    return send(env, u.id, t(u.lang, "regDesc"), ik([[btn(t(u.lang, "skip"), "RSK")]]));
  }
  return regAskLogo(env, u, vid);
}
async function regAskLogo(env, u, vid) {
  await db.setState(env, u.id, { s: "reg", step: "logo", vid, d: {} });
  return send(env, u.id, t(u.lang, "regLogo"), ik([[btn(t(u.lang, "skip"), "RSK")]]));
}
// the biggest size of a sent photo (a file id usable with sendPhoto)
const photoId = m => m.photo?.length ? m.photo.at(-1).file_id : null;

async function regText(env, u, st, m) {
  const text = (m.text || "").trim(), d = st.d || {};
  const next = extra => regNext(env, u, st, { ...d, ...extra });
  switch (st.step) {
    case "how":
      return send(env, u.id, t(u.lang, "regHow"), ik([[btn(t(u.lang, "regFreeBtn"), "RF")], [btn(t(u.lang, "regStepsBtn"), "RS")]]));
    case "free": {
      if (text.length < 5) return send(env, u.id, t(u.lang, "regFree"));
      await send(env, u.id, t(u.lang, "searching").replace("🔎", "⏳"));
      const p = await parseVenueFree(env, text);
      if (!p || (!p.name && !p.services?.length)) { await send(env, u.id, t(u.lang, "regFreeFail")); return regSteps(env, u); }
      const nd = { ...p, free: true, daysDone: p.days_off != null };
      if (nextStep(nd) !== "confirm") await send(env, u.id, t(u.lang, "regFreeHave", nd) + "\n\n" + t(u.lang, "regFreeAsk"));
      return regNext(env, u, st, nd);
    }
    case "name":
      if (text.length < 2 || text.length > 60 || text.startsWith("/")) return send(env, u.id, t(u.lang, "badName"));
      return next({ name: text });
    case "cat": {
      const c = text ? await parseStep(env, "category", text) : null;
      if (c) return next({ category: c });
      return send(env, u.id, t(u.lang, "regCat"), ik(chunk(CATS.map(c2 => btn(catLabel(u.lang, c2), "RC:" + c2)), 2)));
    }
    case "subs": {
      if (st.own) {   // the owner's own subcategory (goes to the admin after the venue is created)
        if (text.length < 2 || text.length > 40 || text.startsWith("/")) return send(env, u.id, t(u.lang, "subsOwnAsk"));
        await send(env, u.id, t(u.lang, "subsOwnSent", text));
        return next({ ownSub: text, subsDone: true });
      }
      return send(env, u.id, t(u.lang, "regSubs", catLabel(u.lang, d.category), (d.subs || []).length), await subsKb(env, u.lang, d.category, d.subs || [], "RB"));
    }
    case "loc":
      return send(env, u.id, t(u.lang, "regLocNeed"), locKb(u.lang));
    case "city": {
      if (!text || text.length > 150) return send(env, u.id, t(u.lang, "badText"));
      const [city, ...rest] = text.split(",");
      return next({ city: city.trim().slice(0, 40), address: rest.join(",").trim().slice(0, 110) || null });
    }
    case "phone": {
      const phone = m.contact ? normPhone(m.contact.phone_number || "") : text ? await parseStep(env, "phone", text) : null;
      if (!phone || !normPhone(phone)) return send(env, u.id, t(u.lang, "badPhone"));
      await send(env, u.id, "👍", menuKb(u.lang));
      return next({ phone: normPhone(phone) });
    }
    case "hours":
    case "hours_text": {
      const h = text ? await parseStep(env, "hours", text) : null;
      if (!h) return send(env, u.id, t(u.lang, "badHours"));
      return next({ open_min: h[0], close_min: h[1] });
    }
    case "days": {
      const off = text ? await parseStep(env, "daysoff", text) : null;
      if (off != null && off.length < 7) return next({ days_off: off, daysDone: true });
      return send(env, u.id, t(u.lang, "regDaysOff"), daysKb(u.lang, d.days_off || "", "RO"));
    }
    case "cap": {
      const n = text ? await parseStep(env, "capacity", text) : null;
      if (!n) return send(env, u.id, t(u.lang, "badCap"), capKb(u.lang));
      return next({ capacity: Math.min(50, n) });
    }
    case "confirm":
      return regNext(env, u, st, d);
    case "svc": {
      const v = await ownedVenue(env, u, st.vid);
      if (!v) return mainMenu(env, u);
      const s = await parseService(env, text);
      if (!s) return send(env, u.id, t(u.lang, "badSvc"));
      if ((await db.services(env, v.id)).length >= 30) return regAfterServices(env, u, v.id, null);
      await db.addService(env, v.id, s);
      return send(env, u.id, t(u.lang, "svcAdded", s) + "\n\n" + t(u.lang, "svcMore"), ik([[btn(t(u.lang, "done"), "RD")]]));
    }
    case "desc": {
      if (!text) return send(env, u.id, t(u.lang, "regDesc"), ik([[btn(t(u.lang, "skip"), "RSK")]]));
      await db.updateVenue(env, st.vid, { description: text.slice(0, 300) });
      return regAskLogo(env, u, st.vid);
    }
    case "logo": {
      const f = photoId(m);
      if (!f) return send(env, u.id, t(u.lang, "needPhoto"), ik([[btn(t(u.lang, "skip"), "RSK")]]));
      await db.updateVenue(env, st.vid, { photo: f });
      await send(env, u.id, t(u.lang, "logoSaved"));
      return regFinish(env, u, null, st);
    }
  }
  return mainMenu(env, u);
}

async function regFinish(env, u, msgId, st) {
  const v = await ownedVenue(env, u, st.vid);
  if (!v) return mainMenu(env, u);
  if (!(await db.services(env, v.id)).length) return show(env, u.id, msgId, t(u.lang, "needSvc") + "\n\n" + t(u.lang, "regSvc"), null);
  await db.setState(env, u.id, null);
  const l = await venueLink(env, v);
  if (msgId) await show(env, u.id, msgId, "✅", null);
  const svcs = await db.services(env, v.id);
  await toAdmin(env, `🏪 <b>Новое заведение</b> #${v.id}\n${CAT_ICON[v.category] || "✨"} ${esc(v.name)}` + (v.city ? ` · ${esc(v.city)}` : "") +
    (v.phone ? `\n📞 ${esc(v.phone)}` : "") + `\n✂️ Услуг: ${svcs.length}\n👤 ${userRef(u.name, u.username, u.id)}\n🔗 ${l}`, { uid: u.id });
  return send(env, u.id, t(u.lang, "venueReady", v, l),
    ik([[link(t(u.lang, "share"), `https://t.me/share/url?url=${encodeURIComponent(l)}&text=${encodeURIComponent(t(u.lang, "shareText", v))}`)],
      [btn(t(u.lang, "pQr"), "PQ:" + v.id), btn(t(u.lang, "menuVenue"), "P:" + v.id)]]));
}

// ---------- buttons
async function onCallback(env, u, q) {
  const data = q.data || "", msgId = q.message?.message_id, [cmd, a, b, c] = data.split(":");
  const st = parseState(u);
  await answer(env, q.id);

  if (cmd === "L") {
    if (!["ru", "uz"].includes(a)) return;
    await db.setLang(env, u.id, a); u.lang = a;
    await show(env, u.id, msgId, t(a, "langSet"), null);
    const p = st?.s === "after_lang" ? st.p : "";
    await db.setState(env, u.id, null);
    return startParam(env, u, p);
  }
  if (!u.lang_set) { await db.setLang(env, u.id, u.lang || "ru"); u.lang_set = 1; }

  if (await settingsCallback(env, u, msgId, cmd, a, b, c)) return;
  switch (cmd) {
    case "cats": return pickCategory(env, u, msgId);
    case "C": {
      if (!CATS.includes(a)) return pickCategory(env, u, msgId);
      const node = catTree(await db.openCats(env), await extraSubs(env)).find(x => x.k === a);
      if (node && node.subs.length > 1) {
        const rows = chunk(node.subs.map(x => btn(`${u.lang === "uz" ? x.uz : x.ru} · ${x.n}`, `CS:${a}:${x.k}`)), 2);
        rows.push([btn(t(u.lang, "allOfCat") + " · " + node.n, "CA:" + a)], [btn(t(u.lang, "back"), "cats")]);
        return show(env, u.id, msgId, t(u.lang, "pickSub", catLabel(u.lang, a)), ik(rows));
      }
      const vs = await db.venuesByCat(env, a);
      if (!vs.length) return show(env, u.id, msgId, t(u.lang, "noVenuesCat"), ik([[btn(t(u.lang, "back"), "cats")]]));
      return venueList(env, u, msgId, vs, t(u.lang, "venuesIn", catLabel(u.lang, a)));
    }
    case "CA": case "CS": {
      if (!CATS.includes(a)) return pickCategory(env, u, msgId);
      const vs = await db.venuesByCat(env, a, 30, cmd === "CS" ? b : null);
      const sl = cmd === "CS" ? subsOf(a, await extraSubs(env)).find(x => x.k === b) : null;
      if (!vs.length) return show(env, u.id, msgId, t(u.lang, "noVenuesCat"), ik([[btn(t(u.lang, "back"), "cats")]]));
      return venueList(env, u, msgId, vs, t(u.lang, "venuesIn", catLabel(u.lang, a) + (sl ? " · " + (u.lang === "uz" ? sl.uz : sl.ru) : "")));
    }
    case "V": return venueCard(env, u, +a, msgId, b ? `:${b}` + (c ? `:${c}` : "") : "");
    case "S": {
      const { sid, g } = sg(a);
      if (b && isDate(b)) return pickTime(env, u, msgId, sid, b, c ? +c.slice(0, 2) * 60 + +c.slice(2) : null, g);
      return pickDay(env, u, msgId, sid, g);
    }
    case "D": { const { sid, g } = sg(a); return pickTime(env, u, msgId, sid, b, null, g); }
    case "T": { const { sid, g } = sg(a); return confirmScreen(env, u, msgId, sid, b, +c, g); }
    case "B": { const { sid, g } = sg(a); return bookPressed(env, u, msgId, sid, b, +c, g); }
    case "my": return myBookings(env, u, msgId);
    case "X": return clientCancel(env, u, msgId, +a, false);
    case "XY": return clientCancel(env, u, msgId, +a, true);

    case "new": return regStart(env, u, msgId);
    case "P": return panel(env, u, msgId, +a);
    case "PD": return ownerDay(env, u, msgId, +a, b);
    case "OX": return ownerCancel(env, u, msgId, +a, false);
    case "OXY": return ownerCancel(env, u, msgId, +a, true);
    case "PS": return servicesScreen(env, u, msgId, +a);
    case "SD": {
      const s = await db.getService(env, +a);
      if (!s || !(await ownedVenue(env, u, s.venue_id))) return venueHome(env, u, msgId);
      await db.deleteService(env, s.id);
      return servicesScreen(env, u, msgId, s.venue_id, t(u.lang, "svcDeleted"));
    }
    case "SA": {
      if (!(await ownedVenue(env, u, +a))) return venueHome(env, u, msgId);
      await db.setState(env, u.id, { s: "svc_add", vid: +a });
      return show(env, u.id, msgId, t(u.lang, "svcWrite"), null);
    }
    case "PH": {
      if (!(await ownedVenue(env, u, +a))) return venueHome(env, u, msgId);
      await db.setState(env, u.id, { s: "edit", vid: +a });
      return show(env, u.id, msgId, t(u.lang, "regHours"), hoursKb(u.lang, "EH"));
    }
    case "EH": {
      if (st?.s !== "edit" && st?.s !== "edit_hours") return venueHome(env, u, msgId);
      if (a === "own") { await db.setState(env, u.id, { s: "edit_hours", vid: st.vid }); return show(env, u.id, msgId, t(u.lang, "writeHours"), null); }
      const h = minRange(a);
      if (!h) return venueHome(env, u, msgId);
      await db.updateVenue(env, st.vid, { open_min: h[0], close_min: h[1] });
      await db.setState(env, u.id, null);
      return panel(env, u, msgId, st.vid);
    }
    case "PO": {
      const v = await ownedVenue(env, u, +a);
      if (!v) return venueHome(env, u, msgId);
      await db.setState(env, u.id, { s: "edit_days", vid: v.id, off: v.days_off || "" });
      return show(env, u.id, msgId, t(u.lang, "regDaysOff"), daysKb(u.lang, v.days_off || "", "EO"));
    }
    case "EO": {
      if (st?.s !== "edit_days") return venueHome(env, u, msgId);
      if (a === "ok") {
        if (String(st.off).length >= 7) return send(env, u.id, t(u.lang, "allOff"));
        await db.updateVenue(env, st.vid, { days_off: st.off });
        await db.setState(env, u.id, null);
        return panel(env, u, msgId, st.vid);
      }
      if (!/^[0-6]$/.test(a)) return;
      const off = toggleDay(st.off, a);
      await db.setState(env, u.id, { ...st, off });
      return show(env, u.id, msgId, t(u.lang, "regDaysOff"), daysKb(u.lang, off, "EO"));
    }
    case "PC": {
      if (!(await ownedVenue(env, u, +a))) return venueHome(env, u, msgId);
      return show(env, u.id, msgId, t(u.lang, "capAsk"), ik([[1, 2, 3, 4, 5, 6].map(n => btn(String(n), `CP:${a}:${n}`)), [1, 2, 3, 4].map(n => btn(String(n + 6), `CP:${a}:${n + 6}`)), [btn(t(u.lang, "back"), "P:" + a)]]));
    }
    case "CP": {
      if (!(await ownedVenue(env, u, +a)) || !(+b >= 1 && +b <= 10)) return venueHome(env, u, msgId);
      await db.updateVenue(env, +a, { capacity: +b });
      return panel(env, u, msgId, +a);
    }
    case "PL": {
      const v = await ownedVenue(env, u, +a);
      if (!v) return venueHome(env, u, msgId);
      const l = await venueLink(env, v);
      return send(env, u.id, t(u.lang, "linkMsg", l),
        ik([[link(t(u.lang, "share"), `https://t.me/share/url?url=${encodeURIComponent(l)}&text=${encodeURIComponent(t(u.lang, "shareText", v))}`)]]));
    }
    case "PV": return venueHome(env, u, msgId);

    // ratings: RV:<booking>:<stars> from the prompt after a visit
    case "RV": {
      const r = await core.addReview(env, u, +a, +b);
      if (r.error) return show(env, u.id, msgId, t(u.lang, r.error === "exists" ? "reviewExists" : r.error === "not_yet" ? "reviewNotYet" : "venueOff"), null);
      await show(env, u.id, msgId, `${t(u.lang, "stars", r.review.stars)}`, null);
      await db.setState(env, u.id, { s: "review_text", rid: r.review.id });
      return send(env, u.id, t(u.lang, "reviewThanks"), ik([[btn(t(u.lang, "skip"), "RVS")]]));
    }
    case "RVS": {
      await db.setState(env, u.id, null);
      return show(env, u.id, msgId, t(u.lang, "reviewSaved"), null);
    }
    case "RVL": {   // reviews of a venue; the owner gets "reply" buttons
      const v = await db.getVenue(env, +a);
      if (!v) return;
      const list = await db.venueReviews(env, v.id, 10);
      const mine = v.owner_id === u.id;
      const lines = list.map((r, i) => `${i + 1}. ` + t(u.lang, "reviewLine", r));
      const rows = mine ? list.map((r, i) => r.reply ? null : [btn(t(u.lang, "replyBtn", i + 1), "RR:" + r.id)]).filter(Boolean).slice(0, 8) : [];
      rows.push([btn(t(u.lang, "back"), mine ? "P:" + v.id : "V:" + v.id)]);
      return send(env, u.id, t(u.lang, "reviewsTitle", v, t(u.lang, "ratingLine", v)) + "\n\n" + (lines.join("\n\n") || t(u.lang, "noReviews")), ik(rows));
    }
    case "RR": {
      const r = await db.getReview(env, +a);
      if (!r || r.owner_id !== u.id) return;
      if (r.reply) return send(env, u.id, t(u.lang, "reviewExists"));
      await db.setState(env, u.id, { s: "reply_text", rid: r.id });
      return send(env, u.id, t(u.lang, "reviewLine", { ...r, name: "" }) + "\n\n" + t(u.lang, "replyWrite"));
    }
    // complaints
    case "CM": {
      const T = tx(u.lang);
      return send(env, u.id, t(u.lang, "complainAsk"), ik([...core.REASONS.map(r => [btn(T.reasons[r], `CMR:${a}:${r}`)]), [btn(t(u.lang, "back"), "V:" + a)]]));
    }
    case "CMR": {
      const r = await core.complain(env, u, +a, b, null);
      const key = r.ok ? "complainDone" : r.error === "exists" ? "complainAlready" : r.error === "limit" ? "complainLimit" : "venueOff";
      return show(env, u.id, msgId, t(u.lang, key), null);
    }
    case "NS": {   // old buttons (≤ 1.0.1 messages)
      const bk = await db.getBooking(env, +a);
      const r = await trust.ownerMark(env, u, bk, "noshow");
      await send(env, u.id, r.ok ? t(u.lang, "noShowDone") : t(u.lang, "markErr")[r.error] || t(u.lang, "notOwner"));
      return bk && bk.owner_id === u.id ? ownerDay(env, u, msgId, bk.venue_id, bk.date) : null;
    }
    case "MK": {   // how did the visit go?
      const bk = await db.getBooking(env, +a);
      if (!bk || bk.owner_id !== u.id) return;
      const K = t(u.lang, "markKinds");
      const kinds = bk.checkin ? ["came", "noshow", "late", "conflict", "good"] : ["noshow", "late", "conflict", "good"];
      return show(env, u.id, msgId, t(u.lang, "markAsk", fmtMin(bk.start_min), who(bk.client_name, null, bk.client_phone, bk.user_id)),
        ik([...chunk(kinds.map(k => btn(K[k], `MKK:${bk.id}:${k}`)), 2), [btn(t(u.lang, "back"), `PD:${bk.venue_id}:${bk.date}`)]]));
    }
    case "MKK": {
      const bk = await db.getBooking(env, +a);
      if (!bk || bk.owner_id !== u.id) return;
      if (b === "conflict") {   // asks what happened (only venues see it)
        await db.setState(env, u.id, { s: "mark_text", bid: bk.id });
        return show(env, u.id, msgId, t(u.lang, "markText"), ik([[btn(t(u.lang, "skip"), `MKS:${bk.id}`)]]));
      }
      const r = await trust.ownerMark(env, u, bk, b);
      await send(env, u.id, r.ok ? t(u.lang, "markDone") : t(u.lang, "markErr")[r.error] || "—");
      return ownerDay(env, u, msgId, bk.venue_id, bk.date);
    }
    case "MKS": {
      const bk = await db.getBooking(env, +a);
      if (!bk || bk.owner_id !== u.id) return;
      await db.setState(env, u.id, null);
      const r = await trust.ownerMark(env, u, bk, "conflict");
      await send(env, u.id, r.ok ? t(u.lang, "markDone") : t(u.lang, "markErr")[r.error] || "—");
      return ownerDay(env, u, msgId, bk.venue_id, bk.date);
    }
    case "OK": case "OKN": {   // a low-reliability client's booking: confirm / decline
      const bk = await db.getBooking(env, +a);
      if (!bk || bk.owner_id !== u.id) return;
      await trust.confirmBooking(env, u, bk, cmd === "OK", (l, x) => dayLabel(l, x.date, localNow(x.tz).date));
      if (msgId) await tg(env, "editMessageReplyMarkup", { chat_id: u.id, message_id: msgId, reply_markup: { inline_keyboard: [] } }, { quiet: true });
      return send(env, u.id, cmd === "OK" ? "✅" : t(u.lang, "cancelDone"));
    }
    case "TR": return trustScreen(env, u, msgId);
    case "TD": {   // dispute a minus
      await db.setState(env, u.id, { s: "dispute_text", mid: +a });
      return send(env, u.id, t(u.lang, "trustDisputeAsk"));
    }
    case "PM": {
      if (!(await ownedVenue(env, u, +a))) return venueHome(env, u, msgId);
      await db.setState(env, u.id, { s: "set_loc", vid: +a });
      return send(env, u.id, t(u.lang, "mapAsk"), { keyboard: [[{ text: t(u.lang, "mapSendHere"), request_location: true }], [{ text: t(u.lang, "back") }]], resize_keyboard: true, one_time_keyboard: true });
    }
    // accounts
    case "LK": {
      const c = await db.takeLinkCode(env, a, "app2tg");
      if (!c) return show(env, u.id, msgId, t(u.lang, "linkBad"), null);
      await core.linkAccounts(env, c.user_id, u.id);
      return show(env, u.id, msgId, t(u.lang, "linkDone"), null);
    }
    case "AP": return appScreen(env, u);
    case "ER": {
      await show(env, u.id, msgId, "⏳", null);
      await core.eraseUser(env, u.id);
      return send(env, u.id, t(u.lang, "dataDeleted"), { remove_keyboard: true });
    }
    case "ERN": return show(env, u.id, msgId, t(u.lang, "cancelled"), null);
    case "PQ": {
      const v = await ownedVenue(env, u, +a);
      if (!v) return venueHome(env, u, msgId);
      return sendQr(env, u, v);
    }
    case "PP": {
      const v = await ownedVenue(env, u, +a);
      if (!v) return venueHome(env, u, msgId);
      await db.updateVenue(env, v.id, { active: v.active ? 0 : 1 });
      await send(env, u.id, t(u.lang, v.active ? "pauseOn" : "pauseOff"));
      return panel(env, u, msgId, v.id);
    }

    // registration buttons
    case "RF": {
      if (st?.s !== "reg" || st.step !== "how") return;
      await db.setState(env, u.id, { s: "reg", step: "free", d: {} });
      return show(env, u.id, msgId, t(u.lang, "regFree"), null);
    }
    case "RS": {
      if (st?.s !== "reg" || !["how", "confirm"].includes(st.step)) return;
      if (msgId) await show(env, u.id, msgId, t(u.lang, "regStepsBtn"), null);
      return regSteps(env, u);
    }
    case "RY": {
      if (st?.s !== "reg" || st.step !== "confirm") return;
      if (msgId) await show(env, u.id, msgId, t(u.lang, "regFreeHave", st.d) + "\n\n✅", null);
      return regCreate(env, u, st.d);
    }
    case "RC": {
      if (st?.s !== "reg" || st.step !== "cat" || !CATS.includes(a)) return;
      await show(env, u.id, msgId, `${t(u.lang, "regCat")}\n\n${catLabel(u.lang, a)} ✅`, null);
      return regNext(env, u, st, { ...st.d, category: a, subs: st.d.category === a ? st.d.subs : [] });
    }
    case "RB": {   // toggle a subcategory
      if (st?.s !== "reg" || st.step !== "subs") return;
      const cur = st.d.subs || [], subs = cur.includes(a) ? cur.filter(x => x !== a) : [...cur, a];
      const d = { ...st.d, subs };
      await db.setState(env, u.id, { ...st, d });
      return show(env, u.id, msgId, t(u.lang, "regSubs", catLabel(u.lang, d.category), subs.length), await subsKb(env, u.lang, d.category, subs, "RB"));
    }
    case "RBO": {
      if (st?.s !== "reg" || st.step !== "subs") return;
      await db.setState(env, u.id, { ...st, own: true });
      return send(env, u.id, t(u.lang, "subsOwnAsk"));
    }
    case "RBD": {
      if (st?.s !== "reg" || st.step !== "subs") return;
      if (!(st.d.subs || []).length) return send(env, u.id, t(u.lang, "subsNeed"));
      await show(env, u.id, msgId, `${catLabel(u.lang, st.d.category)}: ${(st.d.subs || []).length} ✅`, null);
      return regNext(env, u, st, { ...st.d, subsDone: true });
    }
    case "RH": {
      if (st?.s !== "reg" || !["hours", "hours_text"].includes(st.step)) return;
      if (a === "own") { await db.setState(env, u.id, { ...st, step: "hours_text" }); return show(env, u.id, msgId, t(u.lang, "writeHours"), null); }
      const h = minRange(a);
      if (!h) return;
      await show(env, u.id, msgId, `🕘 ${fmtMin(h[0])}–${fmtMin(h[1])} ✅`, null);
      return regNext(env, u, st, { ...st.d, open_min: h[0], close_min: h[1] });
    }
    case "RO": {
      if (st?.s !== "reg" || st.step !== "days") return;
      if (a === "ok") {
        const off = String(st.d.days_off || "");
        if (off.length >= 7) return send(env, u.id, t(u.lang, "allOff"));
        await show(env, u.id, msgId, `🚫 ${daysLabel(off, tx(u.lang).wd) || "—"} ✅`, null);
        return regNext(env, u, st, { ...st.d, days_off: off, daysDone: true });
      }
      if (!/^[0-6]$/.test(a)) return;
      const off = toggleDay(st.d.days_off || "", a);
      await db.setState(env, u.id, { ...st, d: { ...st.d, days_off: off } });
      return show(env, u.id, msgId, t(u.lang, "regDaysOff"), daysKb(u.lang, off, "RO"));
    }
    case "RCP": {
      if (st?.s !== "reg" || st.step !== "cap" || !(+a >= 1 && +a <= 50)) return;
      await show(env, u.id, msgId, `👥 ${+a} ✅`, null);
      return regNext(env, u, st, { ...st.d, capacity: +a });
    }
    case "RD": {
      if (st?.s !== "reg" || st.step !== "svc") return venueHome(env, u, msgId);
      if (!(await db.services(env, st.vid)).length) return show(env, u.id, msgId, t(u.lang, "needSvc") + "\n\n" + t(u.lang, "regSvc"), null);
      return regAfterServices(env, u, st.vid, msgId);
    }
    case "RSK": {
      if (st?.s !== "reg") return;
      if (msgId) await tg(env, "editMessageReplyMarkup", { chat_id: u.id, message_id: msgId, reply_markup: { inline_keyboard: [] } }, { quiet: true });
      if (st.step === "desc") return regAskLogo(env, u, st.vid);
      if (st.step === "logo") return regFinish(env, u, null, st);
      return;
    }
  }
}

// ---------- QR code (PNG) + a link to the printable card page
async function sendQr(env, u, v) {
  const l = await venueLink(env, v);
  const base = (env.PUBLIC_URL || "").replace(/\/$/, "");
  const kb = base ? ik([[link(t(u.lang, "qrCard"), `${base}/card/${v.id}?l=${u.lang}`)]]) : null;
  const png = await qrPng(l);
  const r = await tgFile(env, "sendPhoto", { chat_id: u.id, caption: t(u.lang, "qrCaption", v, l), parse_mode: "HTML", reply_markup: kb },
    { field: "photo", name: `navbat-qr-${v.id}.png`, bytes: png, type: "image/png" });
  if (!r.ok) { await log(env, "warn", "qr", `${r.error_code} ${r.description}`); return send(env, u.id, t(u.lang, "linkMsg", l), kb); }
  return r;
}

// ---------- cron: reminders an hour before
export async function reminders(env) {
  const due = await db.dueReminders(env, Date.now());
  for (const b of due) {
    await db.markReminded(env, b.id);   // first mark: a crash must not send it twice
    if (b.user_id < 0) continue;        // app users: the reminder is scheduled on the phone (works offline)
    const c = await db.getUser(env, b.user_id);
    await send(env, b.user_id, t(c?.lang, "reminder", { name: b.venue, address: b.address }, b.service, fmtMin(b.start_min)));
  }
  return due.length;
}

// ---------- webhook setup: commands and descriptions in both languages
export async function setupBot(env, url) {
  const out = {};
  out.webhook = await tg(env, "setWebhook", { url, secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message", "callback_query", "inline_query"], drop_pending_updates: false });
  for (const lang of ["ru", "uz"]) {
    const T = tx(lang);
    const commands = [
      { command: "start", description: lang === "ru" ? "Главное меню" : "Asosiy menyu" },
      { command: "my", description: T.menuMy.replace(/^\S+\s/, "") },
      { command: "venue", description: T.menuVenue.replace(/^\S+\s/, "") },
      { command: "help", description: T.menuHelp.replace(/^\S+\s/, "") },
      { command: "app", description: T.appMenuBtn.replace(/^\S+\s/, "") },
      { command: "cancel", description: lang === "ru" ? "Отменить текущий шаг" : "Joriy qadamni bekor qilish" },
    ];
    await tg(env, "setMyCommands", { commands, ...(lang === "ru" ? {} : { language_code: lang }) }, { quiet: true });
    await tg(env, "setMyDescription", { description: lang === "ru"
      ? "📅 Navbat — онлайн-запись без звонков.\n\n💈 Барбершоп, 💇‍♀️ салон красоты, 💅 маникюр, 🚗 автомойка, 🩺 врач, 📚 курсы — выберите место, услугу и удобное время. За час до визита придёт напоминание.\n\n🏪 Есть своё заведение? Добавьте его бесплатно за 2 минуты — клиенты будут записываться сами, а бот сразу сообщит о каждой записи.\n\nНажмите «Старт» 👇"
      : "📅 Navbat — qo'ng'iroqsiz onlayn yozilish.\n\n💈 Sartaroshxona, 💇‍♀️ go'zallik saloni, 💅 manikyur, 🚗 avtomoyka, 🩺 shifokor, 📚 kurslar — joy, xizmat va qulay vaqtni tanlang. Tashrifdan bir soat oldin eslatma keladi.\n\n🏪 O'z muassasangiz bormi? Uni 2 daqiqada bepul qo'shing — mijozlar o'zlari yoziladi, bot har bir yozuv haqida darhol xabar beradi.\n\n«Start»ni bosing 👇",
      ...(lang === "ru" ? {} : { language_code: lang }) }, { quiet: true });
    await tg(env, "setMyShortDescription", { short_description: lang === "ru"
      ? "Онлайн-запись в барбершоп, салон, на маникюр и др. без звонков. Добавьте своё заведение бесплатно 📅"
      : "Sartarosh, salon, manikyur va boshqalarga qo'ng'iroqsiz yozilish. Muassasangizni bepul qo'shing 📅",
      ...(lang === "ru" ? {} : { language_code: lang }) }, { quiet: true });
  }
  if (appUrl(env)) out.menu = await tg(env, "setChatMenuButton", { menu_button: { type: "web_app", text: "Navbat", web_app: { url: appUrl(env) } } }, { quiet: true });
  return out;
}

// ---------- help with the app button
async function helpScreen(env, u) {
  await send(env, u.id, t(u.lang, "help"), menuKb(u.lang));
  return send(env, u.id, "📱", ik([[btn(t(u.lang, "appMenuBtn"), "AP")]]));
}

// ---------- the Android app: a 6-digit code logs the app into this same account
async function appScreen(env, u) {
  const code = core.randomCode(6, true);
  await db.addLinkCode(env, code, u.id, "tg2app", 10 * 60000);
  const rows = env.PLAY_URL ? [[link(t(u.lang, "playBtn"), env.PLAY_URL)]] : [];
  return send(env, u.id, t(u.lang, "appText", code, !!env.PLAY_URL), rows.length ? ik(rows) : null);
}

// ---------- a location: the owner's venue point, or "nearby" for a client
async function onLocation(env, u, st, loc) {
  if (!core.validPoint(loc.latitude, loc.longitude)) return send(env, u.id, t(u.lang, "unknown"), menuKb(u.lang));
  if (st?.s === "reg" && st.step === "loc") {
    await send(env, u.id, t(u.lang, "mapSaved"), menuKb(u.lang));
    return regNext(env, u, st, { ...st.d, lat: +loc.latitude.toFixed(6), lng: +loc.longitude.toFixed(6) });
  }
  if (st?.s === "set_loc") {
    const v = await ownedVenue(env, u, st.vid);
    await db.setState(env, u.id, null);
    if (!v) return mainMenu(env, u);
    await db.updateVenue(env, v.id, { lat: +loc.latitude.toFixed(6), lng: +loc.longitude.toFixed(6) });
    await send(env, u.id, t(u.lang, "mapSaved"), menuKb(u.lang));
    return panel(env, u, null, v.id);
  }
  const list = await core.nearVenues(env, loc.latitude, loc.longitude, 10);
  if (!list.length) return send(env, u.id, t(u.lang, "nearNone"), ik(await catRows(env, u.lang)));
  const rows = list.map(v => [btn(`${CAT_ICON[v.category] || "✨"} ${v.name} · ${core.fmtKm(v.km)}` + (v.rating_n ? ` · ⭐${(v.rating_sum / v.rating_n).toFixed(1)}` : ""), "V:" + v.id)]);
  return send(env, u.id, t(u.lang, "nearTitle"), ik(rows));
}

// ---------- admin chat: moderation buttons (AV restore, AD delete venue, AH hide review)
async function adminCallback(env, q) {
  const [cmd, a] = (q.data || "").split(":");
  const chat = q.message.chat.id, mid = q.message.message_id;
  const note = async s => {
    await answer(env, q.id, s);
    await tg(env, "editMessageReplyMarkup", { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [] } }, { quiet: true });
    await send(env, chat, s, null, { reply_to_message_id: mid });
  };
  if (cmd === "AV") { const v = await core.adminRestore(env, +a); return note(v ? `✅ «${v.name}» возвращено в поиск.` : "Не найдено."); }
  if (cmd === "AD") { const v = await core.adminRemove(env, +a); return note(v ? `🗑 «${v.name}» удалено, записи отменены, клиенты уведомлены.` : "Не найдено."); }
  if (cmd === "AH") { const r = await db.hideReview(env, +a); return note(r ? "🙈 Отзыв скрыт." : "Не найдено."); }
  if (cmd === "AS" || cmd === "ASN") { const sg = await core.adminAddSub(env, +a, cmd === "AS"); return note(!sg ? "Уже решено." : cmd === "AS" ? `🏷 «${sg.name}» добавлено в фильтры.` : "Не добавлено."); }
  if (cmd === "AM" || cmd === "AMK") { const m = await trust.adminMark(env, +a, cmd === "AM"); return note(!m ? "Не найдено." : cmd === "AM" ? "✅ Отметка снята, клиенту сообщено." : "Отметка оставлена, клиенту сообщено."); }
  return answer(env, q.id);
}
