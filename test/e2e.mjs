// End-to-end run against `wrangler dev` with a fake Telegram.
// 1) .dev.vars: BOT_TOKEN=test, WEBHOOK_SECRET=test, TG_API=http://127.0.0.1:8799, AI_OFF=1, BOT_USERNAME=navbat_test_bot
// 2) npx wrangler d1 execute navbat-bot --local --persist-to <dir> --file=schema.sql
// 3) npx wrangler dev --local --persist-to <dir> --test-scheduled --port 8787
// 4) node test/e2e.mjs
import http from "node:http";
import assert from "node:assert/strict";

const WORKER = process.env.WORKER || "http://127.0.0.1:8787";
const calls = [];
let mid = 1000;
http.createServer((req, res) => {
  let body = "";
  req.on("data", c => body += c);
  req.on("end", () => {
    const method = req.url.split("/").pop();
    let p = {};
    try { p = body ? JSON.parse(body) : {}; }
    catch { const m = body.match(/name="chat_id"\r\n\r\n(-?\d+)/); p = { chat_id: m ? +m[1] : null, multipart: true, file: /filename="([^"]+)"/.exec(body)?.[1], size: body.length }; }
    calls.push({ method, ...p });
    res.setHeader("Content-Type", "application/json");
    if (method === "getMe") return res.end(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: "navbat_test_bot" } }));
    res.end(JSON.stringify({ ok: true, result: { message_id: ++mid, chat: { id: p.chat_id } } }));
  });
}).listen(8799);

let uid = Date.now() % 1e9;   // update ids must be new on every run: the bot drops repeats
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function post(update) {
  const before = calls.length;
  const r = await fetch(WORKER + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "test" }, body: JSON.stringify({ update_id: uid++, ...update }) });
  assert.equal(r.status, 200);
  // wait until the worker stops calling Telegram
  let n = -1;
  for (let i = 0; i < 40 && n !== calls.length; i++) { n = calls.length; await sleep(250); }
  return calls.slice(before);
}
const user = (id, name) => ({ id, is_bot: false, first_name: name, username: name.toLowerCase() });
const msg = (id, name, text, extra = {}) => post({ message: { message_id: uid, from: user(id, name), chat: { id, type: "private" }, date: 0, text, ...extra } });
const press = (id, name, data, message_id = 1) => post({ callback_query: { id: "q" + uid, from: user(id, name), data, message: { message_id, chat: { id } } } });

const shown = out => out.filter(c => ["sendMessage", "editMessageText", "sendPhoto"].includes(c.method)).map(c => c.method === "sendPhoto" ? { ...c, text: c.caption || "" } : c);
const last = (out, chat) => shown(out).filter(c => c.chat_id === chat).at(-1);
const buttons = c => (c?.reply_markup?.inline_keyboard || []).flat();
const find = (c, re) => { const b = buttons(c).find(b => re.test(b.text) || re.test(b.callback_data || "")); assert.ok(b, `no button ${re} in: ${JSON.stringify(buttons(c).map(b => b.text))}\n${c?.text}`); return b.callback_data; };
const has = (c, re) => assert.ok(c && re.test(c.text), `expected ${re}, got: ${c?.text}`);
const noErrors = out => assert.ok(!shown(out).some(c => /пошло не так|xato ketdi/.test(c.text)), "bot showed an error");

const OWNER = 100, A = 200, B = 300, ADMIN = 8669704593, GROUP = -777;
let out, c;
const groupMsg = (fromId, name, extra) => post({ message: { message_id: uid, from: user(fromId, name), chat: { id: GROUP, type: "group", title: "Navbat admin" }, date: 0, ...extra } });

// ---- admin chat: a stranger can't bind it, the owner can (by adding the bot)
out = await groupMsg(B, "Bobur", { text: "/bind" }); assert.equal(shown(out).length, 0);
out = await groupMsg(ADMIN, "Azizbek", { new_chat_members: [{ id: 1, is_bot: true, first_name: "Navbat", username: "navbat_test_bot" }] });
has(last(out, GROUP), /чат подключён/);
console.log("✔ admin chat bound");

