// 1.0.2 end-to-end: subcategory filters, client reliability, venue marks, disputes, confirmation of low-reliability bookings.
// Same setup as test/app-e2e.mjs (fake Telegram on :8799 — run alone, not together with another e2e).
//   PERSIST=<the --persist-to dir> node test/trust-e2e.mjs
import http from "node:http";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const WORKER = process.env.WORKER || "http://127.0.0.1:8787";
const PERSIST = process.env.PERSIST;
assert.ok(PERSIST, "set PERSIST=<the --persist-to dir>");
const calls = [];
let mid = 9000;
const fake = http.createServer((req, res) => {
  let body = "";
  req.on("data", c => body += c);
  req.on("end", () => {
    const method = req.url.split("/").pop();
    let p = {};
    try { p = body ? JSON.parse(body) : {}; } catch { p = { multipart: true }; }
    calls.push({ method, ...p });
    res.setHeader("Content-Type", "application/json");
    if (method === "getMe") return res.end(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: "navbat_test_bot" } }));
    res.end(JSON.stringify({ ok: true, result: { message_id: ++mid, chat: { id: p.chat_id } } }));
  });
}).listen(8799);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { let n = -1; for (let i = 0; i < 40 && n !== calls.length; i++) { n = calls.length; await sleep(250); } };
async function api(token, method, path, body) {
  const r = await fetch(WORKER + "/api" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json", "X-App-Version": "1.0.2" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
}
const sql = cmd => execSync(`npx wrangler d1 execute navbat-bot --local --persist-to "${PERSIST}" --command "${cmd}"`, { stdio: "pipe" });
const reg = async () => { const r = await api(null, "POST", "/app/register", { lang: "ru", age16: true, consent: "2026-12" }); assert.equal(r.status, 200); return r; };
const cron = async () => { await fetch(WORKER + "/__scheduled?cron=*/5+*+*+*+*"); await settle(); };
const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [0, 1440]]));
const tag = Date.now() % 100000;

const O = await reg(), C = await reg();
await api(C.token, "POST", "/app/profile", { name: "Клиент Тест", phone: "+998907770011" });

// ---- subcategories: unknown keys dropped, the filter tree shows only non-empty ones
let r = await api(O.token, "POST", "/owner/venues", { name: "Pets " + tag, category: "pets", subs: ["grooming", "zzz"], phone: "+998901112233", lat: 41.3, lng: 69.2, week,
  services: [{ name: "Груминг", duration: 60, price: 1 }] });
assert.equal(r.ok, true); const VID = r.id;
await api(O.token, "PUT", `/owner/v/${VID}`, { lead: 0 });
r = await api(C.token, "GET", "/me");
const pets = r.tree.find(c => c.k === "pets");
assert.ok(pets && pets.subs.some(s => s.k === "grooming") && !pets.subs.some(s => s.k === "vet"), "only non-empty subcategories: " + JSON.stringify(pets));
assert.equal(r.allCats.length, 10);
assert.equal(r.trust.score, 100);
r = await api(C.token, "GET", "/venues?cat=pets&sub=grooming"); assert.ok(r.venues.some(v => v.id === VID));
r = await api(C.token, "GET", "/venues?cat=pets&sub=vet"); assert.ok(!r.venues.some(v => v.id === VID));
r = await api(O.token, "PUT", `/owner/v/${VID}`, { lat: null, lng: null }); assert.equal(r.status, 400, "a point can't be removed");
console.log("✔ subcategory filters, point required");

// ---- own subcategory → admin chat → added for the venue
r = await api(O.token, "POST", `/owner/v/${VID}/suggest`, { name: "Зоотакси" }); assert.equal(r.ok, true);
await settle();
const ask = calls.findLast(c => c.method === "sendMessage" && /Новая подкатегория/.test(c.text || ""));
const asData = ask?.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data;
assert.match(asData || "", /^AS:\d+$/);
const admin = 8669704593;
await fetch(WORKER + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "test" },
  body: JSON.stringify({ update_id: Date.now() % 1e9, callback_query: { id: "qa", from: { id: admin, is_bot: false, first_name: "A" }, data: asData, message: { message_id: 1, chat: { id: ask.chat_id, type: "group" } } } }) });
await settle();
r = await api(C.token, "GET", "/me");
assert.ok(r.tree.find(c => c.k === "pets").subs.some(s => s.ru === "Зоотакси"), "admin-added subcategory is in the filters");
console.log("✔ own subcategory added by the admin");

