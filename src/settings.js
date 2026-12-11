// ⚙️ Venue settings — everything behind one button in the owner panel:
// weekly schedule, own time list, step, break, capacity, booking rules, closed days, info, delete.
import { send, show, ik, btn, chunk, esc } from "./tg.js";
import { t, tx, CATS, CAT_ICON, leadLabel } from "./texts.js";
import * as db from "./db.js";
import { cancelVenueFuture, suggestSub } from "./core.js";
import { subsOf, extraSubs, parseSubs, joinSubs, catName } from "./cats.js";

// subcategory checkboxes of a venue (settings)
async function subsScreen(env, u, msgId, v, note = "") {
  const chosen = parseSubs(v.subs), L = u.lang;
  const rows = chunk(subsOf(v.category, await extraSubs(env)).map(x => btn((chosen.includes(x.k) ? "✅ " : "") + (L === "uz" ? x.uz : x.ru), `EB:${v.id}:${x.k}`)), 2);
  rows.push([btn(t(L, "subsOwn"), "EBO:" + v.id), btn(t(L, "subsDone"), "G:" + v.id)]);
  return show(env, u.id, msgId, (note ? note + "\n\n" : "") + t(L, "regSubs", `${CAT_ICON[v.category] || ""} ${catName(L, v.category)}`, chosen.length).replace(/^<b>[^<]*<\/b> /, ""), ik(rows));
}
import { week, scheduleText, customSlots, closedDates, parseHours, parseTimes, parseDates, fmtMin, fmtDate, localNow, tablesOf } from "./time.js";

const HOURS = [[540, 1080], [600, 1200], [540, 1260], [600, 1320], [480, 1320], [0, 1440]];
const STEPS = [15, 20, 30, 45, 60];
const LEADS = [0, 15, 60, 120, 1440];
const HORIZONS = [7, 14, 30, 60];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const minRange = s => { const [a, b] = String(s).split("-").map(Number); return Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a < b && b <= 1440 ? [a, b] : null; };
const range = (a, b) => `${fmtMin(a)}–${fmtMin(b)}`;

export const schedLabel = (lang, v) => scheduleText(v, tx(lang).wd, t(lang, "off"));

async function owned(env, u, vid) {
  const v = await db.getVenue(env, +vid);
  return v && v.owner_id === u.id ? v : null;
}
const back = (lang, vid) => [btn(t(lang, "back"), "G:" + vid)];

export async function settingsScreen(env, u, msgId, vid, note = "") {
  const v = await owned(env, u, vid);
  if (!v) return show(env, u.id, msgId, t(u.lang, "notOwner"), null);
  const T = tx(u.lang);
  const own = customSlots(v).map(fmtMin).join(", ");
  const brk = v.break_start != null && v.break_end != null ? range(v.break_start, v.break_end) : "";
  const closed = closedDates(v).filter(d => d >= localNow(v.tz).date).map(fmtDate).join(", ");
  return show(env, u.id, msgId, (note ? note + "\n\n" : "") + t(u.lang, "set", v, schedLabel(u.lang, v), own, brk, closed), ik([
    [btn(T.sWeek, "GW:" + v.id), btn(T.sBreak, "GB:" + v.id)],
    [btn(T.sStep, "GS:" + v.id), btn(T.sOwn, "GT:" + v.id)],
    [btn(T.sCap, "GC:" + v.id), btn(T.sRules, "GL:" + v.id)],
    [btn(T.sClosed, "GX:" + v.id), btn(T.sInfo, "GE:" + v.id)],
    [btn(T.sLook, "GI:" + v.id), btn(T.sTables, "GTB:" + v.id)],
    [btn(v.checkin ? t(u.lang, "checkinOn") : t(u.lang, "checkinOff") + " ✓", "GK:" + v.id)],
    [btn(T.sDelete, "GD:" + v.id)],
    [btn(t(u.lang, "back"), "P:" + v.id)],
  ]));
}

async function weekScreen(env, u, msgId, v) {
  const w = week(v), T = tx(u.lang);
  const rows = ORDER.map(d => [btn(`${T.wd[d]}: ${w[d] ? range(...w[d]) : "🚫 " + T.off}`, `WD:${v.id}:${d}`)]);
  rows.push([btn(T.weekAll, `WD:${v.id}:a`)], back(u.lang, v.id));
  return show(env, u.id, msgId, T.weekTitle, ik(rows));
}

async function saveWeek(env, u, msgId, v, dow, value) {
  const w = week(v);
  if (dow === "a") { const days = ORDER.filter(d => w[d]); for (const d of (days.length ? days : ORDER)) w[d] = value; }
  else w[dow] = value;
  if (ORDER.every(d => !w[d])) return send(env, u.id, t(u.lang, "allOff"));
  await db.updateVenue(env, v.id, { schedule: JSON.stringify(w) });
  return weekScreen(env, u, msgId, await db.getVenue(env, v.id));
}

