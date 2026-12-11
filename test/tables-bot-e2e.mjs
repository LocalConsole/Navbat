// Table booking in the Telegram bot, against `wrangler dev` with the fake Telegram of test/e2e.mjs (.dev.vars: TG_API=http://127.0.0.1:8799).
//   WORKER=http://127.0.0.1:8787 node test/tables-bot-e2e.mjs
import http from "node:http";
import assert from "node:assert/strict";

const WORKER = process.env.WORKER || "http://127.0.0.1:8787";
const calls = [];
let mid = 9000;
const srv = http.createServer((req, res) => {
  let body = "";
  req.on("data", c => body += c);
  req.on("end", () => {
    const method = req.url.split("/").pop();
    let p = {}; try { p = body ? JSON.parse(body) : {}; } catch {}
    calls.push({ method, ...p });
    res.setHeader("Content-Type", "application/json");
    if (method === "getMe") return res.end(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: "navbat_test_bot" } }));
    res.end(JSON.stringify({ ok: true, result: { message_id: ++mid, chat: { id: p.chat_id } } }));
  });
}).listen(8799);

let uid = Date.now() % 1e9 + 500000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function post(update) {
  const before = calls.length;
  const r = await fetch(WORKER + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "test" }, body: JSON.stringify({ update_id: uid++, ...update }) });
  assert.equal(r.status, 200);
  let n = -1;
  for (let i = 0; i < 40 && n !== calls.length; i++) { n = calls.length; await sleep(250); }
  return calls.slice(before);
}
const TG = 4000000 + (Date.now() % 100000);
const user = { id: TG, is_bot: false, first_name: "Dilnoza", username: "dil" + TG };
const press = data => post({ callback_query: { id: "q" + uid, from: user, data, message: { message_id: 1, chat: { id: TG } } } });
const msg = text => post({ message: { message_id: uid, from: user, chat: { id: TG, type: "private" }, date: 0, text } });
const shown = out => out.filter(c => ["sendMessage", "editMessageText", "sendPhoto"].includes(c.method) && c.chat_id === TG).map(c => ({ ...c, text: c.text || c.caption || "" }));
const last = out => shown(out).at(-1);
const btns = c => (c?.reply_markup?.inline_keyboard || []).flat();
const has = (c, re) => assert.ok(c && re.test(c.text), `expected ${re}, got: ${c?.text}`);

// a cafe from the app API
async function api(token, method, path, body) {
  const r = await fetch(WORKER + "/api" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
const O = (await api(null, "POST", "/app/register", { lang: "ru", age16: true, consent: "2026-12" })).token;
const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [600, 1380]]));
const V = (await api(O, "POST", "/owner/venues", { name: "Чайхана Тест", category: "food", phone: "+998901112233", lat: 41.31, lng: 69.27, week, tables: [2, 4, 6] })).id;

await msg("/start");   // language etc.
let out = await press("L:ru");
out = await press("V:" + V); let c = last(out);
has(c, /Чайхана Тест/);
const svcBtn = btns(c).find(b => /^S:\d+$/.test(b.callback_data || "")); assert.ok(svcBtn, "service button");
out = await press(svcBtn.callback_data); c = last(out);
has(c, /Сколько будет гостей/);
assert.equal(btns(c).filter(b => /^S:\d+g\d+$/.test(b.callback_data)).length, 6, "1..6 guests");
const sid = svcBtn.callback_data.slice(2);
out = await press(`S:${sid}g4`); c = last(out); has(c, /4 гостя/); has(c, /Выберите день/);
const dayBtn = btns(c).find(b => b.callback_data?.startsWith(`D:${sid}g4:`)); assert.ok(dayBtn, "day buttons carry guests");
out = await press(dayBtn.callback_data); c = last(out); has(c, /Выберите время/);
const tBtn = btns(c).find(b => b.callback_data?.startsWith(`T:${sid}g4:`)); assert.ok(tBtn);
out = await press(tBtn.callback_data); c = last(out); has(c, /Проверьте запись/); has(c, /4 гостя/);
const bBtn = btns(c).find(b => b.callback_data?.startsWith(`B:${sid}g4:`)); assert.ok(bBtn);
out = await press(bBtn.callback_data);                // asks the phone once
out = await msg("+998901234567"); c = last(out);
has(c, /Вы записаны/); has(c, /4 гостя/);
console.log("✔ bot: cafe → guests → day → time → booked (4 guests)");

const day = (await api(O, "GET", `/owner/v/${V}`)).venue;
const list = await api(O, "GET", `/owner/v/${V}/day?date=${dayBtn.callback_data.split(":")[2]}`);
assert.equal(list.bookings[0].guests, 4); assert.equal(list.bookings[0].table, 2, "4 guests → the 4-seat table");
console.log("✔ owner sees 4 guests at table 2");
srv.close();
console.log("ALL OK");