// ---- owner registers a venue
out = await msg(OWNER, "Ali", "/start"); c = last(out, OWNER); has(c, /Выберите язык/);
out = await press(OWNER, "Ali", "L:ru"); c = shown(out).filter(x => x.chat_id === OWNER); has(c.at(-2), /Привет, Ali/); has(c.at(-1), /приложении/);
assert.ok(buttons(c.at(-1)).some(b => b.web_app?.url?.endsWith("/app")), "no Mini App button");
out = await msg(OWNER, "Ali", "🏪 Моё заведение"); c = last(out, OWNER); has(c, /нет заведения/);
out = await press(OWNER, "Ali", find(c, /Добавить/)); has(last(out, OWNER), /Шаг 1/);
out = await msg(OWNER, "Ali", "B"); has(last(out, OWNER), /от 2 до 60/);                 // too short
out = await msg(OWNER, "Ali", "Barber Ali"); c = last(out, OWNER); has(c, /Шаг 2/);
assert.ok(!buttons(c).some(b => /Другое/.test(b.text)), "no 'other' category");
out = await press(OWNER, "Ali", find(c, /Красота/)); c = last(out, OWNER); has(c, /Шаг 2 из 8.*что вы делаете/s);
out = await press(OWNER, "Ali", "RBD"); has(last(out, OWNER), /хотя бы один/);             // at least one subcategory
out = await press(OWNER, "Ali", find(c, /Барбершоп/)); c = last(out, OWNER); find(c, /✅ Барбершоп/);
out = await press(OWNER, "Ali", "RBD"); has(last(out, OWNER), /Шаг 3/);
out = await msg(OWNER, "Ali", "Ташкент, Чиланзар 9"); has(last(out, OWNER), /Шаг 4 из 8.*карте/s);
out = await msg(OWNER, "Ali", "потом"); has(last(out, OWNER), /Без точки/);                // the point is required
out = await msg(OWNER, "Ali", "", { text: undefined, location: { latitude: 41.2856, longitude: 69.2034 } }); has(last(out, OWNER), /Шаг 5/);
out = await msg(OWNER, "Ali", "позвоните мне"); has(last(out, OWNER), /Не похоже на номер/);
out = await msg(OWNER, "Ali", "+998 90 123 45 67"); c = last(out, OWNER); has(c, /Шаг 6/);
out = await press(OWNER, "Ali", find(c, /own/)); has(last(out, OWNER), /Напишите часы/);
out = await msg(OWNER, "Ali", "до вечера"); has(last(out, OWNER), /Не понял/);
out = await msg(OWNER, "Ali", "9:00-18:00"); c = last(out, OWNER); has(c, /Шаг 7/);
out = await press(OWNER, "Ali", "RO:0"); c = last(out, OWNER); assert.ok(buttons(c).some(b => b.text === "🚫 Вс"));
out = await press(OWNER, "Ali", "RO:ok"); c = last(out, OWNER); has(c, /Шаг 8 из 8/); find(c, /^3$/);
out = await msg(OWNER, "Ali", "сколько надо"); has(last(out, OWNER), /Напишите число/);
out = await msg(OWNER, "Ali", "один мастер"); has(last(out, OWNER), /добавьте услугу/);
out = await msg(OWNER, "Ali", "просто текст"); has(last(out, OWNER), /Не понял/);
out = await msg(OWNER, "Ali", "Стрижка, 30, 50000"); c = last(out, OWNER); has(c, /Добавлено: Стрижка · 30 мин · 50 000/);
out = await msg(OWNER, "Ali", "Борода 1 час 40к"); c = last(out, OWNER); has(c, /Борода · 60 мин · 40 000/);
out = await press(OWNER, "Ali", "RD"); has(last(out, OWNER), /Пара слов о заведении/);
out = await msg(OWNER, "Ali", "Мужские стрижки и уход за бородой. Есть парковка."); has(last(out, OWNER), /логотип или фото/);
out = await msg(OWNER, "Ali", "вот"); has(last(out, OWNER), /Отправьте картинку/);
out = await press(OWNER, "Ali", "RSK"); c = last(out, OWNER); has(c, /добавлено!/); has(c, /t\.me\/navbat_test_bot\?start=v1/); find(c, /QR/);
has(last(out, GROUP), /Новое заведение/);
noErrors(out);
console.log("✔ owner registration");