// text the owner typed while a settings step waits for it. Returns true if handled.
export async function settingsText(env, u, st, text) {
  if (!st?.s?.startsWith("set_")) return false;
  const v = await owned(env, u, st.vid);
  if (!v) { await db.setState(env, u.id, null); return false; }
  const done = async note => { await db.setState(env, u.id, null); await settingsScreen(env, u, null, v.id, note || t(u.lang, "saved")); return true; };
  switch (st.s) {
    case "set_subown": {
      if (!text || text.length < 2 || text.length > 40) return true;
      const r = await suggestSub(env, u, v, text);
      return done(r.ok ? t(u.lang, "subsOwnSent", text) : t(u.lang, "badText"));
    }
    case "set_day": {
      const h = parseHours(text);
      if (!h) { await send(env, u.id, t(u.lang, "badHours")); return true; }
      await db.setState(env, u.id, null);
      await saveWeek(env, u, null, v, st.dow, h);
      return true;
    }
    case "set_slots": {
      const list = parseTimes(text);
      if (!list) { await send(env, u.id, t(u.lang, "badTimes")); return true; }
      await db.updateVenue(env, v.id, { slots: list.join(",") });
      return done();
    }
    case "set_break": {
      const h = parseHours(text);
      if (!h) { await send(env, u.id, t(u.lang, "badHours")); return true; }
      await db.updateVenue(env, v.id, { break_start: h[0], break_end: h[1] });
      return done();
    }
    case "set_closed": {
      const today = localNow(v.tz).date;
      const dates = parseDates(text, today);
      if (!dates || !dates.length) { await send(env, u.id, t(u.lang, "badDates")); return true; }
      const all = [...new Set([...closedDates(v).filter(d => d >= today), ...dates])].sort().slice(0, 120);
      await db.updateVenue(env, v.id, { closed: all.join(",") });
      const n = await db.countOnDates(env, v.id, dates);
      return done(t(u.lang, "saved") + (n ? "\n" + t(u.lang, "closedHas", n) : ""));
    }
    case "set_tables": {
      const parts = text.trim().split(/[\s,;]+/).filter(Boolean).map(Number);
      if (parts.length === 1 && parts[0] === 0) { await db.updateVenue(env, v.id, { tables: null }); return done(); }
      if (!parts.length || parts.length > 100 || parts.some(n => !Number.isInteger(n) || n < 1 || n > 50)) { await send(env, u.id, t(u.lang, "badTables")); return true; }
      await db.updateVenue(env, v.id, { tables: JSON.stringify(parts) });
      return done();
    }
    case "set_desc": {
      if (!text.trim()) { await send(env, u.id, t(u.lang, "regDesc")); return true; }
      await db.updateVenue(env, v.id, { description: text.trim().slice(0, 300) });
      return done();
    }
    case "set_info": {
      const s = text.trim();
      if (st.field === "name") {
        if (s.length < 2 || s.length > 60 || s.startsWith("/")) { await send(env, u.id, t(u.lang, "badName")); return true; }
        await db.updateVenue(env, v.id, { name: s });
      } else if (st.field === "addr") {
        if (!s || s.length > 150) { await send(env, u.id, t(u.lang, "badText")); return true; }
        const [city, ...rest] = s.split(",");
        await db.updateVenue(env, v.id, { city: city.trim().slice(0, 40), address: rest.join(",").trim().slice(0, 110) || null });
      } else if (st.field === "phone") {
        if (!/^[+\d][\d\s()\-]{6,18}$/.test(s)) { await send(env, u.id, t(u.lang, "badPhone")); return true; }
        await db.updateVenue(env, v.id, { phone: s });
      }
      return done();
    }
  }
  return false;
}

