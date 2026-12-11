// Android app API end-to-end, against `wrangler dev` with a fake Telegram (run after test/e2e.mjs, same setup).
// PERSIST=<the --persist-to dir> lets the test move a booking into the past (to rate it) with `wrangler d1 execute`.
//   node test/app-e2e.mjs
import http from "node:http";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const RUN = "op" + Date.now().toString(36);
const WORKER = process.env.WORKER || "http://127.0.0.1:8787";
const PERSIST = process.env.PERSIST;
const calls = [];
let mid = 5000;
const fake = http.createServer((req, res) => {
  let body = "";
  req.on("data", c => body += c);
  req.on("end", () => {
    const method = req.url.split("/").pop();
    let p = {};
    try { p = body ? JSON.parse(body) : {}; } catch { const m = body.match(/name="chat_id"\r\n\r\n(-?\d+)/); p = { chat_id: m ? +m[1] : null, multipart: true }; }
    calls.push({ method, ...p });
    res.setHeader("Content-Type", "application/json");
    if (method === "getMe") return res.end(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: "navbat_test_bot" } }));
    if (method === "sendPhoto" && p.multipart) return res.end(JSON.stringify({ ok: true, result: { message_id: ++mid, chat: { id: p.chat_id }, photo: [{ file_id: "PHOTO" + mid }] } }));
    res.end(JSON.stringify({ ok: true, result: { message_id: ++mid, chat: { id: p.chat_id } } }));
  });
}).listen(8799);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { let n = -1; for (let i = 0; i < 40 && n !== calls.length; i++) { n = calls.length; await sleep(250); } };
async function api(token, method, path, body) {
  const r = await fetch(WORKER + "/api" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json", "X-App-Version": "1.0.0" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
}
let uid = Date.now() % 1e9 + 5e8;
async function tgPost(update) {
  const before = calls.length;
  const r = await fetch(WORKER + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "test" }, body: JSON.stringify({ update_id: uid++, ...update }) });
  assert.equal(r.status, 200);
  await settle();
  return calls.slice(before);
}
const tgUser = (id, name) => ({ id, is_bot: false, first_name: name, username: name.toLowerCase() });
const tgMsg = (id, name, extra) => tgPost({ message: { message_id: uid, from: tgUser(id, name), chat: { id, type: "private" }, date: 0, ...extra } });
const tgPress = (id, name, data, chat = id) => tgPost({ callback_query: { id: "q" + uid, from: tgUser(id, name), data, message: { message_id: 1, chat: { id: chat, type: chat < 0 ? "group" : "private" } } } });
const texts = (out, chat) => out.filter(c => c.chat_id === chat && c.text).map(c => c.text);
const sql = cmd => execSync(`npx wrangler d1 execute navbat-bot --local --persist-to "${PERSIST}" --command "${cmd}"`, { stdio: "pipe" });
const register = async (lang = "ru") => { const r = await api(null, "POST", "/app/register", { lang, age16: true, consent: "2026-12" }); assert.equal(r.status, 200); return r; };

// ---- config, register needs age + consent
let r = await api(null, "GET", "/app/config"); assert.equal(r.ok, true); assert.equal(r.policy, "2026-12");
r = await api(null, "POST", "/app/register", { lang: "ru" }); assert.equal(r.status, 400);
const O = await register(), C = await register("uz");
assert.ok(O.user.id < 0 && C.user.id < 0 && O.user.id !== C.user.id, "app users get distinct negative ids");
assert.match(O.token, /^nv_/);
r = await api("nv_" + "A".repeat(40), "GET", "/me"); assert.equal(r.status, 401);
r = await api(O.token, "GET", "/me"); assert.equal(r.user.id, O.user.id); assert.equal(r.user.telegram, false);
console.log("✔ register (16+ and consent), session token");