// ---- client A (Uzbek) comes by the link and books
out = await msg(A, "Aziz", "/start v1"); has(last(out, A), /Tilni tanlang/);
out = await press(A, "Aziz", "L:uz"); c = last(out, A); has(c, /Barber Ali/); has(c, /Xizmatni tanlang/);
out = await press(A, "Aziz", find(c, /Стрижка/)); c = last(out, A); has(c, /Kunni tanlang/);
assert.ok(!buttons(c).some(b => /^Ya /.test(b.text)), "Sunday must not be offered");
const dayData = buttons(c).find(b => /^D:/.test(b.callback_data) && !/Bugun/.test(b.text)).callback_data;   // not today: always has slots
out = await press(A, "Aziz", dayData); c = last(out, A); has(c, /Vaqtni tanlang/);
const first = buttons(c).find(b => /^T:/.test(b.callback_data));
assert.equal(first.text, "09:00");
out = await press(A, "Aziz", first.callback_data); c = last(out, A); has(c, /Yozuvni tekshiring/);
const bookData = find(c, /Yozilish/);
out = await press(A, "Aziz", bookData); has(last(out, A), /telefon raqamingizni/);
out = await msg(A, "Aziz", "", { text: undefined, contact: { phone_number: "+998901112233", user_id: A } });
has(last(out, A), /Siz yozildingiz/);
c = last(out, OWNER); has(c, /Новая запись/); has(c, /Aziz/); has(c, /998901112233/);
has(last(out, GROUP), /Новая запись/);
const ownerCancelData = find(c, /Отменить/);
noErrors(out);
console.log("✔ client booking + owner notified");

// ---- client B tries the same time: it is no longer offered, and a stale button is refused
out = await msg(B, "Bobur", "/start"); out = await press(B, "Bobur", "L:ru");
out = await press(B, "Bobur", dayData); c = last(out, B);
assert.ok(!buttons(c).some(b => b.text === "09:00"), "taken slot must disappear");
await msg(B, "Bobur", "/start");
await db_phone_skip();
async function db_phone_skip() {
  out = await press(B, "Bobur", bookData); has(last(out, B), /номер телефона/);
  out = await msg(B, "Bobur", "Пропустить");
  assert.ok(shown(out).some(x => /только что заняли/.test(x.text)), "taken message");
  has(last(out, B), /Выберите время/);
}
// asking again after skip is not needed: phone "" is remembered
const second = buttons(last(out, B)).find(b => /^T:/.test(b.callback_data));
out = await press(B, "Bobur", second.callback_data.replace(/^T/, "B")); has(last(out, B), /Вы записаны/);
console.log("✔ double booking refused, next slot works");

// ---- free text search
out = await msg(B, "Bobur", "барбер завтра в 10"); c = last(out, B); has(c, /Вот что нашёл/);
find(c, /Barber Ali/);
out = await msg(B, "Bobur", "Barber Ali"); find(last(out, B), /Barber Ali/);
out = await msg(B, "Bobur", "asdfgh"); has(last(out, B), /Ничего не нашёл/);
console.log("✔ text search");

// ---- my bookings & client cancel
out = await msg(A, "Aziz", "📋 Yozuvlarim"); c = last(out, A); has(c, /Barber Ali/);
out = await press(A, "Aziz", find(c, /Bekor/)); c = last(out, A); has(c, /rostdan/);
out = await press(A, "Aziz", find(c, /^Ha/)); assert.ok(shown(out).some(x => /Mijoz yozuvni|Клиент отменил/.test(x.text) && x.chat_id === OWNER));
out = await press(A, "Aziz", find(c, /^Ha/)); assert.ok(!shown(out).some(x => x.chat_id === OWNER), "second cancel must not notify again");
out = await press(OWNER, "Ali", ownerCancelData); has(last(out, OWNER), /Запись отменена|записей нет|Записи на/);
console.log("✔ cancel by client (once)");

