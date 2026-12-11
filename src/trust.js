// Client reliability (PLAN_1.0.2.md): 100% + marks of the last 90 days, 0..100.
// Venues mark a visit (noshow / late / conflict / good / came); the system adds visit +2 and late cancel −5.
// Only venues see the notes; the client sees the % and the reasons, and can dispute a minus once (the admin decides).
import * as db from "./db.js";
import { notify } from "./notify.js";
import { esc, ik, btn } from "./tg.js";
import { toAdmin, userRef } from "./admin.js";
import { fmtMin, fmtDate } from "./time.js";

export const DELTA = { visit: 2, noshow: -15, late: -5, late_cancel: -5, conflict: -10, good: 0 };
export const OWNER_KINDS = ["came", "noshow", "late", "conflict", "good"];
const WINDOW = 90 * 86400000, DAY = 86400000;
export const MARK_HOURS = 24;             // the venue can mark a visit until 24 h after it ended
export const LOW = 70, VERY_LOW = 50;     // < 70%: 1 active booking; < 50%: the venue confirms
export const BLOCK_NOSHOWS = 3, BLOCK_DAYS = 7;

const L = {
  ru: {
    kind: { visit: "визит", noshow: "не пришёл", late: "опоздал", late_cancel: "поздняя отмена", conflict: "конфликт", good: "всё отлично" },
    marked: (venue, kind, d, score) => `📋 <b>${esc(venue)}</b> отметило ваш визит: <b>${kind}</b>${d ? ` (${d > 0 ? "+" : ""}${d}%)` : ""}.\nВаша надёжность: <b>${score}%</b>.\n\nЕсли это ошибка — оспорьте, администратор проверит.`,
    lateCancel: (venue, score) => `⏰ Отмена меньше чем за 2 часа до визита в <b>${esc(venue)}</b>: −5% надёжности. Сейчас: <b>${score}%</b>.`,
    dispute: "⚖️ Оспорить",
    disputed: "Спор отправлен администратору. Ответ придёт сюда.",
    removed: (kind, score) => `✅ Администратор снял отметку «${kind}». Надёжность: <b>${score}%</b>.`,
    kept: kind => `Администратор проверил отметку «${kind}» и оставил её.`,
    pendingOwner: score => `⚠️ У клиента низкая надёжность (${score}%). Запись ждёт вашего подтверждения — без него отменится за час до визита.`,
    confirmBtn: "✅ Подтвердить", declineBtn: "✖️ Отклонить",
    confirmed: (venue, day, time) => `✅ <b>${esc(venue)}</b> подтвердило запись: ${day}, <b>${time}</b>.`,
    notConfirmed: (venue, day, time) => `✖️ <b>${esc(venue)}</b> не подтвердило запись на ${day}, ${time}. Запись отменена.`,
    blocked: until => `⛔ Запись временно недоступна: 3 неявки за 30 дней. Можно снова с ${until}.`,
    lowLimit: score => `Ваша надёжность ${score}%: можно иметь только 1 активную запись. Приходите на визиты — процент растёт.`,
    needConfirm: score => `Ваша надёжность ${score}%: заведение подтвердит запись, мы сообщим.`,
  },
  uz: {
    kind: { visit: "tashrif", noshow: "kelmadi", late: "kechikdi", late_cancel: "kech bekor qilish", conflict: "nizo", good: "hammasi a'lo" },
    marked: (venue, kind, d, score) => `📋 <b>${esc(venue)}</b> tashrifingizni belgiladi: <b>${kind}</b>${d ? ` (${d > 0 ? "+" : ""}${d}%)` : ""}.\nIshonchliligingiz: <b>${score}%</b>.\n\nXato bo'lsa — e'tiroz bildiring, administrator tekshiradi.`,
    lateCancel: (venue, score) => `⏰ <b>${esc(venue)}</b>ga tashrifdan 2 soatdan kam vaqt qolganda bekor qilindi: ishonchlilik −5%. Hozir: <b>${score}%</b>.`,
    dispute: "⚖️ E'tiroz",
    disputed: "E'tiroz administratorga yuborildi. Javob shu yerga keladi.",
    removed: (kind, score) => `✅ Administrator «${kind}» belgisini olib tashladi. Ishonchlilik: <b>${score}%</b>.`,
    kept: kind => `Administrator «${kind}» belgisini tekshirib, qoldirdi.`,
    pendingOwner: score => `⚠️ Mijozning ishonchliligi past (${score}%). Yozuv tasdiqlashingizni kutmoqda — tasdiqlanmasa, tashrifdan bir soat oldin bekor bo'ladi.`,
    confirmBtn: "✅ Tasdiqlash", declineBtn: "✖️ Rad etish",
    confirmed: (venue, day, time) => `✅ <b>${esc(venue)}</b> yozuvni tasdiqladi: ${day}, <b>${time}</b>.`,
    notConfirmed: (venue, day, time) => `✖️ <b>${esc(venue)}</b> ${day}, ${time} dagi yozuvni tasdiqlamadi. Yozuv bekor qilindi.`,
    blocked: until => `⛔ Yozilish vaqtincha yopiq: 30 kunda 3 marta kelmagansiz. ${until} dan yana mumkin.`,
    lowLimit: score => `Ishonchliligingiz ${score}%: faqat 1 ta faol yozuv mumkin. Tashriflarga keling — foiz oshadi.`,
    needConfirm: score => `Ishonchliligingiz ${score}%: muassasa yozuvni tasdiqlaydi, sizga xabar beramiz.`,
  },
};
export const tt = lang => L[lang === "uz" ? "uz" : "ru"];
const langOf = async (env, uid) => (await db.getUser(env, uid))?.lang || "ru";
const one = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results || [];
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();

