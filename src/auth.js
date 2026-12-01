// Telegram Mini App auth: the app sends window.Telegram.WebApp.initData in "Authorization: tma <initData>".
// We check its HMAC with the bot token (core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
const enc = new TextEncoder();

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");

// → Telegram user object {id, first_name, username, language_code} or null
export async function checkInitData(initData, botToken, maxAgeSec = 7 * 86400) {
  if (!initData || !botToken) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  if (!hash) return null;
  p.delete("hash");
  const dcs = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = await hmac("WebAppData", botToken);
  const mine = hex(await hmac(secret, dcs));
  if (mine.length !== hash.length) return null;
  let diff = 0;
  for (let i = 0; i < mine.length; i++) diff |= mine.charCodeAt(i) ^ hash.charCodeAt(i);
  if (diff) return null;
  const age = Date.now() / 1000 - +p.get("auth_date");
  if (!(age < maxAgeSec)) return null;
  try { const u = JSON.parse(p.get("user") || "null"); return u && u.id ? u : null; } catch { return null; }
}

// tests / local dev: build a valid initData string
export async function signInitData(user, botToken, authDate = Math.floor(Date.now() / 1000)) {
  const p = new URLSearchParams({ auth_date: String(authDate), query_id: "test", user: JSON.stringify(user) });
  const dcs = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  p.set("hash", hex(await hmac(await hmac("WebAppData", botToken), dcs)));
  return p.toString();
}