// ---- owner panel
out = await msg(OWNER, "Ali", "🏪 Моё заведение"); c = last(out, OWNER); has(c, /Barber Ali/);
const panelMsg = c;
out = await press(OWNER, "Ali", find(c, /Завтра/)); c = last(out, OWNER); has(c, /Записи на|записей нет/);
out = await press(OWNER, "Ali", find(panelMsg, /Услуги/)); c = last(out, OWNER); has(c, /Услуги/);
out = await press(OWNER, "Ali", find(c, /Добавить услугу/)); out = await msg(OWNER, "Ali", "Камуфляж бороды, 20, 30000"); has(last(out, OWNER), /Камуфляж бороды/);
out = await press(OWNER, "Ali", find(panelMsg, /Пауза/)); has(last(out, OWNER), /приостановлено/);
out = await press(B, "Bobur", "V:1"); has(last(out, B), /не принимает/);
out = await press(B, "Bobur", bookData); assert.ok(!shown(out).some(x => /записаны/.test(x.text)), "paused venue must not take bookings");
out = await press(OWNER, "Ali", "PP:1"); has(last(out, OWNER), /снова открыта|Barber Ali/);
noErrors(out);
console.log("✔ owner panel");

// ---- ⚙️ settings
const ddmm = n => { const d = new Date(Date.now() + 5 * 3600000 + n * 86400000); return String(d.getUTCDate()).padStart(2, "0") + "." + String(d.getUTCMonth() + 1).padStart(2, "0"); };
out = await press(OWNER, "Ali", find(panelMsg, /Настройки/)); c = last(out, OWNER); has(c, /Настройки — Barber Ali/); has(c, /Пн–Сб 09:00–18:00, Вс выходной/);
out = await press(OWNER, "Ali", find(c, /Мест/)); out = await press(OWNER, "Ali", "GCN:1:2"); has(last(out, OWNER), /одновременно: 2/);
out = await press(OWNER, "Ali", "GW:1"); out = await press(OWNER, "Ali", "WD:1:a"); has(last(out, OWNER), /всех рабочих дней/);
out = await press(OWNER, "Ali", "WH:1:a:600-1200"); c = last(out, OWNER); find(c, /Пн: 10:00–20:00/); find(c, /Вс: 🚫/);
out = await press(OWNER, "Ali", "WH:1:6:off"); find(last(out, OWNER), /Сб: 🚫/);
out = await press(OWNER, "Ali", "WH:1:3:own"); has(last(out, OWNER), /Напишите часы/);
out = await msg(OWNER, "Ali", "11-15"); find(last(out, OWNER), /Ср: 11:00–15:00/);
out = await press(OWNER, "Ali", "WH:1:1:off"); out = await press(OWNER, "Ali", "WH:1:2:off"); out = await press(OWNER, "Ali", "WH:1:3:off");
out = await press(OWNER, "Ali", "WH:1:4:off"); out = await press(OWNER, "Ali", "WH:1:5:off");
assert.ok(shown(out).some(x => /все 7 дней/.test(x.text)), "can't close all 7 days");
out = await press(OWNER, "Ali", "WH:1:5:600-1200"); out = await press(OWNER, "Ali", "WH:1:1:600-1200"); out = await press(OWNER, "Ali", "WH:1:2:600-1200");
out = await press(OWNER, "Ali", "WH:1:4:600-1200"); out = await press(OWNER, "Ali", "WH:1:3:660-900");
out = await press(B, "Bobur", "V:1"); c = last(out, B); has(c, /Пн–Вт 10:00–20:00, Ср 11:00–15:00, Чт–Пт 10:00–20:00, Сб–Вс выходной/);
console.log("✔ weekly schedule");

out = await press(OWNER, "Ali", "GT:1"); out = await press(OWNER, "Ali", "TS:1");
out = await msg(OWNER, "Ali", "после обеда"); has(last(out, OWNER), /Не понял/);
out = await msg(OWNER, "Ali", "10:00, 12:00, 16:00"); has(last(out, OWNER), /Своё время: 10:00, 12:00, 16:00/);
out = await press(B, "Bobur", "S:1"); c = last(out, B);
const day2 = buttons(c).find(b => /^D:/.test(b.callback_data) && !/Сегодня/.test(b.text)).callback_data;
out = await press(B, "Bobur", day2); c = last(out, B);
assert.ok(buttons(c).filter(b => /^T:/.test(b.callback_data)).every(b => ["10:00", "12:00", "16:00"].includes(b.text)), "only own times: " + buttons(c).map(b => b.text));
out = await press(OWNER, "Ali", "TC:1"); has(last(out, OWNER), /Шаг записи: 30/);
out = await press(OWNER, "Ali", "GS:1"); out = await press(OWNER, "Ali", "ST:1:60"); has(last(out, OWNER), /Шаг записи: 60/);
out = await press(OWNER, "Ali", "ST:1:30");
console.log("✔ own times + step");

