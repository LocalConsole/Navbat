// Android app accounts without Telegram: the app gets a random session token on first launch.
// Only its SHA-256 is stored. A recovery code moves the account to a new phone; "link with Telegram" joins it to the bot account.
import * as db from "./db.js";
import { randomCode, sha256 } from "./core.js";
import { botUsername } from "./tg.js";
import { toAdmin } from "./admin.js";

export const POLICY_VERSION = "2026-12";
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const fail = (status, error) => json({ ok: false, error }, status);
const ipOf = req => req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0].trim() || "local";

const userOut = u => ({ id: u.id, name: u.name === "—" ? "" : u.name, phone: u.phone || null, lang: u.lang || "ru", telegram: u.id > 0, consent: u.consent || null });

async function newSession(env, uid, ver) {
  const token = "nv_" + randomCode(40);
  await db.addSession(env, await sha256(token), uid, ver);
  return token;
}

// routes that work without a session → Response, or null
export async function appPublic(req, env, p, M) {
  if (!p.startsWith("/app/")) return null;
  const ver = req.headers.get("X-App-Version") || null;
  if (p === "/app/config" && M === "GET")
    return json({ ok: true, minVersion: env.APP_MIN_VERSION || "1.0.0", policy: POLICY_VERSION, play: env.PLAY_URL || null,
      bot: await botUsername(env), base: (env.PUBLIC_URL || new URL(req.url).origin).replace(/\/$/, "") });
  if (p === "/app/register" && M === "POST") {
    const b = await req.json().catch(() => ({}));
    if (b.age16 !== true || !b.consent) return fail(400, "consent");
    if ((await db.hit(env, "reg:" + ipOf(req), 3600000)) > 30) return fail(429, "limit");
    const u = await db.createAppUser(env, { lang: b.lang === "uz" ? "uz" : "ru", consent: String(b.consent).slice(0, 20), age16: true });
    return json({ ok: true, token: await newSession(env, u.id, ver), user: userOut(u) });
  }
  if (p === "/app/recover" && M === "POST") {
    const b = await req.json().catch(() => ({}));
    if ((await db.hit(env, "rec:" + ipOf(req), 3600000)) > 10) return fail(429, "limit");
    const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 12) return fail(400, "code");
    const u = await db.userByRecovery(env, await sha256(code));
    if (!u) return fail(404, "code");
    await toAdmin(env, `🔑 Вход по коду восстановления: #${u.id}`, { uid: u.id });
    return json({ ok: true, token: await newSession(env, u.id, ver), user: userOut(u) });
  }
  return null;
}

// Authorization: Bearer <token> → user row (or null)
export async function appSession(env, token, ver) {
  if (!/^nv_[A-Z0-9]{40}$/.test(token || "")) return null;
  const hash = await sha256(token);
  const u = await db.sessionUser(env, hash);
  if (!u) return null;
  if (!u.s_seen || Date.now() - u.s_seen > 86400000 || (ver && ver !== u.s_ver)) await db.touchSession(env, hash, ver);   // ≤ 1 write a day
  return u;
}