// buttons. Returns true if handled.
export async function settingsCallback(env, u, msgId, cmd, a, b, c) {
  const KNOWN = ["G", "GW", "WD", "WH", "GS", "ST", "GT", "TS", "TC", "GB", "BR", "GL", "LD", "HZ", "GX", "XO", "XA", "GE", "EF", "EC", "GC", "GCN", "GD", "GDY",
    "GI", "GIL", "GIX", "GID", "GIDX", "GTB", "EB", "EBO", "GK"];
  if (!KNOWN.includes(cmd)) return false;
  const v = await owned(env, u, a);
  if (!v) { await show(env, u.id, msgId, t(u.lang, "notOwner"), null); return true; }
  const T = tx(u.lang), L = u.lang;
  const ask = async (state, text) => { await db.setState(env, u.id, { ...state, vid: v.id }); await show(env, u.id, msgId, text, ik([back(L, v.id)])); };
  switch (cmd) {
    case "G": await db.setState(env, u.id, null); return settingsScreen(env, u, msgId, v.id).then(() => true);

    case "GW": await weekScreen(env, u, msgId, v); return true;
    case "WD": {
      if (b !== "a" && !/^[0-6]$/.test(b)) return true;
      const rows = chunk(HOURS.map(([x, y]) => btn(range(x, y), `WH:${v.id}:${b}:${x}-${y}`)), 2);
      rows.push([btn(t(L, "ownHours"), `WH:${v.id}:${b}:own`)]);
      if (b !== "a") rows.push([btn(T.dayOff, `WH:${v.id}:${b}:off`)]);
      rows.push([btn(t(L, "back"), "GW:" + v.id)]);
      await show(env, u.id, msgId, b === "a" ? T.allTitle : T.dayTitle(T.wd[+b]), ik(rows));
      return true;
    }
    case "WH": {
      if (b !== "a" && !/^[0-6]$/.test(b)) return true;
      if (c === "own") { await ask({ s: "set_day", dow: b }, t(L, "writeHours")); return true; }
      const val = c === "off" ? null : minRange(c);
      if (c !== "off" && !val) return true;
      await saveWeek(env, u, msgId, v, b, val);
      return true;
    }

    case "GS":
      await show(env, u.id, msgId, T.stepTitle, ik([STEPS.map(n => btn((v.step === n ? "✅ " : "") + T.min(n), `ST:${v.id}:${n}`)), back(L, v.id)]));
      return true;
    case "ST":
      if (STEPS.includes(+b)) await db.updateVenue(env, v.id, { step: +b, slots: null });   // a step means "no own list"
      await settingsScreen(env, u, msgId, v.id, t(L, "saved"));
      return true;

    case "GT":
      await show(env, u.id, msgId, T.ownTitle(customSlots(v).map(fmtMin).join(", ")),
        ik([[btn(T.ownSet, "TS:" + v.id)], customSlots(v).length ? [btn(T.ownClear, "TC:" + v.id)] : null, back(L, v.id)]));
      return true;
    case "TS": await ask({ s: "set_slots" }, T.ownWrite); return true;
    case "TC":
      await db.updateVenue(env, v.id, { slots: null });
      await settingsScreen(env, u, msgId, v.id, t(L, "saved"));
      return true;

    case "GB": {
      const opts = [[720, 780], [780, 840], [840, 900]];
      await show(env, u.id, msgId, T.breakTitle, ik([opts.map(([x, y]) => btn(range(x, y), `BR:${v.id}:${x}-${y}`)),
        [btn(t(L, "ownHours"), `BR:${v.id}:own`), btn(T.noBreak, `BR:${v.id}:off`)], back(L, v.id)]));
      return true;
    }
    case "BR": {
      if (b === "own") { await ask({ s: "set_break" }, T.breakWrite); return true; }
      if (b === "off") await db.updateVenue(env, v.id, { break_start: null, break_end: null });
      else { const r = minRange(b); if (r) await db.updateVenue(env, v.id, { break_start: r[0], break_end: r[1] }); }
      await settingsScreen(env, u, msgId, v.id, t(L, "saved"));
      return true;
    }

    case "GC":
      await show(env, u.id, msgId, t(L, "capAsk"), ik([[1, 2, 3, 4, 5].map(n => btn((v.capacity === n ? "✅ " : "") + n, `GCN:${v.id}:${n}`)),
        [6, 7, 8, 9, 10].map(n => btn((v.capacity === n ? "✅ " : "") + n, `GCN:${v.id}:${n}`)), back(L, v.id)]));
      return true;
    case "GCN":
      if (+b >= 1 && +b <= 10) await db.updateVenue(env, v.id, { capacity: +b });
      await settingsScreen(env, u, msgId, v.id, t(L, "saved"));
      return true;

    case "GL": {
      const lead = v.lead ?? 15, hz = v.horizon || 14;
      await show(env, u.id, msgId, T.rulesTitle, ik([
        LEADS.slice(0, 3).map(n => btn((lead === n ? "✅ " : "") + leadLabel(L, n), `LD:${v.id}:${n}`)),
        LEADS.slice(3).map(n => btn((lead === n ? "✅ " : "") + leadLabel(L, n), `LD:${v.id}:${n}`)),
        [btn("— " + T.horizonTitle + " —", "GL:" + v.id)],
        HORIZONS.map(n => btn((hz === n ? "✅ " : "") + T.days(n), `HZ:${v.id}:${n}`)),
        back(L, v.id)]));
      return true;
    }
    case "LD":
      if (LEADS.includes(+b)) await db.updateVenue(env, v.id, { lead: +b });
      return settingsCallback(env, u, msgId, "GL", String(v.id));
    case "HZ":
      if (HORIZONS.includes(+b)) await db.updateVenue(env, v.id, { horizon: +b });
      return settingsCallback(env, u, msgId, "GL", String(v.id));

    case "GX": {
      const today = localNow(v.tz).date, list = closedDates(v).filter(d => d >= today);
      const rows = chunk(list.slice(0, 30).map(d => btn("✖️ " + fmtDate(d), `XO:${v.id}:${d}`)), 4);
      rows.push([btn(T.closedAdd, "XA:" + v.id)], back(L, v.id));
      await show(env, u.id, msgId, T.closedTitle(list.map(fmtDate).join(", ")), ik(rows));
      return true;
    }
    case "XO":
      await db.updateVenue(env, v.id, { closed: closedDates(v).filter(d => d !== b).join(",") });
      return settingsCallback(env, u, msgId, "GX", String(v.id));
    case "XA": await ask({ s: "set_closed" }, T.closedWrite); return true;

    case "GE":
      await show(env, u.id, msgId, T.infoTitle, ik([[btn(T.fName, `EF:${v.id}:name`), btn(T.fAddr, `EF:${v.id}:addr`)],
        [btn(T.fPhone, `EF:${v.id}:phone`), btn(T.fCat, `EF:${v.id}:cat`)],
        ...(v.category ? [[btn(t(L, "fSubs"), `EF:${v.id}:subs`)]] : []), back(L, v.id)]));
      return true;
    case "EF":
      if (b === "subs" && v.category) { await subsScreen(env, u, msgId, v); return true; }
      if (b === "cat") {
        await show(env, u.id, msgId, t(L, "regCat"), ik([...chunk(CATS.map(x => btn(`${CAT_ICON[x]} ${T.cat[x]}`, `EC:${v.id}:${x}`)), 2), back(L, v.id)]));
        return true;
      }
      if (["name", "addr", "phone"].includes(b)) await ask({ s: "set_info", field: b }, b === "name" ? T.writeName : b === "addr" ? T.writeAddr : T.writePhone);
      return true;
    case "EC":
      if (!CATS.includes(b)) { await settingsScreen(env, u, msgId, v.id); return true; }
      if (b !== v.category) await db.updateVenue(env, v.id, { category: b, subs: null });
      await subsScreen(env, u, msgId, await db.getVenue(env, v.id), t(L, "saved"));
      return true;
    case "EB": {
      const cur = parseSubs(v.subs), subs = cur.includes(b) ? cur.filter(x => x !== b) : [...cur, b];
      if (!subsOf(v.category, await extraSubs(env)).some(x => x.k === b)) return true;
      await db.updateVenue(env, v.id, { subs: subs.length ? joinSubs(subs) : null });
      await subsScreen(env, u, msgId, await db.getVenue(env, v.id));
      return true;
    }
    case "EBO": await ask({ s: "set_subown" }, t(L, "subsOwnAsk")); return true;
    case "GK":
      await db.updateVenue(env, v.id, { checkin: v.checkin ? 0 : 1 });
      await settingsScreen(env, u, msgId, v.id, t(L, "checkinAbout"));
      return true;

    case "GI":
      await show(env, u.id, msgId, T.lookTitle(v.photo, v.description ? esc(v.description) : ""), ik([
        [btn(T.lookLogo, "GIL:" + v.id), v.photo ? btn(T.lookLogoDel, "GIX:" + v.id) : null].filter(Boolean),
        [btn(T.lookDesc, "GID:" + v.id), v.description ? btn(T.lookDescDel, "GIDX:" + v.id) : null].filter(Boolean),
        back(L, v.id)]));
      return true;
    case "GIL": await ask({ s: "set_logo" }, t(L, "regLogo")); return true;
    case "GID": await ask({ s: "set_desc" }, t(L, "regDesc")); return true;
    case "GTB": await ask({ s: "set_tables" }, t(L, "tablesAsk", tablesOf(v).join(" "))); return true;
    case "GIX":
      await db.updateVenue(env, v.id, { photo: null });
      await settingsScreen(env, u, msgId, v.id, t(L, "saved"));
      return true;
    case "GIDX":
      await db.updateVenue(env, v.id, { description: null });
      await settingsScreen(env, u, msgId, v.id, t(L, "saved"));
      return true;

    case "GD": {
      const n = (await db.futureBookings(env, v.id)).length;
      await show(env, u.id, msgId, T.deleteAsk(v, n), ik([[btn(T.deleteYes, "GDY:" + v.id), btn(t(L, "cancelNo"), "G:" + v.id)]]));
      return true;
    }
    case "GDY": {
      await cancelVenueFuture(env, v);   // clients are told (chat or app push)
      await db.updateVenue(env, v.id, { active: 0, deleted: 1 });
      await show(env, u.id, msgId, T.deleted, null);
      return true;
    }
  }
  return false;
}