// ---------- the score
export async function trustOf(env, uid, now = Date.now()) {
  const marks = await all(env, `SELECT m.*, v.name venue FROM client_marks m LEFT JOIN venues v ON v.id = m.venue_id
    WHERE m.user_id = ? AND m.created > ? AND m.removed = 0 ORDER BY m.created DESC`, uid, now - WINDOW);
  return calc(marks, now);
}
// pure: marks → {score, noshows30, blockedUntil, marks}
export function calc(marks, now = Date.now()) {
  const live = marks.filter(m => !m.removed && m.created > now - WINDOW);
  const score = Math.max(0, Math.min(100, 100 + live.reduce((s, m) => s + (m.delta || 0), 0)));
  const ns = live.filter(m => m.kind === "noshow" && m.created > now - 30 * DAY).sort((a, b) => b.created - a.created);
  const blockedUntil = ns.length >= BLOCK_NOSHOWS && ns[0].created + BLOCK_DAYS * DAY > now ? ns[0].created + BLOCK_DAYS * DAY : null;
  return { score, noshows30: ns.length, blockedUntil, marks: live };
}
// what the rules allow at booking time → {ok, confirm} | {ok:false, error, score, until}
export function rules(tr, activeCount) {
  if (tr.blockedUntil) return { ok: false, error: "blocked", until: tr.blockedUntil, score: tr.score };
  if (tr.score < LOW && activeCount >= 1) return { ok: false, error: "low_limit", score: tr.score };
  return { ok: true, confirm: tr.score < VERY_LOW ? 0 : 1, score: tr.score };
}
export async function canBook(env, uid) {
  const tr = await trustOf(env, uid);
  const a = await one(env, "SELECT COUNT(*) n FROM bookings WHERE user_id = ? AND status = 'active' AND starts_at > ?", uid, Date.now());
  return rules(tr, a?.n || 0);
}
export const fmtUntil = ms => { const d = new Date(ms + 5 * 3600000); return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
export function refuseText(lang, r) {
  const T = tt(lang);
  return r.error === "blocked" ? T.blocked(fmtUntil(r.until)) : T.lowLimit(r.score);
}

// what the client sees: % + reasons (never the venues' texts)
export async function myTrust(env, uid) {
  const tr = await trustOf(env, uid);
  return { score: tr.score, blockedUntil: tr.blockedUntil, low: tr.score < LOW, veryLow: tr.score < VERY_LOW,
    marks: tr.marks.filter(m => m.delta !== 0).slice(0, 30).map(m => ({ id: m.id, kind: m.kind, delta: m.delta, venue: m.venue || "—", created: m.created,
      canDispute: m.delta < 0 && !m.disputed, disputed: !!m.disputed })) };
}
// what a venue sees about a client of its booking: % + counts + notes of all venues (no venue names)
export async function clientCard(env, uid) {
  const tr = await trustOf(env, uid);
  const counts = {};
  for (const m of tr.marks) counts[m.kind] = (counts[m.kind] || 0) + 1;
  const notes = tr.marks.filter(m => ["noshow", "late", "conflict", "good"].includes(m.kind)).slice(0, 10)
    .map(m => ({ kind: m.kind, text: m.text || null, created: m.created }));
  return { score: tr.score, counts, notes, low: tr.score < LOW };
}

// ---------- marks
async function addMark(env, { uid, vid, bid, kind, text }) {
  return one(env, `INSERT INTO client_marks(user_id, venue_id, booking_id, kind, delta, text, created) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(booking_id, kind) DO NOTHING RETURNING *`, uid, vid, bid, kind, DELTA[kind] ?? 0, text || null, Date.now());
}
// b = db.getBooking row. → {ok, mark} | {error}
export async function ownerMark(env, owner, b, kind, text) {
  if (!b || b.owner_id !== owner.id) return { error: "booking" };
  if (!OWNER_KINDS.includes(kind)) return { error: "kind" };
  const end = b.starts_at + (b.end_min - b.start_min) * 60000;
  if (b.starts_at > Date.now()) return { error: "future" };
  if (Date.now() > end + MARK_HOURS * 3600000) return { error: "late" };
  if (!["active", "noshow"].includes(b.status)) return { error: "status" };
  const clean = text ? String(text).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200) || null : null;
  if (kind === "came") {
    if (b.status !== "active") return { error: "status" };
    await run(env, "UPDATE bookings SET came = 1, updated = ? WHERE id = ?", Date.now(), b.id);
    return { ok: true };
  }
  // one venue note per visit (noshow / late / conflict / good); noshow also changes the booking
  const prev = await one(env, "SELECT id FROM client_marks WHERE booking_id = ? AND kind IN ('noshow','late','conflict','good') AND removed = 0", b.id);
  if (prev) return { error: "exists" };
  if (kind === "noshow") {
    if (!(await db.setNoShow(env, b.id))) return { error: "status" };
    await run(env, "DELETE FROM client_marks WHERE booking_id = ? AND kind = 'visit'", b.id);
  }
  const m = await addMark(env, { uid: b.user_id, vid: b.venue_id, bid: b.id, kind, text: clean });
  if (!m) return { error: "exists" };
  if (m.delta) await tellClient(env, b.user_id, m, b.venue);
  return { ok: true, mark: m };
}
async function tellClient(env, uid, m, venue) {
  const lang = await langOf(env, uid), T = tt(lang), tr = await trustOf(env, uid);
  await notify(env, uid, { kind: "trust_mark", data: { mark: m.id, booking: m.booking_id }, text: T.marked(venue, T.kind[m.kind], m.delta, tr.score),
    kb: m.delta < 0 ? ik([[btn(T.dispute, "TD:" + m.id)]]) : null });
}
// the client cancelled: less than 2 hours before → −5
export async function onClientCancel(env, b) {
  if (b.starts_at - Date.now() >= 2 * 3600000) return;
  const m = await addMark(env, { uid: b.user_id, vid: b.venue_id, bid: b.id, kind: "late_cancel" });
  if (!m) return;
  const lang = await langOf(env, b.user_id), tr = await trustOf(env, b.user_id);
  await notify(env, b.user_id, { kind: "trust_mark", data: { mark: m.id, booking: b.id }, text: tt(lang).lateCancel(b.venue, tr.score),
    kb: ik([[btn(tt(lang).dispute, "TD:" + m.id)]]) });
}

