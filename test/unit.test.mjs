// node --test test/   — pure logic: time, slots, text parsing
import { test } from "node:test";
import assert from "node:assert/strict";
import { localNow, addDays, weekday, isDate, startsAt, parseHours, parseTime, openDays, freeSlots, fmtMin, daysLabel,
  scheduleText, customSlots, parseTimes, parseDates, tablesOf, fitTables, freeTable } from "../src/time.js";
import { parseServiceRules, parseIntentRules, parseStep, normPhone } from "../src/ai.js";

const TZ = 300;
const at = (date, hhmm) => startsAt(date, parseTime(hhmm), TZ);   // a moment in Tashkent time

test("local time in Tashkent", () => {
  const n = localNow(TZ, Date.UTC(2026, 11, 1, 20, 30));   // 20:30 UTC = 01:30 next day in Tashkent
  assert.deepEqual(n, { date: "2026-12-02", min: 90, dow: 3 });
});

test("dates", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2024-03-01", -1), "2024-02-29");
  assert.equal(weekday("2026-12-06"), 0);   // Sunday
  assert.ok(isDate("2026-02-28")); assert.ok(!isDate("2026-02-30")); assert.ok(!isDate("x"));
  assert.equal(startsAt("2026-12-02", 600, TZ), Date.UTC(2026, 11, 2, 5, 0));   // 10:00 Tashkent = 05:00 UTC
});

test("hours and time parsing", () => {
  assert.deepEqual(parseHours("9:00-18:00"), [540, 1080]);
  assert.deepEqual(parseHours("09.30 – 21.00"), [570, 1260]);
  assert.deepEqual(parseHours("9-18"), [540, 1080]);
  assert.deepEqual(parseHours("0-24"), [0, 1440]);
  assert.equal(parseHours("18-9"), null);
  assert.equal(parseHours("25-26"), null);
  assert.equal(parseHours("привет"), null);
  assert.equal(parseTime("10:30"), 630);
  assert.equal(parseTime("24:00"), null);
});

const venue = { open_min: 540, close_min: 1080, step: 30, capacity: 1, tz: TZ, days_off: "0" };

test("open days skip days off", () => {
  const days = openDays(venue, 7, at("2026-12-01", "08:00"));   // Tuesday
  assert.equal(days.length, 6);
  assert.ok(!days.includes("2026-12-06"));   // Sunday
  assert.equal(days[0], "2026-12-01");
});

test("free slots: grid, end of day, busy, past", () => {
  const morning = at("2026-12-01", "07:00");
  let s = freeSlots(venue, 60, "2026-12-02", [], morning);
  assert.equal(fmtMin(s[0]), "09:00");
  assert.equal(fmtMin(s.at(-1)), "17:00");   // a 60-min service must end by 18:00
  s = freeSlots(venue, 60, "2026-12-02", [{ start_min: 600, end_min: 660 }], morning);   // 10:00-11:00 busy
  assert.ok(!s.includes(570) && !s.includes(600) && !s.includes(630));   // 09:30, 10:00, 10:30 overlap
  assert.ok(s.includes(540) && s.includes(660));
  // today at 12:50: first slot is 13:30 (15 min lead)
  s = freeSlots(venue, 30, "2026-12-01", [], at("2026-12-01", "12:50"));
  assert.equal(fmtMin(s[0]), "13:30");
  // a past day and a day off: nothing
  assert.deepEqual(freeSlots(venue, 30, "2026-11-30", [], morning), []);
  assert.deepEqual(freeSlots(venue, 30, "2026-12-06", [], morning), []);
});

test("capacity: two chairs", () => {
  const v2 = { ...venue, capacity: 2 };
  const busy = [{ start_min: 600, end_min: 660 }];
  assert.ok(freeSlots(v2, 60, "2026-12-02", busy, at("2026-12-01", "07:00")).includes(600));
  assert.ok(!freeSlots(v2, 60, "2026-12-02", [...busy, ...busy], at("2026-12-01", "07:00")).includes(600));
});

