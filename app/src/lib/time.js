// Pure date/time helpers. No Telegram, no DB: easy to test (test/time.test.mjs).
// A venue lives in its own time zone (tz = UTC offset in minutes); all its times are local.

const pad = n => String(n).padStart(2, "0");

// local date, minute of day and weekday (0 = Sunday) of `nowMs` in a zone
export function localNow(tz, nowMs = Date.now()) {
  const d = new Date(nowMs + tz * 60000);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    min: d.getUTCHours() * 60 + d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

const parseDate = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };

export function addDays(date, n) {
  const d = new Date(parseDate(date) + n * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export const weekday = date => new Date(parseDate(date)).getUTCDay();
export const isDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;

// UTC ms of a local date + minute in a zone
export const startsAt = (date, min, tz) => parseDate(date) + (min - tz) * 60000;

export const fmtMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const fmtDate = date => { const [, m, d] = date.split("-"); return `${d}.${m}`; };

// "9:00-18:00", "09.00 – 18.00", "9-18" → [540, 1080] or null
export function parseHours(text) {
  const m = String(text).trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m) return null;
  const a = +m[1] * 60 + +(m[2] || 0), b = +m[3] * 60 + +(m[4] || 0);
  if (+m[1] > 23 || +m[3] > 24 || +(m[2] || 0) > 59 || +(m[4] || 0) > 59 || b > 1440 || a >= b) return null;
  return [a, b];
}

// "10:30", "10.30", "10" → 630 or null
export function parseTime(text) {
  const m = String(text).trim().match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return null;
  return +m[1] * 60 + +(m[2] || 0);
}

// ---------- the venue's schedule
// schedule (JSON, optional) = {"0": null | [open, close], ... "6": ...}: own hours per weekday, null = day off.
// Without it: open_min/close_min every day except days_off. closed = "YYYY-MM-DD,..." (vacation, holidays).
export function parseSchedule(v) {
  try { const s = v.schedule ? JSON.parse(v.schedule) : null; return s && typeof s === "object" ? s : null; } catch { return null; }
}
// the whole week as {dow: [a, b] | null}, from the schedule or the defaults
export function week(v) {
  const s = parseSchedule(v), out = {};
  for (let d = 0; d < 7; d++) {
    if (s && Object.prototype.hasOwnProperty.call(s, d)) out[d] = Array.isArray(s[d]) ? s[d] : null;
    else out[d] = String(v.days_off || "").includes(String(d)) ? null : [v.open_min, v.close_min];
  }
  return out;
}
export const closedDates = v => String(v.closed || "").split(",").filter(isDate);
// working hours on a date, or null (day off / closed)
export function dayHours(v, date) {
  if (closedDates(v).includes(date)) return null;
  return week(v)[weekday(date)];
}
// owner's own start times ("600,690,840"), sorted; empty = regular grid by step
export const customSlots = v => [...new Set(String(v.slots || "").split(",").filter(x => x.trim() !== "").map(Number)
  .filter(n => Number.isInteger(n) && n >= 0 && n < 1440))].sort((a, b) => a - b);

// "10:00, 11:30 14" → [600, 690, 840] or null if any part is not a time
export function parseTimes(text) {
  const parts = String(text).split(/[,;\s]+/).filter(Boolean);
  if (!parts.length || parts.length > 48) return null;
  const out = parts.map(parseTime);
  return out.some(x => x == null) ? null : [...new Set(out)].sort((a, b) => a - b);
}
// "25.12", "25.12.2026", "25.12-05.01" → list of dates (from today on), max 92 days; null if not understood
export function parseDates(text, today) {
  const one = s => {
    const m = String(s).trim().match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
    if (!m) return null;
    let y = m[3] ? +m[3] : +today.slice(0, 4); if (y < 100) y += 2000;
    let d = `${y}-${pad(+m[2])}-${pad(+m[1])}`;
    if (!isDate(d)) return null;
    if (!m[3] && d < today) d = `${y + 1}-${pad(+m[2])}-${pad(+m[1])}`;   // "05.01" in December = next year
    return d;
  };
  const [a, b] = String(text).split(/\s*[-–—]\s*/);
  const from = one(a), to = b ? one(b) : from;
  if (!from || !to || to < from) return null;
  const out = [];
  for (let d = from; d <= to && out.length <= 92; d = addDays(d, 1)) out.push(d);
  return out.length > 92 ? null : out.filter(d => d >= today);
}

// The days a client can pick: the next `horizon` days that have working hours.
export function openDays(venue, n = venue.horizon || 14, nowMs = Date.now()) {
  const today = localNow(venue.tz, nowMs).date, out = [];
  for (let i = 0; i < n; i++) {
    const date = addDays(today, i);
    if (dayHours(venue, date)) out.push(date);
  }
  return out;
}

// Free start minutes for a service of `duration` on `date`.
// bookings: active bookings of that venue on that date [{start_min, end_min}].
// A slot is free while fewer than `capacity` bookings overlap it; not in the break;
// not earlier than now + lead minutes (venue.lead, default 15).
export function freeSlots(venue, duration, date, bookings, nowMs = Date.now(), lead = venue.lead ?? 15) {
  const step = Math.max(5, venue.step || 30), cap = Math.max(1, venue.capacity || 1);
  const h = dayHours(venue, date);
  if (!h) return [];
  if (date < localNow(venue.tz, nowMs).date) return [];
  const earliest = nowMs + lead * 60000;
  const own = customSlots(venue);
  const starts = [];
  if (own.length) for (const s of own) { if (s + duration <= 1440) starts.push(s); }
  else for (let s = h[0]; s + duration <= h[1]; s += step) starts.push(s);
  const bs = venue.break_start, be = venue.break_end;
  return starts.filter(s => {
    if (startsAt(date, s, venue.tz) < earliest) return false;
    if (bs != null && be != null && s < be && s + duration > bs) return false;
    return bookings.filter(b => b.start_min < s + duration && b.end_min > s).length < cap;
  });
}

// "Пн–Пт 09:00–18:00, Сб 10:00–16:00, Вс выходной" with the given weekday names (index 0 = Sunday)
export function scheduleText(v, names, offWord) {
  const w = week(v), order = [1, 2, 3, 4, 5, 6, 0];
  const label = d => w[d] ? `${fmtMin(w[d][0])}–${fmtMin(w[d][1])}` : offWord;
  const groups = [];
  for (const d of order) {
    const l = label(d), g = groups.at(-1);
    if (g && g.l === l) g.days.push(d); else groups.push({ l, days: [d] });
  }
  return groups.map(g => (g.days.length > 1 ? `${names[g.days[0]]}–${names[g.days.at(-1)]}` : names[g.days[0]]) + " " + g.l).join(", ");
}

// days_off "06" → "Вс, Сб" style label with the given weekday names (index 0 = Sunday)
export const daysLabel = (daysOff, names) =>
  [1, 2, 3, 4, 5, 6, 0].filter(d => String(daysOff || "").includes(String(d))).map(d => names[d]).join(", ");