// ---- an app owner creates a venue with a map point (phone required)
const week = { 0: [0, 1440], 1: [0, 1440], 2: [0, 1440], 3: [0, 1440], 4: [0, 1440], 5: [0, 1440], 6: [0, 1440] };
r = await api(O.token, "POST", "/owner/venues", { name: "App Barber", category: "other", city: "Ташкент", phone: "+998901112233", lat: 41.3, lng: 69.2, week, services: [{ name: "Стрижка", duration: 30, price: 50000 }] });
assert.equal(r.status, 400); assert.equal(r.error, "category");   // 1.0.2: no "other"
r = await api(O.token, "POST", "/owner/venues", { name: "App Barber", category: "beauty", city: "Ташкент", phone: "+998901112233", week, services: [{ name: "Стрижка", duration: 30, price: 50000 }] });
assert.equal(r.status, 400); assert.equal(r.error, "point");      // 1.0.2: a point is required
r = await api(O.token, "POST", "/owner/venues", { name: "App Barber", category: "beauty", city: "Ташкент", lat: 41.3, lng: 69.2, week, services: [{ name: "Стрижка", duration: 30, price: 50000 }] });
assert.equal(r.status, 400); assert.equal(r.error, "phone");
r = await api(O.token, "POST", "/owner/venues", { name: "App Barber", category: "beauty", subs: ["barber", "nope"], city: "Ташкент", phone: "+998901112233", lat: 41.3111, lng: 69.2797, week,
  services: [{ name: "Стрижка", duration: 30, price: 50000 }] });
assert.equal(r.ok, true); const VID = r.id;
await api(O.token, "PUT", `/owner/v/${VID}`, { lead: 0 });
r = await api(C.token, "GET", "/venues?near=41.3264,69.2347");
const near = r.venues.find(v => v.id === VID); assert.ok(near && near.km > 3 && near.km < 5, "nearby with distance");
console.log("✔ app owner venue + nearby");

// ---- sync: catalog has the venue
r = await api(C.token, "GET", "/app/sync?since=0");
assert.ok(r.full && r.catalog.some(v => v.id === VID && v.lat === 41.3111 && v.services.length === 1), "catalog in sync");
const t0 = r.now;
r = await api(C.token, "GET", `/app/sync?since=${t0}`); assert.ok(!r.catalog.some(v => v.id === VID), "nothing changed → not sent again");
console.log("✔ sync (full + delta)");

// ---- booking from the app: name + phone required
r = await api(C.token, "GET", `/venues/${VID}`); const venue = r.venue, svc = venue.services[0].id, day = venue.days[0];
r = await api(C.token, "GET", `/slots?service=${svc}&date=${day}`); assert.ok(r.slots.length > 2, "free slots");
const slot = r.slots[1];
r = await api(C.token, "POST", "/book", { service: svc, date: day, start: slot }); assert.equal(r.error, "phone_required");
r = await api(C.token, "POST", "/book", { service: svc, date: day, start: slot, name: "Malika", phone: "+998 90 555 44 33" });
assert.equal(r.ok, true); const BID = r.id; assert.equal(r.booking.status, "active");
await settle();
r = await api(O.token, "GET", "/app/sync?since=0");
const ob = r.owner.find(x => x.venue.id === VID).bookings.find(b => b.id === BID);
assert.ok(ob && ob.app && ob.phone === "+998905554433" && ob.name === "Malika", "owner sees the app client with phone");
assert.ok(r.inbox.some(x => x.kind === "booking_new"), "owner inbox: new booking");
r = await api(C.token, "POST", "/reviews", { booking: BID, stars: 5 }); assert.equal(r.error, "not_yet");
console.log("✔ booking with phone, owner inbox, no review before the visit");

// ---- offline queue: the same op twice runs once
const slots2 = (await api(C.token, "GET", `/slots?service=${svc}&date=${day}`)).slots;
const opBody = { service: svc, date: day, start: slots2.at(-1) };
r = await api(C.token, "POST", "/app/ops", { ops: [{ id: RUN + "-book-0002", method: "POST", path: "/book", body: opBody }, { id: RUN + "-book-0002", method: "POST", path: "/book", body: opBody },
  { id: RUN + "-bad-00001", method: "POST", path: "/app/delete", body: { confirm: true } }] });
assert.equal(r.results[0].status, 200); assert.equal(r.results[1].repeat, true); assert.equal(r.results[1].body.id, r.results[0].body.id);
assert.equal(r.results[2].status, 400, "only whitelisted paths in the queue");
const OPB = r.results[0].body.id;
r = await api(C.token, "POST", "/app/ops", { ops: [{ id: RUN + "-cancel-001", method: "POST", path: `/my/${OPB}/cancel` }] }); assert.equal(r.results[0].status, 200);
console.log("✔ offline queue (idempotent, whitelisted)");