test("weekly schedule, closed dates, own times, break, lead", () => {
  const morning = at("2026-12-01", "07:00");   // Tuesday
  const v = { ...venue, schedule: JSON.stringify({ 0: null, 1: [540, 1080], 2: [540, 1080], 3: [600, 840], 4: [540, 1080], 5: [540, 1080], 6: null }) };
  assert.equal(fmtMin(freeSlots(v, 60, "2026-12-02", [], morning).at(-1)), "13:00");   // Wednesday 10–14
  assert.deepEqual(freeSlots(v, 30, "2026-12-05", [], morning), []);                     // Saturday off by schedule
  assert.equal(scheduleText(v, ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"], "выходной"),
    "Пн–Вт 09:00–18:00, Ср 10:00–14:00, Чт–Пт 09:00–18:00, Сб–Вс выходной");
  assert.equal(scheduleText(venue, ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"], "выходной"), "Пн–Сб 09:00–18:00, Вс выходной");
  // closed dates
  const c = { ...venue, closed: "2026-12-02,2026-12-03" };
  assert.deepEqual(freeSlots(c, 30, "2026-12-02", [], morning), []);
  assert.ok(!openDays(c, 7, morning).includes("2026-12-03"));
  // own time list ignores the grid, still respects bookings
  const o = { ...venue, slots: "600,690,840" };
  assert.deepEqual(freeSlots(o, 60, "2026-12-02", [{ start_min: 690, end_min: 750 }], morning), [600, 840]);
  assert.deepEqual(customSlots({ slots: "" }), []);
  // break 13:00–14:00
  const b = { ...venue, break_start: 780, break_end: 840 };
  const s = freeSlots(b, 60, "2026-12-02", [], morning);
  assert.ok(!s.includes(750) && !s.includes(780) && !s.includes(810) && s.includes(720) && s.includes(840));
  // lead 1 day: nothing today, tomorrow from 07:00 on
  const l = { ...venue, lead: 1440 };
  assert.deepEqual(freeSlots(l, 30, "2026-12-01", [], morning), []);
  assert.equal(fmtMin(freeSlots(l, 30, "2026-12-02", [], morning)[0]), "09:00");
  assert.equal(openDays({ ...venue, horizon: 30, days_off: "" }, undefined, morning).length, 30);
});

test("times and dates text", () => {
  assert.deepEqual(parseTimes("10:00, 11:30 14"), [600, 690, 840]);
  assert.equal(parseTimes("10:00, обед"), null);
  assert.deepEqual(parseDates("25.12", "2026-12-01"), ["2026-12-25"]);
  assert.deepEqual(parseDates("05.01", "2026-12-01"), ["2027-01-05"]);
  assert.equal(parseDates("30.12-03.01", "2026-12-01").length, 5);
  assert.equal(parseDates("01.01-01.12", "2026-12-01"), null);   // too long
  assert.equal(parseDates("31.02", "2026-12-01"), null);
});

test("days label", () => {
  assert.equal(daysLabel("06", ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"]), "Сб, Вс");
  assert.equal(daysLabel("", ["Вс"]), "");
});

test("service text", () => {
  assert.deepEqual(parseServiceRules("Стрижка, 30, 50000"), { name: "Стрижка", duration: 30, price: 50000 });
  assert.deepEqual(parseServiceRules("Стрижка + борода, 60, 80 000"), { name: "Стрижка + борода", duration: 60, price: 80000 });
  assert.deepEqual(parseServiceRules("Маникюр 1 час 50к"), { name: "Маникюр", duration: 60, price: 50000 });
  assert.deepEqual(parseServiceRules("Soch olish, 30 daq, 40 ming so'm"), { name: "Soch olish", duration: 30, price: 40000 });
  assert.deepEqual(parseServiceRules("Консультация, 20"), { name: "Консультация", duration: 20, price: 0 });
  assert.deepEqual(parseServiceRules("Стрижка, 30,"), { name: "Стрижка", duration: 30, price: 0 });
  assert.equal(parseServiceRules("Стрижка"), null);
  assert.equal(parseServiceRules("Стрижка, 2, 100"), null);    // 2 minutes is not a service
  assert.equal(parseServiceRules("Стрижка, 9999, 100"), null);
});

test("registration answers without AI", async () => {
  const env = { AI_OFF: 1 };
  assert.equal(normPhone("90 123 45 67"), "+998901234567");
  assert.equal(normPhone("+998 (93) 555-66-77"), "+998935556677");
  assert.equal(normPhone("позвоните"), null);
  assert.deepEqual(await parseStep(env, "hours", "с 9 до 21"), [540, 1260]);
  assert.deepEqual(await parseStep(env, "hours", "10:00 - 20:00"), [600, 1200]);
  assert.deepEqual(await parseStep(env, "hours", "с 9 до 8"), [540, 1200]);      // "до 8" in the evening
  assert.equal(await parseStep(env, "hours", "до вечера"), null);
  assert.equal(await parseStep(env, "daysoff", "воскресенье"), "0");
  assert.equal(await parseStep(env, "daysoff", "суббота и воскресенье"), "06");
  assert.equal(await parseStep(env, "daysoff", "без выходных"), "");
  assert.equal(await parseStep(env, "daysoff", "yakshanba"), "0");
  assert.equal(await parseStep(env, "capacity", "у нас 3 мастера"), 3);
  assert.equal(await parseStep(env, "capacity", "один мастер"), 1);
  assert.equal(await parseStep(env, "capacity", "bizda ikki kreslo"), 2);
  assert.equal(await parseStep(env, "category", "делаю маникюр"), "beauty");
  assert.equal(await parseStep(env, "category", "что-то"), null);
});

test("intent rules", () => {
  let r = parseIntentRules("барбер завтра в 18:00", "2026-12-01");
  assert.equal(r.category, "beauty"); assert.equal(r.sub, "barber"); assert.equal(r.date, "2026-12-02"); assert.equal(r.time, "18:00");
  r = parseIntentRules("ertaga soat 10 da manikyur", "2026-12-01");
  assert.equal(r.category, "beauty"); assert.equal(r.sub, "nails"); assert.equal(r.date, "2026-12-02"); assert.equal(r.time, "10:00");
  r = parseIntentRules("хочу на маникюр сегодня вечером в 7", "2026-12-01");
  assert.equal(r.date, "2026-12-01"); assert.equal(r.time, "19:00");
  r = parseIntentRules("Barber Ali", "2026-12-01");
  assert.equal(r.category, "beauty"); assert.deepEqual(r.words, ["ali"]);
  r = parseIntentRules("привет", "2026-12-01");
  assert.equal(r.category, null); assert.equal(r.date, null);
});

// ---------- Mini App: Telegram initData signature
import { checkInitData, signInitData } from "../src/auth.js";
test("Mini App initData is checked with the bot token", async () => {
  const token = "123:ABC", user = { id: 42, first_name: "Ali", language_code: "uz" };
  const good = await signInitData(user, token);
  assert.equal((await checkInitData(good, token))?.id, 42);
  assert.equal(await checkInitData(good, "123:OTHER"), null);
  assert.equal(await checkInitData(good.replace("Ali", "Bob"), token), null);
  assert.equal(await checkInitData(await signInitData(user, token, Math.floor(Date.now() / 1000) - 30 * 86400), token), null);
  assert.equal(await checkInitData("", token), null);
});

// ---------- app helpers (2026-12-09)
import { km, validPoint, randomCode, fmtKm, visitEnded } from "../src/core.js";
import { plain, titleBody, who as whoFmt } from "../src/notify.js";
import { esc } from "../src/tg.js";
test("map distance and points", () => {
  const chorsu = { lat: 41.3264, lng: 69.2347 }, amir = { lat: 41.3111, lng: 69.2797 };
  const d = km(chorsu, amir);
  assert.ok(d > 3.5 && d < 4.5, String(d));
  assert.equal(validPoint(41.3, 69.2), true);
  assert.equal(validPoint(0, 0), false);
  assert.equal(validPoint(91, 0), false);
  assert.equal(validPoint("x", 1), false);
  assert.equal(fmtKm(0.234), "230 м");
  assert.equal(fmtKm(3.94), "3.9 км");
});
test("codes", () => {
  const c = randomCode(12);
  assert.match(c, /^[A-HJ-NP-Z2-9]{12}$/);
  assert.match(randomCode(6, true), /^\d{6}$/);
  assert.notEqual(randomCode(16), randomCode(16));
});
test("push text from Telegram HTML", () => {
  assert.equal(plain("🔔 <b>Новая запись</b> — A &amp; B"), "🔔 Новая запись — A & B");
  assert.deepEqual(titleBody("<b>Title</b>\n\nline 1\nline 2"), { title: "Title", body: "line 1\nline 2" });
});
test("client shown to the owner: Telegram link or app name + phone", () => {
  assert.match(whoFmt(esc, "Ali", "ali", null, 5), /tg:\/\/user\?id=5/);
  assert.equal(whoFmt(esc, "Ali <x>", null, "+998901234567", -3), "Ali &lt;x&gt; · +998901234567 · 📱");
});
test("review only after the visit", () => {
  const now = Date.now();
  assert.equal(visitEnded({ starts_at: now - 3600000, start_min: 600, end_min: 630 }), true);
  assert.equal(visitEnded({ starts_at: now - 600000, start_min: 600, end_min: 630 }), false);
});

test("table booking: smallest fitting table, busy tables, too many guests", () => {
  const cafe = { ...venue, tables: "[2,2,4,6]", capacity: 1 };
  const morning = at("2026-12-01", "07:00");
  assert.deepEqual(tablesOf(cafe), [2, 2, 4, 6]);
  assert.deepEqual(fitTables(cafe, 2), [1, 2, 3, 4]);   // two-seaters first
  assert.deepEqual(fitTables(cafe, 5), [4]);
  // capacity 1 does not limit a cafe: two couples at 12:00 still leave tables
  const two = [{ start_min: 720, end_min: 840, table_no: 1 }, { start_min: 720, end_min: 840, table_no: 2 }];
  let s = freeSlots(cafe, 120, "2026-12-02", two, morning, 15, 2);
  assert.ok(s.includes(720));                                 // tables 3 and 4 are free
  assert.equal(freeTable(cafe, 2, 720, 120, two), 3);
  // the only 6-seater is taken 12:00–14:00: a party of 5 can't start 11:00–13:30
  const big = [{ start_min: 720, end_min: 840, table_no: 4 }];
  s = freeSlots(cafe, 120, "2026-12-02", big, morning, 15, 5);
  assert.ok(!s.includes(660) && !s.includes(720) && !s.includes(810));
  assert.ok(s.includes(600) && s.includes(840));
  assert.deepEqual(freeSlots(cafe, 120, "2026-12-02", [], morning, 15, 7), []);   // no table for 7
  // no tables: the old capacity rule
  assert.equal(tablesOf(venue).length, 0);
});
