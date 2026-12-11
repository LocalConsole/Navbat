import { addDays, fmtMin } from "./time";
import { MONTHS, WD } from "./i18n";
export const money = (n, T) => n ? n.toLocaleString("ru-RU").replace(/,/g, " ") + " " + T.sum : T.free;
export const dur = (m, T) => m < 60 ? `${m} ${T.min}` : m % 60 ? `${Math.floor(m / 60)} ${T.h} ${m % 60} ${T.min}` : `${m / 60} ${T.h}`;
export const hm = fmtMin;
export const wdOf = d => new Date(d + "T00:00:00Z").getUTCDay();
export const dayNum = d => +d.slice(8);
export const dayLong = (d, lang, today) => d === today ? (lang === "uz" ? "Bugun" : "Сегодня") : d === addDays(today, 1) ? (lang === "uz" ? "Ertaga" : "Завтра")
  : `${WD[lang][wdOf(d)]}, ${dayNum(d)} ${MONTHS[lang][+d.slice(5, 7) - 1]}`;
export const todayLocal = (tz = 300) => { const d = new Date(Date.now() + tz * 60000); return d.toISOString().slice(0, 10); };
export function km(a, b) {
  const R = 6371, r = x => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const normPhone = s => { const d = String(s || "").replace(/\D/g, ""); return d.length === 9 ? "+998" + d : d.length === 12 && d.startsWith("998") ? "+" + d : d.length >= 10 && d.length <= 15 ? "+" + d : null; };
// a public venue (from sync) → the row shape the slot maths expects
export const asRow = v => ({ schedule: JSON.stringify(v.week), break_start: v.breakStart, break_end: v.breakEnd, step: v.step, capacity: v.capacity,
  slots: (v.slots || []).join(","), closed: (v.closed || []).join(","), lead: v.lead, horizon: v.horizon, tz: v.tz ?? 300, active: 1, tables: v.tables || [] });