// ---------- disputes
export async function dispute(env, u, markId, text) {
  const m = await one(env, "SELECT m.*, v.name venue FROM client_marks m LEFT JOIN venues v ON v.id = m.venue_id WHERE m.id = ?", markId);
  if (!m || m.user_id !== u.id || m.removed) return { error: "mark" };
  if (m.delta >= 0) return { error: "kind" };
  if (m.disputed) return { error: "exists" };
  await run(env, "UPDATE client_marks SET disputed = 1 WHERE id = ?", m.id);
  const clean = text ? String(text).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 300) : "";
  const who = u.id > 0 ? userRef(u.name, u.username, u.id) : `${esc(u.name || "—")} 📱 #${u.id}`;
  await toAdmin(env, `⚖️ <b>Спор об отметке</b> #${m.id}\n🏪 ${esc(m.venue || "—")} → «${tt("ru").kind[m.kind]}» (${m.delta}%)` +
    (m.text ? `\n📝 заведение: «${esc(m.text)}»` : "") + (clean ? `\n💬 клиент: «${esc(clean)}»` : "") + `\n👤 ${who}`,
    { uid: u.id, kb: ik([[btn("✅ Снять отметку", "AM:" + m.id), btn("Оставить", "AMK:" + m.id)]]) });
  return { ok: true };
}
export async function adminMark(env, markId, remove) {
  const m = await one(env, "SELECT * FROM client_marks WHERE id = ?", markId);
  if (!m) return null;
  if (remove) {
    await run(env, "UPDATE client_marks SET removed = 1 WHERE id = ?", m.id);
    // a removed "didn't come" gives the visit back
    if (m.kind === "noshow" && m.booking_id) await run(env, "UPDATE bookings SET status = 'active', updated = ? WHERE id = ? AND status = 'noshow'", Date.now(), m.booking_id);
  }
  const lang = await langOf(env, m.user_id), T = tt(lang), tr = await trustOf(env, m.user_id);
  await notify(env, m.user_id, { kind: "trust_dispute", data: { mark: m.id }, text: remove ? T.removed(T.kind[m.kind], tr.score) : T.kept(T.kind[m.kind]) });
  return m;
}

