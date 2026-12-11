// Business actions shared by the chat bot, the Mini App and the Android app (same rules, same notifications).
import * as db from "./db.js";
import { notify, who as whoFmt } from "./notify.js";
import { t, tx, CAT_ICON } from "./texts.js";
import { localNow, addDays, weekday, fmtMin, fmtDate } from "./time.js";
import { esc, ik, btn } from "./tg.js";
import { toAdmin, userRef, eraseAdminTraces } from "./admin.js";
import { CATS, catName, extraSubs, subName, parseSubs, joinSubs } from "./cats.js";
import * as trust from "./trust.js";

export const REASONS = ["nosuch", "fraud", "rude", "wrong", "other"];
export const HIDE_AFTER = 3;   // complaints from different people (30 days) → hidden until the admin decides

export function dayLabel(lang, date, today) {
  const T = tx(lang);
  if (date === today) return `${T.today} ${fmtDate(date)}`;
  if (date === addDays(today, 1)) return `${T.tomorrow} ${fmtDate(date)}`;
  return `${T.wd[weekday(date)]} ${fmtDate(date)}`;
}
export const who = (name, username, phone, uid) => whoFmt(esc, name, username, phone, uid);
const adminWho = u => u.id > 0 ? userRef(u.name, u.username, u.id) : `${esc(u.name || "—")} 📱 #${u.id}`;
const langOf = async (env, uid) => (await db.getUser(env, uid))?.lang || "ru";

// ---------- bookings
// table booking: "Столик · 👥 4 гостя" (+ "· стол 2" for the owner)
export function svcWith(lang, s, guests, table) {
  if (!guests) return s;
  const T = tx(lang);
  return { ...s, name: `${s.name} · ${T.guestsTag(guests)}` + (table ? ` · ${T.tableTag(table)}` : "") };
}
export async function bookedNotify(env, u, v, s, date, min, id, src = "", extra = {}) {
  const ol = await langOf(env, v.owner_id);
  await notify(env, v.owner_id, { kind: "booking_new", data: { booking: id, venue: v.id, date, start: min },
    text: t(ol, "newBooking", v, svcWith(ol, s, extra.guests, extra.table), dayLabel(ol, date, localNow(v.tz).date), fmtMin(min), who(u.name, u.username, u.phone, u.id)) +
      (extra.pending ? "\n\n" + trust.tt(ol).pendingOwner(extra.score) : ""),
    kb: extra.pending ? ik([[btn(trust.tt(ol).confirmBtn, "OK:" + id), btn(trust.tt(ol).declineBtn, "OKN:" + id)]]) : ik([[btn(t(ol, "ownerCancelBtn", fmtMin(min)), "OX:" + id)]]) });
  await toAdmin(env, `📅 <b>Новая запись</b> #${id}${src}${extra.pending ? " ⏳ надёжность " + extra.score + "%" : ""}\n🏪 ${esc(v.name)} — ${esc(svcWith("ru", s, extra.guests, extra.table).name)}\n🕘 ${fmtDate(date)}, ${fmtMin(min)}\n👤 ${adminWho(u)}`, { uid: u.id });
}
// b = db.getBooking row
export async function clientCancelledNotify(env, b, u) {
  const ol = await langOf(env, b.owner_id);
  await notify(env, b.owner_id, { kind: "booking_cancelled", data: { booking: b.id, venue: b.venue_id, by: "client" },
    text: t(ol, "clientCancelled", { name: b.venue }, b.service, fmtDate(b.date), fmtMin(b.start_min), who(u.name, u.username, u.phone, u.id)) });
}
export async function venueCancelledNotify(env, b, venueName) {
  const cl = await langOf(env, b.user_id);
  await notify(env, b.user_id, { kind: "booking_cancelled", data: { booking: b.id, venue: b.venue_id, by: "venue" },
    text: t(cl, "venueCancelled", { name: venueName || b.venue }, b.service, fmtDate(b.date), fmtMin(b.start_min)) });
}
// the venue stops (deleted by the owner or the admin): future bookings are cancelled, clients are told
export async function cancelVenueFuture(env, v) {
  for (const bk of await db.futureBookings(env, v.id))
    if (await db.cancelBooking(env, bk.id, "cancelled_venue")) await venueCancelledNotify(env, { ...bk, venue: v.name }, v.name);
}

