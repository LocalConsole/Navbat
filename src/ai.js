// Understanding free text. Always rules first (free, instant); AI only when rules found nothing.
// AI chain: Gemini (AI_KEY) → Groq (GROQ_KEY) → Cloudflare Workers AI (binding AI). Any of them may be
// missing or down: then the function returns null and the bot falls back to buttons. Never throws.
import { CATS } from "./texts.js";
import { addDays, parseTime, fmtMin } from "./time.js";
import { log } from "./log.js";

const DOWN = new Map();   // provider → skip until (ms), after a failure
const COOL = 5 * 60000;

async function gemini(env, sys, user) {
  const model = env.GEMINI_MODEL || "gemini-flash-lite-latest";
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": env.AI_KEY },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 300, responseMimeType: "application/json" } }),
    signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("gemini " + r.status);
  const d = await r.json();
  return d?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("");
}
async function groq(env, sys, user) {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.GROQ_KEY },
    body: JSON.stringify({ model: env.GROQ_MODEL || "llama-3.3-70b-versatile", temperature: 0, max_tokens: 300,
      response_format: { type: "json_object" }, messages: [{ role: "system", content: sys }, { role: "user", content: user }] }),
    signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("groq " + r.status);
  return (await r.json())?.choices?.[0]?.message?.content;
}
async function workersAI(env, sys, user) {
  const r = await Promise.race([
    env.AI.run(env.CF_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
      messages: [{ role: "system", content: sys + "\nAnswer ONLY with a JSON object." }, { role: "user", content: user }], max_tokens: 300, temperature: 0 }),
    new Promise((_, no) => setTimeout(() => no(new Error("cf timeout")), 9000)),
  ]);
  return typeof r?.response === "string" ? r.response : r?.response ? JSON.stringify(r.response) : "";
}

export async function askJSON(env, sys, user) {
  if (env.AI_OFF) return null;
  const chain = [["gemini", env.AI_KEY && gemini], ["groq", env.GROQ_KEY && groq], ["cf", env.AI && workersAI]];
  for (const [name, fn] of chain) {
    if (!fn || (DOWN.get(name) || 0) > Date.now()) continue;
    try {
      const raw = await fn(env, sys, user);
      const m = String(raw || "").match(/\{[\s\S]*\}/);
      if (m) return JSON.parse(m[0]);
      throw new Error("no json");
    } catch (e) {
      DOWN.set(name, Date.now() + COOL);
      await log(env, "warn", "ai." + name, String(e));
    }
  }
  return null;
}

