// Android app logic that must agree with the server: offline slots, phone numbers, texts.
//   node --test test/app-lib.test.mjs
// The app's sources use extensionless ESM imports (Metro style); a small loader hook lets Node run them as-is.
import { register } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (ctx.parentURL && ctx.parentURL.includes("/app/src/") && spec.startsWith(".") && !/\\.[cm]?js$/.test(spec)) return next(spec + ".js", ctx);
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.includes("/app/src/")) return { format: "module", source: (await next(url, { ...ctx, format: "module" })).source, shortCircuit: true };
  return next(url, ctx);
}`));

const appTime = await import("../app/src/lib/time.js");
const fmt = await import("../app/src/lib/fmt.js");
const { TX, CATS, CAT_NAMES, CAT_ICON } = await import("../app/src/lib/i18n.js");
const srvTime = await import("../src/time.js");
const { publicVenue } = await import("../src/api.js");
const { normPhone: srvPhone } = await import("../src/ai.js");

const code = f => readFileSync(new URL(f, import.meta.url), "utf8").split("\n").filter(l => !l.startsWith("//")).join("\n").trim();

test("app time.js is the server's time.js", () => {
  assert.equal(code("../app/src/lib/time.js"), code("../src/time.js"), "copy src/time.js to app/src/lib/time.js");
});

// deterministic pseudo-random venues: schedules, breaks, custom slots, closed days, capacity, lead, time zones
function rng(seed) { return () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; }
function venue(r, now) {
  const pick = a => a[Math.floor(r() * a.length)];
  const sched = {};
  for (let d = 0; d < 7; d++) { const a = pick([480, 540, 600, 0]); sched[d] = r() < 0.2 ? null : [a, pick([1080, 1200, 1440, a + 240])]; }
  const today = srvTime.localNow(300, now).date;
  return {
    id: 1, name: "V", category: "barber", active: 1, hidden: 0, deleted: 0, tz: pick([300, 180, 0, 330]),
    schedule: r() < 0.15 ? null : JSON.stringify(sched), open_min: 540, close_min: 1260, days_off: pick(["", "0", "06"]),
    break_start: r() < 0.5 ? 780 : null, break_end: 840, step: pick([15, 30, 60, null]), capacity: pick([1, 2, 3]),
    slots: r() < 0.25 ? "600,660,720,900" : "", closed: r() < 0.3 ? [srvTime.addDays(today, 1), srvTime.addDays(today, 3)].join(",") : "",
    lead: pick([0, 15, 60, 120, null]), horizon: pick([7, 14, null]), rating_n: 0,
  };
}

test("offline slots on the phone = server slots (200 venues × every open day)", () => {
  const r = rng(7);
  let total = 0, empty = 0;
  for (let i = 0; i < 200; i++) {
    const now = Date.UTC(2026, 11, 9, Math.floor(r() * 24), Math.floor(r() * 60));
    const row = venue(r, now);
    const pub = publicVenue(row, [{ id: 1, name: "S", duration: 60, price: 0 }], "https://x", {});
    const asRow = fmt.asRow(pub);
    const sDays = srvTime.openDays(row, undefined, now), aDays = appTime.openDays(asRow, undefined, now);
    assert.deepEqual(aDays, sDays, `open days differ for venue #${i}`);
    for (const d of sDays) for (const dur of [30, 60, 90]) {
      const a = appTime.freeSlots(asRow, dur, d, [], now);
      assert.deepEqual(a, srvTime.freeSlots(row, dur, d, [], now), `slots differ: venue #${i} ${d} ${dur}m`);
      total += a.length; if (!a.length) empty++;
    }
  }
  assert.ok(total > 5000 && empty > 0, `the sample must cover busy and empty days (${total} slots, ${empty} empty days)`);
});

test("phone numbers: app accepts what the server accepts", () => {
  for (const s of ["901234567", "+998 90 123 45 67", "998901234567", "8 (901) 234-56-78", "+7 912 345 67 89", "12345", "", "+44 20 7946 0958"]) {
    const a = fmt.normPhone(s), b = srvPhone(s);
    assert.equal(!!a, !!b, `"${s}": app ${a}, server ${b}`);
    if (a && b) assert.equal(a, b, s);
  }
});

test("formatting", () => {
  const T = TX.ru;
  assert.equal(fmt.money(0, T), T.free);
  assert.equal(fmt.money(680000, T).replace(/\s/g, " "), "680 000 " + T.sum); // narrow no-break space: the price never wraps
  assert.equal(fmt.dur(45, T), "45 " + T.min);
  assert.equal(fmt.dur(90, T), `1 ${T.h} 30 ${T.min}`);
  assert.equal(fmt.dur(180, T), `3 ${T.h}`);
  assert.equal(fmt.hm(14 * 60 + 5), "14:05");
  assert.equal(fmt.dayLong("2026-12-09", "ru", "2026-12-09"), "Сегодня");
  assert.equal(fmt.dayLong("2026-12-10", "uz", "2026-12-09"), "Ertaga");
  assert.equal(fmt.dayLong("2026-12-12", "ru", "2026-12-09"), "Сб, 12 дек");
  const k = fmt.km({ lat: 41.3111, lng: 69.2797 }, { lat: 41.2995, lng: 69.2401 }); // Tashkent centre → Chorsu ≈ 3.5 km
  assert.ok(k > 3 && k < 4, String(k));
});

test("ru and uz texts have the same keys and shapes", () => {
  const shape = v => typeof v === "function" ? "fn" + v.length : Array.isArray(v) ? "arr" + v.length : typeof v === "object" && v ? "obj:" + Object.keys(v).sort().join(",") : typeof v;
  const ru = TX.ru, uz = TX.uz;
  assert.deepEqual(Object.keys(uz).sort(), Object.keys(ru).sort());
  for (const k of Object.keys(ru)) {
    assert.equal(shape(uz[k]), shape(ru[k]), k);
    if (typeof ru[k] === "string") assert.ok(ru[k].trim() && uz[k].trim(), "empty text: " + k);
  }
  for (const c of CATS) { assert.ok(CAT_NAMES.ru[c] && CAT_NAMES.uz[c], c); assert.ok(CAT_ICON[c], c); }
});