// ---- rating after the visit, owner reply
if (PERSIST) {
  sql(`UPDATE bookings SET starts_at = starts_at - 3 * 86400000, updated = updated + 1 WHERE id = ${BID}`);
  r = await api(C.token, "POST", "/reviews", { booking: BID, stars: 4, text: "Хорошо постригли" }); assert.equal(r.ok, true); const RID = r.id;
  r = await api(C.token, "POST", "/reviews", { booking: BID, stars: 1 }); assert.equal(r.error, "exists");
  r = await api(C.token, "GET", `/venues/${VID}`); assert.equal(r.venue.rating, 4); assert.equal(r.venue.ratingN, 1);
  r = await api(C.token, "POST", `/owner/reviews/${RID}/reply`, { text: "Спасибо!" }); assert.equal(r.status, 404, "only the owner replies");
  r = await api(O.token, "POST", `/owner/reviews/${RID}/reply`, { text: "Спасибо, ждём снова!" }); assert.equal(r.ok, true);
  r = await api(O.token, "POST", `/owner/reviews/${RID}/reply`, { text: "Ещё" }); assert.equal(r.error, "exists");
  r = await api(C.token, "GET", `/venues/${VID}/reviews`); assert.equal(r.reviews[0].reply, "Спасибо, ждём снова!");
  await settle();
  r = await api(C.token, "GET", "/app/inbox"); assert.ok(r.items.some(x => x.kind === "review_reply"), "client told about the reply");
  console.log("✔ rating after the visit, one per booking, owner reply");
} else console.log("… skipped rating (no PERSIST)");

// ---- complaints: 3 counted → hidden, admin restores from the admin chat
const X = [await register(), await register(), await register()];
r = await api(O.token, "POST", `/venues/${VID}/complaint`, { reason: "fraud" }); assert.equal(r.error, "own");
r = await api(X[0].token, "POST", `/venues/${VID}/complaint`, { reason: "nope" }); assert.equal(r.error, "reason");
if (PERSIST) sql(`UPDATE users SET created = created - 5 * 86400000 WHERE id IN (${X.map(x => x.user.id).join(",")})`);
for (const x of X) { r = await api(x.token, "POST", `/venues/${VID}/complaint`, { reason: "nosuch", text: "нет такого" }); assert.equal(r.ok, true); }
r = await api(X[0].token, "POST", `/venues/${VID}/complaint`, { reason: "fraud" }); assert.equal(r.error, "exists");
if (PERSIST) {
  r = await api(C.token, "GET", `/venues/${VID}`); assert.equal(r.venue.onCheck, true); assert.equal(r.venue.active, false);
  r = await api(C.token, "GET", "/venues?near=41.3264,69.2347"); assert.ok(!r.venues.some(v => v.id === VID), "hidden from search");
  await settle();
  assert.ok(calls.some(c => c.chat_id === -777 && /Заведение скрыто/.test(c.text || "") && JSON.stringify(c.reply_markup).includes("AV:" + VID)), "admin card with buttons");
  const out = await tgPress(8669704593, "Azizbek", "AV:" + VID, -777);
  assert.ok(texts(out, -777).some(s => /возвращено/.test(s)));
  r = await api(C.token, "GET", `/venues/${VID}`); assert.equal(r.venue.onCheck, false);
  const stranger = await tgPress(300, "Bobur", "AD:" + VID, -777);
  assert.ok(!texts(stranger, -777).length, "only admins moderate");
  console.log("✔ complaints → hidden → admin restores");
}

// ---- the bot: nearby by location, venue card has rating / map / complaint
let out = await tgMsg(700, "Nodir", { text: "/start" });
out = await tgPress(700, "Nodir", "L:ru");
out = await tgMsg(700, "Nodir", { location: { latitude: 41.3264, longitude: 69.2347 } });
const nearMsg = out.find(c => c.chat_id === 700 && /Ближайшие/.test(c.text || ""));
assert.ok(nearMsg && JSON.stringify(nearMsg.reply_markup).includes("V:" + VID), "bot: nearby list");
out = await tgPress(700, "Nodir", "V:" + VID);
const card = out.find(c => c.chat_id === 700 && /App Barber/.test(c.text || ""));
assert.ok(card && /⭐/.test(card.text) && /Пожаловаться/.test(JSON.stringify(card.reply_markup)) && /yandex/.test(JSON.stringify(card.reply_markup)), "bot card: rating, map, complaint");
console.log("✔ bot: nearby, rating, map, complaint");