// ---------- bookings that wait for the venue (client < 50%)
export async function confirmBooking(env, owner, b, yes, dayLabel) {
  if (!b || b.owner_id !== owner.id) return { error: "booking" };
  if (b.status !== "active" || b.confirm) return { ok: true, already: true };
  const lang = await langOf(env, b.user_id), T = tt(lang);
  if (yes) {
    await run(env, "UPDATE bookings SET confirm = 1, updated = ? WHERE id = ?", Date.now(), b.id);
    await notify(env, b.user_id, { kind: "booking_confirmed", data: { booking: b.id, venue: b.venue_id }, text: T.confirmed(b.venue, dayLabel(lang, b), fmtMin(b.start_min)) });
  } else if (await db.cancelBooking(env, b.id, "cancelled_venue")) {
    await notify(env, b.user_id, { kind: "booking_cancelled", data: { booking: b.id, venue: b.venue_id, by: "venue" }, text: T.notConfirmed(b.venue, fmtDate(b.date), fmtMin(b.start_min)) });
  }
  return { ok: true };
}

// ---------- cron
// 1) not confirmed an hour before → cancelled; 2) visits whose marking window closed → +2 (or nothing for checkin venues without "came")
export async function trustCron(env) {
  const now = Date.now();
  const pend = await all(env, `SELECT b.*, v.name venue FROM bookings b JOIN venues v ON v.id = b.venue_id
    WHERE b.status = 'active' AND b.confirm = 0 AND b.starts_at <= ? AND b.starts_at > ? LIMIT 50`, now + 3600000, now - DAY);
  for (const b of pend) if (await db.cancelBooking(env, b.id, "cancelled_venue")) {
    const T = tt(await langOf(env, b.user_id));
    await notify(env, b.user_id, { kind: "booking_cancelled", data: { booking: b.id, venue: b.venue_id, by: "venue" }, text: T.notConfirmed(b.venue, fmtDate(b.date), fmtMin(b.start_min)) });
  }
  const due = await all(env, `SELECT b.id, b.user_id, b.venue_id, b.came, v.checkin FROM bookings b JOIN venues v ON v.id = b.venue_id
    WHERE b.status = 'active' AND b.settled = 0 AND b.starts_at > ? AND b.starts_at + (b.end_min - b.start_min) * 60000 + ? <= ? LIMIT 100`,
    now - 7 * DAY, MARK_HOURS * 3600000, now);
  for (const b of due) {
    await run(env, "UPDATE bookings SET settled = 1 WHERE id = ?", b.id);
    if (!b.checkin || b.came) await addMark(env, { uid: b.user_id, vid: b.venue_id, bid: b.id, kind: "visit" });
  }
  return { cancelled: pend.length, settled: due.length };
}