out = await press(OWNER, "Ali", "GB:1"); out = await press(OWNER, "Ali", "BR:1:780-840"); has(last(out, OWNER), /Перерыв: 13:00–14:00/);
out = await press(B, "Bobur", day2); c = last(out, B);
assert.ok(!buttons(c).some(b => ["13:00", "13:30"].includes(b.text)), "break not offered");
out = await press(OWNER, "Ali", "BR:1:own"); out = await msg(OWNER, "Ali", "12:30-13:00"); has(last(out, OWNER), /Перерыв: 12:30–13:00/);
out = await press(OWNER, "Ali", "BR:1:off"); has(last(out, OWNER), /Перерыв: нет/);
console.log("✔ break");

out = await press(OWNER, "Ali", "GL:1"); out = await press(OWNER, "Ali", "LD:1:1440"); find(last(out, OWNER), /✅ 1 дн/);
out = await press(OWNER, "Ali", "HZ:1:30"); find(last(out, OWNER), /✅ 30 дн/);
out = await press(OWNER, "Ali", "G:1"); has(last(out, OWNER), /минимум за 1 дн\., вперёд на 30/);
out = await press(B, "Bobur", "S:1"); c = last(out, B); assert.ok(buttons(c).filter(b => /^D:/.test(b.callback_data)).length > 14, "30 days ahead");
out = await press(OWNER, "Ali", "LD:1:15");
console.log("✔ booking rules");

out = await press(OWNER, "Ali", "GX:1"); out = await press(OWNER, "Ali", "XA:1");
out = await msg(OWNER, "Ali", "завтра"); has(last(out, OWNER), /Не понял/);
out = await msg(OWNER, "Ali", ddmm(1)); c = last(out, OWNER); has(c, new RegExp("Закрытые дни: " + ddmm(1).replace(".", "\\.")));
assert.ok(shown(out).some(x => /уже есть записи: 1/.test(x.text)), "warns about bookings on a closed day");
out = await press(B, "Bobur", "S:1"); assert.ok(!buttons(last(out, B)).some(b => b.text.includes(ddmm(1))), "closed day hidden");
out = await press(OWNER, "Ali", "GX:1"); c = last(out, OWNER); out = await press(OWNER, "Ali", find(c, /✖️/)); has(last(out, OWNER), /Сейчас: нет/);
console.log("✔ closed days");

out = await press(OWNER, "Ali", "GE:1"); out = await press(OWNER, "Ali", "EF:1:name"); out = await msg(OWNER, "Ali", "Barber Ali Pro"); has(last(out, OWNER), /Barber Ali Pro/);
out = await press(OWNER, "Ali", "EF:1:addr"); out = await msg(OWNER, "Ali", "Ташкент, Юнусабад 4");
out = await press(OWNER, "Ali", "EF:1:phone"); out = await msg(OWNER, "Ali", "нет"); has(last(out, OWNER), /Не похоже/);
out = await msg(OWNER, "Ali", "+998 99 000 11 22");
out = await press(OWNER, "Ali", "EF:1:cat"); out = await press(OWNER, "Ali", "EC:1:spa"); has(last(out, OWNER), /Массаж/);
out = await press(OWNER, "Ali", "EC:1:beauty"); out = await press(OWNER, "Ali", "EB:1:barber"); find(last(out, OWNER), /✅ Барбершоп/);
out = await msg(B, "Bobur", "юнусабад"); find(last(out, B), /Barber Ali Pro/);   // search follows the new address
out = await press(B, "Bobur", "V:1"); has(last(out, B), /Юнусабад 4/); has(last(out, B), /000 11 22/);
noErrors(out);
console.log("✔ name, address, phone, category");

out = await press(B, "Bobur", "G:1"); has(last(out, B), /не ваше/);
out = await press(B, "Bobur", "GDY:1"); has(last(out, B), /не ваше/);
out = await press(B, "Bobur", "WH:1:1:off"); has(last(out, B), /не ваше/);
out = await press(B, "Bobur", "V:1"); has(last(out, B), /Barber Ali Pro/);
console.log("✔ settings permissions");