// ---------- reviews: only after the visit, one per booking
export const visitEnded = b => b.starts_at + (b.end_min - b.start_min) * 60000 <= Date.now();
// → {review} or {error: "booking" | "not_yet" | "exists" | "stars"}
export async function addReview(env, u, bid, stars, text) {
  stars = Math.round(+stars);
  if (!(stars >= 1 && stars <= 5)) return { error: "stars" };
  const b = await db.getBooking(env, bid);
  if (!b || b.user_id !== u.id || b.status !== "active") return { error: "booking" };
  if (!visitEnded(b)) return { error: "not_yet" };
  const clean = text ? String(text).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 500) || null : null;
  const r = await db.addReview(env, b, u.id, stars, clean);
  if (!r) return { error: "exists" };
  await reviewNotify(env, r, b, u);
  return { review: r };
}
export async function reviewNotify(env, r, b, u) {
  const ol = await langOf(env, b.owner_id);
  await notify(env, b.owner_id, { kind: "review_new", data: { review: r.id, venue: b.venue_id }, text: t(ol, "reviewNew", b.venue, r.stars, r.text),
    kb: ik([[btn(t(ol, "replyBtn", "").trim(), "RR:" + r.id)]]) });
  if (r.stars <= 2) await toAdmin(env, `⭐ <b>Низкая оценка</b> ${r.stars}/5 — ${esc(b.venue)} #${b.venue_id}\n` + (r.text ? `«${esc(r.text)}»\n` : "") + `👤 ${adminWho(u)}`,
    { uid: u.id, kb: ik([[btn("🙈 Скрыть отзыв", "AH:" + r.id)]]) });
}
// text added after the stars (bot: the second step)
export async function reviewText(env, u, rid, text) {
  await db.setReviewText(env, rid, u.id, String(text).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 500));
}
export async function replyReview(env, owner, rid, text) {
  const r = await db.getReview(env, rid);
  if (!r || r.owner_id !== owner.id) return { error: "review" };
  const clean = String(text || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 500);
  if (clean.length < 2) return { error: "text" };
  if (!(await db.setReply(env, rid, clean))) return { error: "exists" };
  await db.touchVenue(env, r.venue_id);
  const cl = await langOf(env, r.user_id);
  await notify(env, r.user_id, { kind: "review_reply", data: { review: r.id, venue: r.venue_id }, text: t(cl, "reviewReplied", r.venue, clean) });
  return { ok: true };
}
export async function reportReview(env, u, rid) {
  const r = await db.getReview(env, rid);
  if (!r || r.hidden) return { error: "review" };
  if ((await db.hit(env, `rr:${u.id}`, 86400000)) > 10) return { error: "limit" };
  await toAdmin(env, `🚩 <b>Жалоба на отзыв</b> #${r.id} — ${esc(r.venue)}\n${"★".repeat(r.stars)}\n` + (r.text ? `«${esc(r.text)}»` : "—") + `\n👤 пожаловался: ${adminWho(u)}`,
    { uid: u.id, kb: ik([[btn("🙈 Скрыть отзыв", "AH:" + r.id)]]) });
  return { ok: true };
}
// cron: an hour after the visit — ask for stars (Telegram buttons; app users get a push that opens the review screen)
export async function reviewPrompts(env) {
  const due = await db.reviewDue(env, Date.now());
  for (const b of due) {
    await db.markReviewAsked(env, b.id);
    const lang = await langOf(env, b.user_id);
    await notify(env, b.user_id, { kind: "review_ask", data: { booking: b.id, venue: b.venue_id }, text: t(lang, "reviewAsk", b.venue, b.service),
      kb: ik([[1, 2, 3, 4, 5].map(n => btn(`${n}⭐`, `RV:${b.id}:${n}`))]) });
  }
  return due.length;
}