// ---------- "барбер завтра в 18:00" → {category, words, date, time}
const KEYS = {
  barber: /барбер|барбершоп|стрижк|подстри|парикмах|бород|sartarosh|barber|soch/i,
  beauty: /салон|красот|бров|ресниц|макияж|визаж|косметолог|go'?zallik|salon|beauty|qosh|kiprik/i,
  nails: /маникюр|педикюр|ногт|nail|manikyur|pedikyur|tirnoq/i,
  auto: /авто|мойк|шиномон|машин|(?<!\p{L})сто(?!\p{L})|avto|moyka|mashina|car wash/iu,
  health: /врач|доктор|стомат|зуб|клиник|массаж|shifokor|doktor|stomatolog|tish|klinika|massaj/i,
  edu: /курс|репетит|урок|учител|обучен|kurs|repetitor|dars|o'qituvchi|ta'lim/i,
  sport: /спорт|фитнес|трениров|(?<!\p{L})зал(?!\p{L})|бассейн|sport|fitnes|mashg'ulot|\bzal\b/iu,
};
const STOP = /^(в|на|к|ко|до|и|я|хочу|хочу|запиши|записаться|записать|меня|мне|можно|сегодня|завтра|послезавтра|утром|вечером|днём|днем|часов|час|ga|da|ertaga|bugun|indinga|soat|men|yozil|yozilmoqchiman|yozib|qo'y|ber|kerak|uchun)$/i;

export function parseIntentRules(text, today) {
  const s = String(text).toLowerCase();
  let category = null;
  for (const [cat, re] of Object.entries(KEYS)) if (re.test(s)) { category = cat; break; }
  let date = null;
  if (/послезавтра|indinga/.test(s)) date = addDays(today, 2);
  else if (/завтра|ertaga/.test(s)) date = addDays(today, 1);
  else if (/сегодня|bugun/.test(s)) date = today;
  const tm = s.match(/(?:^|\D)([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)/) || s.match(/(?:(?:^|\s)в\s*|soat\s*)([01]?\d|2[0-3])(?![\d:.])/);   // \b doesn't work with Cyrillic
  let time = tm ? fmtMin(+tm[1] * 60 + +(tm[2] || 0)) : null;
  if (time && /вечер|kechqurun/.test(s) && +time.slice(0, 2) < 12) time = fmtMin(parseTime(time) + 720);
  const words = s.replace(/[^\p{L}\p{N}' ]+/gu, " ").split(/\s+/)
    .filter(w => w.length >= 2 && !STOP.test(w) && !/^\d+$/.test(w) && !Object.values(KEYS).some(re => re.test(w)));
  return { category, words, date, time };
}

export async function parseIntent(env, text, today) {
  const r = parseIntentRules(text, today);
  if (r.category || r.date || r.time) return r;
  // nothing recognised: maybe it's a venue name (bot searches words), maybe AI understands it
  const ai = await askJSON(env,
    `You read requests of people who want to book a service in Uzbekistan (Russian or Uzbek). Today is ${today}.
Return JSON {"category": one of ${JSON.stringify(CATS)} or null, "name": venue name if the user named a specific place or null,
"date": "YYYY-MM-DD" or null, "time": "HH:MM" or null}. Only what the user actually said.`, String(text).slice(0, 300));
  if (!ai) return r;
  return {
    category: CATS.includes(ai.category) ? ai.category : null,
    words: ai.name ? String(ai.name).toLowerCase().split(/\s+/).slice(0, 4) : r.words,
    date: /^\d{4}-\d{2}-\d{2}$/.test(ai.date || "") && ai.date >= today && ai.date <= addDays(today, 60) ? ai.date : null,
    time: parseTime(ai.time || "") != null ? fmtMin(parseTime(ai.time)) : null,
  };
}

// ---------- registration answers: rules first, AI if the rules don't understand
export function normPhone(text) {
  const d = String(text).replace(/[^\d+]/g, "");
  const digits = d.replace(/\D/g, "");
  if (digits.length === 9) return "+998" + digits;                 // 90 123 45 67
  if (digits.length >= 10 && digits.length <= 15) return (d.startsWith("+") ? "+" : "+") + digits;
  return null;
}
// whole words only ("вс" must not match "всё"); Uzbek "shanba" must not match "yakshanba"/"dushanba"…
const W = s => `(?<!\\p{L})(?:${s})(?!\\p{L})`;
const WD = {
  1: new RegExp(W("пн|понедельник\\p{L}*|dushanba"), "iu"), 2: new RegExp(W("вт|вторник\\p{L}*|seshanba"), "iu"),
  3: new RegExp(W("ср|сред\\p{L}*|chorshanba"), "iu"), 4: new RegExp(W("чт|четверг\\p{L}*|payshanba"), "iu"),
  5: new RegExp(W("пт|пятниц\\p{L}*|juma"), "iu"), 6: new RegExp(W("сб|суббот\\p{L}*|shanba"), "iu"),
  0: new RegExp(W("вс|воскресень\\p{L}*|yakshanba"), "iu"),
};
export function parseDaysOffRules(text) {
  const s = String(text).toLowerCase();
  if (/без выходн|нет выходн|ежедневно|каждый день|har kuni|dam olishsiz|yo'q|нет\b/.test(s)) return "";
  let out = "";
  for (const [d, re] of Object.entries(WD)) if (re.test(s)) out += d;
  return out || null;
}
export async function parseStep(env, kind, text) {
  const s = String(text).trim();
  if (kind === "phone") return normPhone(s) || (await ask1(env, "phone number with country code, e.g. +998901234567", s));
  if (kind === "capacity") {
    const n = parseInt(s.match(/\d+/)?.[0] || "", 10);
    if (n >= 1 && n <= 50) return n;
    const words = { один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, bir: 1, ikki: 2, uch: 3, "to'rt": 4, besh: 5, olti: 6 };
    for (const [w, v] of Object.entries(words)) if (s.toLowerCase().includes(w)) return v;
    const r = await ask1(env, "integer: how many clients can be served at the same time (staff, chairs)", s);
    return +r >= 1 && +r <= 50 ? +r : null;
  }
  if (kind === "hours") {
    const { parseHours } = await import("./time.js");
    const h = parseHours(s);
    if (h) return h;
    const m = s.match(/(\d{1,2})(?:[:.](\d{2}))?\D+?(\d{1,2})(?:[:.](\d{2}))?/);   // "с 9 до 21", "9 dan 20 gacha"
    if (m) { let b = +m[3] * 60 + +(m[4] || 0); const a = +m[1] * 60 + +(m[2] || 0); if (b <= a && b < 720) b += 720; if (a < b && b <= 1440) return [a, b]; }
    const r = await ask1(env, 'working hours as "HH:MM-HH:MM", 24h format', s);
    return r ? parseHours(r) : null;
  }
  if (kind === "daysoff") {
    const r = parseDaysOffRules(s);
    if (r != null) return r;
    const a = await ask1(env, "days off as digits, 0=Sunday 1=Monday ... 6=Saturday, e.g. \"06\"; empty string if no days off", s);
    return a != null && /^[0-6]*$/.test(a) ? [...new Set(a)].join("") : null;
  }
  if (kind === "category") {
    for (const [cat, re] of Object.entries(KEYS)) if (re.test(s)) return cat;
    const a = await ask1(env, `one of ${JSON.stringify(CATS)}`, s);
    return CATS.includes(a) ? a : null;
  }
  return null;
}
// one value out of a free answer; null if the AI is unavailable or unsure
async function ask1(env, what, text) {
  const r = await askJSON(env, `Extract from the user's answer (Russian or Uzbek): ${what}. Return JSON {"value": ...} or {"value": null} if not present.`, text.slice(0, 300));
  return r && r.value != null && r.value !== "" ? String(r.value) : (r && r.value === "" ? "" : null);
}

// the whole venue in one message → fields; null if the AI is unavailable
export async function parseVenueFree(env, text) {
  const r = await askJSON(env,
    `A business owner in Uzbekistan describes their venue for an online booking bot (Russian or Uzbek). Extract JSON:
{"name": string|null, "category": one of ${JSON.stringify(CATS)} or null, "city": string|null, "address": string|null,
"phone": string|null, "open": "HH:MM"|null, "close": "HH:MM"|null, "days_off": digits 0=Sun..6=Sat or "" if none or null if unknown,
"capacity": integer clients at the same time (masters/chairs) or null,
"services": [{"name": string, "duration": minutes integer, "price": integer sum or 0}],
"description": short description for clients or null}
Only what the owner actually wrote. "50к" = 50000, "полчаса" = 30.`, String(text).slice(0, 1500));
  if (!r) return null;
  const { parseTime } = await import("./time.js");
  const out = {};
  if (r.name && String(r.name).trim().length >= 2) out.name = String(r.name).trim().slice(0, 60);
  if (CATS.includes(r.category)) out.category = r.category;
  if (r.city) out.city = String(r.city).trim().slice(0, 40);
  if (r.address) out.address = String(r.address).trim().slice(0, 110);
  if (r.phone && normPhone(r.phone)) out.phone = normPhone(r.phone);
  const o = parseTime(r.open || ""), c = r.close === "24:00" ? 1440 : parseTime(r.close || "");
  if (o != null && c != null && o < c) { out.open_min = o; out.close_min = c; }
  if (typeof r.days_off === "string" && /^[0-6]*$/.test(r.days_off) && r.days_off.length < 7) out.days_off = [...new Set(r.days_off)].join("");
  if (+r.capacity >= 1 && +r.capacity <= 50) out.capacity = Math.round(+r.capacity);
  out.services = (Array.isArray(r.services) ? r.services : []).map(x => ({ name: String(x?.name || "").trim().slice(0, 60), duration: Math.round(+x?.duration), price: Math.max(0, Math.round(+x?.price || 0)) }))
    .filter(x => x.name.length >= 2 && x.duration >= 5 && x.duration <= 600).slice(0, 30);
  if (r.description) out.description = String(r.description).trim().slice(0, 300);
  return out;
}

// ---------- "Стрижка, 30, 50000" / "стрижка 1 час 50к" → {name, duration, price}
export function parseServiceRules(text) {
  let s = String(text).replace(/\s+/g, " ").trim().replace(/[,;.\s]+$/, "");   // "Стрижка, 30," → no trailing comma
  const m = s.match(/^(.+?)[,;:\-–—\s]+(\d+(?:[.,]\d+)?)\s*(ч|час|часа|часов|soat|h|мин|минут|min|daq|daqiqa)?\.?\s*(?:[,;\-–—\s]+(\d[\d\s]*(?:[.,]\d+)?)\s*(к|k|тыс|ming|000)?\s*(?:сум|so'm|sum|uzs)?)?\.?$/i);
  if (!m) return null;
  const name = m[1].replace(/[,;:\-–—\s]+$/, "").trim();
  let duration = parseFloat(m[2].replace(",", "."));
  if (/^(ч|час|часа|часов|soat|h)$/i.test(m[3] || "")) duration *= 60;
  duration = Math.round(duration);
  let price = m[4] ? parseFloat(m[4].replace(/\s/g, "").replace(",", ".")) : 0;
  if (m[5] && /^(к|k|тыс|ming)$/i.test(m[5])) price *= 1000;
  price = Math.round(price);
  if (name.length < 2 || name.length > 60 || !(duration >= 5 && duration <= 600) || price < 0 || price > 1e9) return null;
  return { name, duration, price };
}

export async function parseService(env, text) {
  const r = parseServiceRules(text);
  if (r) return r;
  const ai = await askJSON(env,
    `The owner of a venue describes one service (Russian or Uzbek). Return JSON {"name": short service name, "duration": minutes as integer, "price": price as integer in sum or 0}.
"полчаса"=30, "час"=60, "50к"=50000. If it is not a service description, return {"name": null}.`, String(text).slice(0, 200));
  if (!ai || !ai.name) return null;
  const s = { name: String(ai.name).trim().slice(0, 60), duration: Math.round(+ai.duration), price: Math.max(0, Math.round(+ai.price || 0)) };
  return s.name.length >= 2 && s.duration >= 5 && s.duration <= 600 ? s : null;
}