// ---- someone else can't touch the venue
out = await press(B, "Bobur", "PP:1"); has(last(out, B), /нет заведения|не ваше/);
out = await press(B, "Bobur", "SD:1"); assert.ok(!shown(out).some(x => /удалена/.test(x.text)));
out = await press(B, "Bobur", ownerCancelData.replace("OX", "OXY")); has(last(out, B), /не ваше/);
console.log("✔ permissions");

// ---- junk input never crashes
for (const d of ["V:abc", "S:999", "D:1:2099-99-99", "T:1:2026-01-01:9999", "B:1:x:y", "X:999", "C:zzz", "EO:5", "RO:ok", "PD:1:bad", "", "Z"]) {
  out = await press(B, "Bobur", d); noErrors(out);
}
out = await msg(B, "Bobur", "/unknown"); noErrors(out);
out = await post({ message: { message_id: 1, from: user(B, "Bobur"), chat: { id: B, type: "private" }, date: 0, sticker: { file_id: "x" } } }); noErrors(out);
out = await post({ message: { message_id: 1, from: user(B, "Bobur"), chat: { id: -5, type: "group" }, date: 0, text: "/start" } }); assert.equal(shown(out).length, 0);
const r = await fetch(WORKER + "/tg", { method: "POST", body: "{}" }); assert.equal(r.status, 403);
console.log("✔ junk input and wrong secret");