// ---- link: code from the bot → the app logs into the Telegram account
out = await tgMsg(700, "Nodir", { text: "/app" });
const code = /<b>(\d{6})<\/b>/.exec(texts(out, 700).join("\n"))?.[1]; assert.ok(code, "bot gives a 6-digit code");
r = await api(C.token, "POST", "/app/link/code", { code: "000000" }); assert.equal(r.status, 404);
r = await api(C.token, "POST", "/app/link/code", { code }); assert.equal(r.ok, true); assert.equal(r.userId, 700);
r = await api(C.token, "GET", "/me"); assert.equal(r.user.id, 700); assert.equal(r.user.telegram, true);
r = await api(C.token, "GET", "/my"); assert.ok([...r.upcoming, ...r.history].some(b => b.id === BID), "bookings moved to the Telegram account");
console.log("✔ link: bot code → app account joins Telegram");

// ---- link the other way: app → t.me/bot?start=link_… → bot asks → yes
const D = await register();
r = await api(D.token, "POST", "/app/link/start"); const lc = /start=link_([A-Z0-9]{16})/.exec(r.url)?.[1]; assert.ok(lc);
await tgMsg(800, "Sardor", { text: "/start" }); await tgPress(800, "Sardor", "L:ru");
out = await tgMsg(800, "Sardor", { text: "/start link_" + lc }); assert.ok(texts(out, 800).some(s => /Связать приложение/.test(s)));
out = await tgPress(800, "Sardor", "LK:" + lc); assert.ok(texts(out, 800).some(s => /связано/.test(s)));
r = await api(D.token, "GET", "/me"); assert.equal(r.user.id, 800);
out = await tgPress(800, "Sardor", "LK:" + lc); assert.ok(texts(out, 800).some(s => /устарела/.test(s)), "a link works once");
console.log("✔ link: app → bot");

// ---- recovery code moves the account to a new phone
r = await api(O.token, "POST", "/app/recovery-code"); const rc = r.code; assert.match(rc, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
r = await api(null, "POST", "/app/recover", { code: "AAAA-BBBB-CCCC" }); assert.equal(r.status, 404);
r = await api(null, "POST", "/app/recover", { code: rc.toLowerCase() }); assert.equal(r.ok, true); assert.equal(r.user.id, O.user.id);
const O2 = r.token;
console.log("✔ recovery code");

// ---- push token, delete everything
r = await api(O2, "POST", "/app/push-token", { token: "fcm-test-token-0123456789" }); assert.equal(r.ok, true);
r = await api(O2, "POST", "/app/delete", {}); assert.equal(r.error, "confirm");
r = await api(O2, "POST", "/app/delete", { confirm: true }); assert.equal(r.ok, true);
r = await api(O2, "GET", "/me"); assert.equal(r.status, 401, "sessions are gone");
r = await api(O.token, "GET", "/me"); assert.equal(r.status, 401);
r = await api(null, "POST", "/app/recover", { code: rc }); assert.equal(r.status, 404, "recovery code is gone");
r = await api(X[1].token, "GET", `/app/sync?since=${t0}`); assert.ok(r.catalog.some(v => v.id === VID && v.removed), "venue removed from catalogs");
r = await api(X[1].token, "GET", `/venues/${VID}`); assert.equal(r.status, 404);
console.log("✔ delete all data (app)");

// ---- the bot: /delete_my_data asks, then deletes everything
out = await tgMsg(800, "Sardor", { text: "/delete_my_data" }); assert.ok(texts(out, 800).some(s => /Удалить все ваши данные/.test(s)));
out = await tgPress(800, "Sardor", "ER"); assert.ok(texts(out, 800).some(s => /Все ваши данные удалены/.test(s)));
r = await api(D.token, "GET", "/me"); assert.equal(r.status, 401, "linked app session gone too");
console.log("✔ /delete_my_data");

// ---- pages for Google Play
for (const p of ["/privacy", "/terms", "/delete", "/healthz"]) { const x = await fetch(WORKER + p); assert.equal(x.status, 200, p); }
let x = await fetch(WORKER + "/delete", { method: "POST", body: new URLSearchParams({ code: "AAAA-BBBB-CCCC", sure: "1" }) }); assert.equal(x.status, 404);
x = await fetch(WORKER + "/__scheduled?cron=*/5+*+*+*+*"); assert.equal(x.status, 200);
console.log("✔ privacy / terms / delete pages, cron");

console.log("\nAPP OK");
fake.close();
process.exit(0);