// ---------- complaints: 3 counted complaints in 30 days → hidden, the admin decides
export async function complain(env, u, vid, reason, text) {
  const v = await db.getVenue(env, vid);
  if (!v) return { error: "venue" };
  if (v.owner_id === u.id) return { error: "own" };
  if (!REASONS.includes(reason)) return { error: "reason" };
  if ((await db.userComplaintsSince(env, u.id, Date.now() - 86400000)) >= 5) return { error: "limit" };
  // anti-abuse: counts only if the author has ever booked or the account is ≥ 3 days old
  const counted = (await db.userHasBooking(env, u.id)) || (u.created && Date.now() - u.created >= 3 * 86400000);
  const c = await db.addComplaint(env, v.id, u.id, reason, text ? String(text).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 300) : null, counted);
  if (!c) return { error: "exists" };
  const list = await db.countedComplaints(env, v.id, Math.max(v.mod_ok || 0, Date.now() - 30 * 86400000));
  const R = tx("ru").reasons;
  if (!v.hidden && new Set(list.map(x => x.user_id)).size >= HIDE_AFTER) {
    await db.updateVenue(env, v.id, { hidden: 1 });
    const ol = await langOf(env, v.owner_id);
    await notify(env, v.owner_id, { kind: "venue_hidden", data: { venue: v.id }, text: t(ol, "venueHiddenOwner", v.name) });
    await toAdmin(env, `🚨 <b>Заведение скрыто</b> — ${list.length} жалоб(ы)\n${CAT_ICON[v.category] || "✨"} <b>${esc(v.name)}</b> #${v.id}` +
      (v.city || v.address ? `\n📍 ${esc([v.city, v.address].filter(Boolean).join(", "))}` : "") + (v.phone ? `\n📞 ${esc(v.phone)}` : "") +
      "\n\n" + list.slice(-8).map(x => `• ${R[x.reason] || x.reason}` + (x.text ? `: «${esc(x.text)}»` : "")).join("\n"),
      { uid: v.owner_id, kb: ik([[btn("✅ Вернуть", "AV:" + v.id), btn("🗑 Удалить", "AD:" + v.id)]]) });
  } else {
    await toAdmin(env, `⚠️ <b>Жалоба</b> на ${esc(v.name)} #${v.id}: ${R[reason]}` + (c.text ? ` — «${esc(c.text)}»` : "") +
      `\n👤 ${adminWho(u)}${counted ? "" : " (не считается: новый аккаунт)"} · всего: ${list.length}/${HIDE_AFTER}`, { uid: u.id });
  }
  return { ok: true };
}
// admin buttons in the admin chat
export async function adminRestore(env, vid) {
  const v = await db.getVenue(env, vid);
  if (!v) return null;
  await db.updateVenue(env, v.id, { hidden: 0, mod_ok: Date.now() });
  await notify(env, v.owner_id, { kind: "venue_restored", data: { venue: v.id }, text: t(await langOf(env, v.owner_id), "venueRestoredOwner", v.name) });
  return v;
}
export async function adminRemove(env, vid) {
  const v = await db.getVenue(env, vid);
  if (!v) return null;
  await cancelVenueFuture(env, v);
  await db.updateVenue(env, v.id, { active: 0, deleted: 1, hidden: 1 });
  await notify(env, v.owner_id, { kind: "venue_removed", data: { venue: v.id }, text: t(await langOf(env, v.owner_id), "venueRemovedOwner", v.name) });
  return v;
}