// ---- second venue (Uzbek owner) with an hours preset button and a typed service via contact phone
const O2 = 400;
await msg(O2, "Dilnoza", "/start"); await press(O2, "Dilnoza", "L:uz");
out = await msg(O2, "Dilnoza", "🏪 Muassasam"); c = last(out, O2);
out = await press(O2, "Dilnoza", find(c, /qo'shish/)); has(last(out, O2), /1-qadam/);
out = await msg(O2, "Dilnoza", "Nail Studio"); c = last(out, O2);
out = await press(O2, "Dilnoza", find(c, /Go'zallik/)); c = last(out, O2);
out = await press(O2, "Dilnoza", find(c, /Manikyur/)); out = await press(O2, "Dilnoza", "RBD");
out = await msg(O2, "Dilnoza", "Toshkent"); has(last(out, O2), /4-qadam/);
out = await msg(O2, "Dilnoza", "", { text: undefined, location: { latitude: 41.3, longitude: 69.25 } });
out = await msg(O2, "Dilnoza", "", { text: undefined, contact: { phone_number: "998935556677", user_id: O2 } }); c = last(out, O2); has(c, /6-qadam/);
out = await press(O2, "Dilnoza", find(c, /10:00–20:00/)); c = last(out, O2); has(c, /7-qadam/);
assert.ok(shown(out).some(x => /10:00–20:00 ✅/.test(x.text)), "preset hours saved");
out = await msg(O2, "Dilnoza", "yakshanba"); c = last(out, O2); has(c, /8-qadam/);        // days off typed in words
out = await msg(O2, "Dilnoza", "bizda 3 ta usta"); has(last(out, O2), /xizmat qo'shing/);   // capacity from words
out = await press(O2, "Dilnoza", "RD"); has(last(out, O2), /Kamida bitta/);   // can't finish without a service
out = await msg(O2, "Dilnoza", "Manikyur, 60, 80 ming"); out = await press(O2, "Dilnoza", "RD"); has(last(out, O2), /bir-ikki so'z/);
out = await press(O2, "Dilnoza", "RSK"); has(last(out, O2), /logotipi yoki rasmini/);
out = await msg(O2, "Dilnoza", "", { text: undefined, photo: [{ file_id: "SMALL", width: 90, height: 90 }, { file_id: "LOGO_BIG", width: 800, height: 800 }] });
c = last(out, O2); has(c, /qo'shildi!/); assert.ok(shown(out).some(x => /Logotip saqlandi/.test(x.text)));
out = await msg(B, "Bobur", "маникюр"); find(last(out, B), /Nail Studio/);
out = await press(B, "Bobur", "cats"); c = last(out, B); assert.ok(buttons(c).every(b => /Красота/.test(b.text)), "only non-empty categories: " + JSON.stringify(buttons(c).map(b => b.text)));
out = await press(B, "Bobur", "C:beauty"); c = last(out, B); find(c, /Маникюр/); find(c, /Барбершоп/); assert.ok(!buttons(c).some(b => /Брови/.test(b.text)), "empty subcategory hidden");
out = await press(B, "Bobur", "CS:beauty:nails"); c = last(out, B); find(c, /Nail Studio/); assert.ok(!buttons(c).some(b => /Barber/.test(b.text)));
out = await press(B, "Bobur", find(c, /Nail Studio/)); const card = out.find(x => x.method === "sendPhoto" && x.chat_id === B);
assert.ok(card && card.photo === "LOGO_BIG" && /Yakshanba|Вс выходной/.test(card.caption), "venue card is the logo with a caption");
noErrors(out);
console.log("✔ second venue: words for days off + capacity, logo shown to clients");

// ---- QR code and printable card
out = await press(OWNER, "Ali", "PQ:1");
const qr = out.find(x => x.method === "sendPhoto" && x.multipart);
assert.ok(qr && qr.chat_id === OWNER && /navbat-qr-1\.png/.test(qr.file), "QR png sent to the owner");
let rr = await fetch(WORKER + "/card/1?l=ru"); const html = await rr.text();
assert.equal(rr.status, 200); assert.ok(/Barber Ali/.test(html) && /<svg/.test(html) && /Запишитесь онлайн/.test(html));
rr = await fetch(WORKER + "/qr/1.png"); assert.equal(rr.headers.get("content-type"), "image/png");
assert.deepEqual([...new Uint8Array(await rr.arrayBuffer()).slice(0, 4)], [137, 80, 78, 71]);
rr = await fetch(WORKER + "/card/999"); assert.equal(rr.status, 404);
console.log("✔ QR + printable card");
noErrors(out);
console.log("✔ second venue, preset hours, category search");

// ---- delete a venue: its future clients are told, it disappears
out = await press(B, "Bobur", "S:" + (await (async () => { const r = await press(B, "Bobur", "CS:beauty:nails"); const v = buttons(last(r, B)).find(b => /Nail Studio/.test(b.text)).callback_data; const r2 = await press(B, "Bobur", v); return buttons(last(r2, B)).find(b => /^S:/.test(b.callback_data)).callback_data.slice(2); })()));
c = last(out, B); const nd = buttons(c).find(b => /^D:/.test(b.callback_data) && !/Сегодня/.test(b.text)).callback_data;
out = await press(B, "Bobur", nd); c = last(out, B); out = await press(B, "Bobur", buttons(c).find(b => /^T:/.test(b.callback_data)).callback_data.replace(/^T/, "B"));
has(last(out, B), /Вы записаны/);
const v2 = /v(\d+)/.exec(shown(await msg(O2, "Dilnoza", "🏪 Muassasam")).map(x => JSON.stringify(x.reply_markup)).join(""))?.[1] || "2";
out = await press(O2, "Dilnoza", "GD:" + v2); has(last(out, O2), /o'chirilsinmi/); has(last(out, O2), /\(1\)/);
out = await press(O2, "Dilnoza", "GDY:" + v2); has(last(out, O2), /o'chirildi/);
assert.ok(shown(out).some(x => x.chat_id === B && /отменили вашу запись/.test(x.text)), "client notified");
out = await press(B, "Bobur", "CS:beauty:nails"); has(last(out, B), /пока нет мест/);
out = await msg(O2, "Dilnoza", "🏪 Muassasam"); has(last(out, O2), /hali muassasa yo'q/);
noErrors(out);
console.log("✔ delete venue");

// ---- admin commands: stats and backup file
out = await groupMsg(ADMIN, "Azizbek", { text: "/stats@navbat_test_bot" }); c = last(out, GROUP); has(c, /Пользователей: <b>[4-9]/); has(c, /Заведений: <b>2/);
out = await groupMsg(ADMIN, "Azizbek", { text: "/backup" });
const doc = out.find(x => x.method === "sendDocument");
assert.ok(doc && doc.chat_id === GROUP && /navbat-backup-\d{4}-\d{2}-\d{2}\.json/.test(doc.file), "backup file sent");
out = await groupMsg(B, "Bobur", { text: "/backup" }); assert.ok(!out.some(x => x.method === "sendDocument"), "only the owner gets the base");
console.log("✔ admin stats + backup");

// ---- cron
const s = await fetch(WORKER + "/__scheduled?cron=*/5+*+*+*+*"); assert.equal(s.status, 200);
console.log("✔ cron runs");

console.log("\nALL OK");
process.exit(0);