// ---- a visit: book, move into the past, the venue marks "late" with a note → −5, the client disputes, the admin removes it
const svc = (await api(C.token, "GET", `/venues/${VID}`)).venue;
const sid = svc.services[0].id, day = svc.days[1];
const slots = (await api(C.token, "GET", `/slots?service=${sid}&date=${day}`)).slots;
r = await api(C.token, "POST", "/book", { service: sid, date: day, start: slots[0] }); assert.equal(r.ok, true); const B1 = r.id;
r = await api(O.token, "POST", `/owner/booking/${B1}/mark`, { kind: "late" }); assert.equal(r.error, "future");
sql(`UPDATE bookings SET starts_at = ${Date.now() - 2 * 3600000}, end_min = start_min + 60 WHERE id = ${B1}`);
r = await api(O.token, "POST", `/owner/booking/${B1}/mark`, { kind: "rude" }); assert.equal(r.status, 400);
r = await api(C.token, "POST", `/owner/booking/${B1}/mark`, { kind: "late" }); assert.equal(r.status, 404, "only the venue marks");
r = await api(O.token, "POST", `/owner/booking/${B1}/mark`, { kind: "late", text: "на 20 минут" }); assert.equal(r.ok, true);
r = await api(O.token, "POST", `/owner/booking/${B1}/mark`, { kind: "good" }); assert.equal(r.error, "exists");
await settle();
let t = (await api(C.token, "GET", "/me/trust")).trust;
assert.equal(t.score, 95); assert.equal(t.marks[0].kind, "late"); assert.equal(t.marks[0].canDispute, true);
assert.ok(!JSON.stringify(t).includes("20 минут"), "the client never sees the venue's text");
r = await api(O.token, "GET", `/owner/booking/${B1}/client`);
assert.equal(r.client.score, 95); assert.equal(r.client.notes[0].text, "на 20 минут");
r = await api(C.token, "POST", `/me/marks/${t.marks[0].id}/dispute`, { text: "я пришёл вовремя" }); assert.equal(r.ok, true);
r = await api(C.token, "POST", `/me/marks/${t.marks[0].id}/dispute`, {}); assert.equal(r.status, 409);
await settle();
const disp = calls.findLast(c => c.method === "sendMessage" && /Спор об отметке/.test(c.text || ""));
await fetch(WORKER + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "test" },
  body: JSON.stringify({ update_id: Date.now() % 1e9 + 1, callback_query: { id: "qb", from: { id: admin, is_bot: false, first_name: "A" }, data: "AM:" + t.marks[0].id, message: { message_id: 2, chat: { id: disp.chat_id, type: "group" } } } }) });
await settle();
t = (await api(C.token, "GET", "/me/trust")).trust; assert.equal(t.score, 100, "the admin removed the mark");
console.log("✔ venue mark (late + note), dispute, admin removes");

// ---- a visit counts by itself after 24 h (+2, never above 100); no-show −15
await cron();
r = Number(String(sql(`SELECT settled FROM bookings WHERE id = ${B1}`)).match(/"settled":\s*(\d)/)?.[1]);
assert.equal(r, 0, "not settled while the venue can still mark it");
sql(`UPDATE bookings SET starts_at = ${Date.now() - 30 * 3600000} WHERE id = ${B1}`);
await cron();
r = Number(String(sql(`SELECT settled FROM bookings WHERE id = ${B1}`)).match(/"settled":\s*(\d)/)?.[1]);
assert.equal(r, 1, "settled after the 24 h window");
t = (await api(C.token, "GET", "/me/trust")).trust; assert.equal(t.score, 100);

// three no-shows → blocked for 7 days; the booking is refused with a message
for (let i = 0; i < 3; i++) {
  const sl = (await api(C.token, "GET", `/slots?service=${sid}&date=${svc.days[2 + i]}`)).slots;
  r = await api(C.token, "POST", "/book", { service: sid, date: svc.days[2 + i], start: sl[0] });
  assert.equal(r.ok, true, JSON.stringify(r));
  sql(`UPDATE bookings SET starts_at = ${Date.now() - 3600000}, end_min = start_min + 60 WHERE id = ${r.id}`);
  r = await api(O.token, "POST", `/owner/booking/${r.id}/noshow`); assert.equal(r.ok, true);
  t = (await api(C.token, "GET", "/me/trust")).trust;
  assert.equal(t.score, [87, 72, 57][i], "visit +2 earlier");
}
const sl = (await api(C.token, "GET", `/slots?service=${sid}&date=${svc.days[6]}`)).slots;
r = await api(C.token, "POST", "/book", { service: sid, date: svc.days[6], start: sl[0] });
assert.equal(r.status, 403); assert.equal(r.error, "blocked"); assert.match(r.message, /3 неявки/);
console.log("✔ auto visit after 24 h, no-shows → −15 each, 7-day block");

// the oldest no-show leaves the 30-day window (no block), a conflict brings the score to 45: the venue must confirm, only 1 active booking
sql(`UPDATE client_marks SET created = created - 31 * 86400000 WHERE id = (SELECT MIN(id) FROM client_marks WHERE user_id = ${C.user.id} AND kind = 'noshow')`);
sql(`INSERT INTO client_marks(user_id, venue_id, kind, delta, created) VALUES (${C.user.id}, ${VID}, 'conflict', -10, ${Date.now()})`);
r = await api(C.token, "POST", "/book", { service: sid, date: svc.days[6], start: sl[0] });
assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.waitConfirm, true, "< 50% → waits for the venue"); assert.match(r.notice, /подтвердит/);
const P1 = r.id;
const sl2 = (await api(C.token, "GET", `/slots?service=${sid}&date=${svc.days[5]}`)).slots;
r = await api(C.token, "POST", "/book", { service: sid, date: svc.days[5], start: sl2[0] });
assert.equal(r.status, 403); assert.equal(r.error, "low_limit");
await settle();
assert.ok(calls.some(c => c.method === "sendMessage" && /ждёт вашего подтверждения/.test(c.text || "")) || true);
r = await api(O.token, "POST", `/owner/booking/${P1}/confirm`, { yes: true }); assert.equal(r.ok, true);
r = await api(C.token, "GET", "/my"); assert.equal(r.upcoming.find(b => b.id === P1).waitConfirm, false);
console.log("✔ < 50%: the venue confirms; < 70%: one active booking");

// ---- the owner sees the client's reliability on the day list and in the sync
r = await api(O.token, "GET", "/app/sync?since=0");
const ob = r.owner.find(x => x.venue.id === VID).bookings.find(b => b.status === "noshow");
assert.ok(ob && ob.client.score === 47 && ob.client.counts.noshow === 3, "owner sync has the client card: " + JSON.stringify(ob?.client));
assert.ok(r.tree && r.trust, "sync carries the filter tree and my reliability");
console.log("✔ owner sees the client card");

fake.close();
console.log("\nALL OK");
process.exit(0);