// ---------- subcategories: an owner suggests one, the admin adds it with a button
export async function suggestSub(env, u, v, name) {
  const clean = String(name || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 40);
  if (clean.length < 2 || !CATS.includes(v.category)) return { error: "name" };
  if ((await db.hit(env, `sg:${u.id}`, 86400000)) > 5) return { error: "limit" };
  const sg = await db.addSuggest(env, v.id, u.id, v.category, clean);
  await toAdmin(env, `🏷 <b>Новая подкатегория?</b> «${esc(clean)}»\nв категории «${catName("ru", v.category)}» — для ${esc(v.name)} #${v.id}\n👤 ${adminWho(u)}` +
    "\n\nДобавить — появится в фильтрах. Перевод на узбекский можно поправить потом в базе (subcats).",
    { uid: u.id, kb: ik([[btn("✅ Добавить", "AS:" + sg.id), btn("✖️ Нет", "ASN:" + sg.id)]]) });
  return { ok: true };
}
export async function adminAddSub(env, sid, yes) {
  const sg = await db.getSuggest(env, sid);
  if (!sg || sg.done) return null;
  await db.doneSuggest(env, sg.id);
  if (!yes) return sg;
  const key = "x" + sg.id;
  await db.addSubcat(env, key, sg.cat, sg.name, sg.name);
  const v = await db.getVenue(env, sg.venue_id);
  if (v && v.category === sg.cat) {
    await db.updateVenue(env, v.id, { subs: joinSubs([...parseSubs(v.subs), key]) });
    await notify(env, v.owner_id, { kind: "subcat_added", data: { venue: v.id }, text: t(await langOf(env, v.owner_id), "subsAdded", sg.name, v.name) });
  }
  return sg;
}
// subs from a request: only known keys of the category
export async function cleanSubs(env, cat, list) {
  if (!CATS.includes(cat)) return [];
  const extra = await extraSubs(env);
  return [...new Set((Array.isArray(list) ? list : parseSubs(list)).map(String))].filter(k => subName("ru", cat, k, extra)).slice(0, 30);
}

// cron, once a day: venues without a point or a category get a reminder (every 3 days)
export async function nagOwners(env) {
  const list = await db.venuesToNag(env, Date.now());
  for (const v of list) {
    await db.updateVenue(env, v.id, { nag_at: Date.now() });
    const ol = await langOf(env, v.owner_id);
    const text = [v.lat == null && t(ol, "nagLoc", v.name), !v.category && t(ol, "nagCat", v.name)].filter(Boolean).join("\n\n");
    await notify(env, v.owner_id, { kind: "venue_nag", data: { venue: v.id }, text, kb: ik([[btn(t(ol, "menuVenue"), "P:" + v.id)]]) });
  }
  return list.length;
}

// ---------- map: distance in km
export function km(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const validPoint = (lat, lng) => Number.isFinite(+lat) && Number.isFinite(+lng) && Math.abs(+lat) <= 90 && Math.abs(+lng) <= 180 && !(+lat === 0 && +lng === 0);
export async function nearVenues(env, lat, lng, n = 10) {
  const here = { lat: +lat, lng: +lng };
  return (await db.venuesWithPoint(env)).map(v => ({ ...v, km: km(here, v) })).sort((a, b) => a.km - b.km).slice(0, n);
}
export const fmtKm = d => d < 1 ? `${Math.round(d * 1000 / 10) * 10} м` : `${d.toFixed(d < 10 ? 1 : 0)} км`;
export const mapUrl = v => `https://yandex.com/maps/?pt=${v.lng},${v.lat}&z=17&l=map`;

// ---------- accounts
// an app account joins a Telegram account (everything moves to the Telegram id)
export async function linkAccounts(env, appUid, tgUid) {
  if (!(appUid < 0 && tgUid > 0)) return false;
  await db.mergeUser(env, appUid, tgUid);
  await toAdmin(env, `🔗 Приложение #${appUid} связано с Telegram ${userRef("аккаунт", null, tgUid)}`, { uid: tgUid });
  return true;
}

// "delete all my data": cancel what involves other people (they are told), then delete every row
export async function eraseUser(env, uid) {
  const u = await db.getUser(env, uid);
  if (!u) return false;
  for (const b of await db.userBookings(env, uid))
    if (b.starts_at > Date.now() && await db.cancelBooking(env, b.id, "cancelled_client")) await clientCancelledNotify(env, b, { ...u, name: "—", username: null, phone: null });
  for (const v of await db.ownerVenues(env, uid)) await cancelVenueFuture(env, v);
  await eraseAdminTraces(env, uid);
  await db.eraseUserRows(env, uid);
  await toAdmin(env, `🗑 Пользователь удалил все свои данные (${uid > 0 ? "Telegram" : "приложение"}).`);
  return true;
}

// random codes: no look-alike letters
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomCode(n, digits = false) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map(b => digits ? String(b % 10) : ABC[b % ABC.length]).join("");
}
export async function sha256(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
