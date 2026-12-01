// Telegram Bot API calls. TG_API can point to a fake server for local tests.
import { log } from "./log.js";

const base = env => (env.TG_API || "https://api.telegram.org") + "/bot" + env.BOT_TOKEN + "/";

// returns {ok, result, error_code, description}
export async function tg(env, method, payload = {}, opts = {}) {
  try {
    const r = await fetch(base(env) + method, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(opts.timeout || 10000),
    });
    const d = await r.json().catch(() => ({ ok: false, error_code: r.status, description: "bad json" }));
    if (!d.ok && !opts.quiet && !/message is not modified|query is too old|bot was blocked|chat not found|user is deactivated/.test(d.description || ""))
      await log(env, "warn", "tg." + method, `${d.error_code} ${d.description}`);
    return d;
  } catch (e) {
    if (!opts.quiet) await log(env, "error", "tg." + method, String(e));
    return { ok: false, error_code: 0, description: String(e) };
  }
}

// multipart upload (sendDocument): file = {field, name, bytes, type}
export async function tgFile(env, method, payload, file) {
  const body = new FormData();
  for (const [k, v] of Object.entries(payload)) if (v != null) body.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  body.append(file.field, new Blob([file.bytes], { type: file.type || "application/octet-stream" }), file.name);
  try {
    const r = await fetch(base(env) + method, { method: "POST", body, signal: AbortSignal.timeout(30000) });
    return await r.json().catch(() => ({ ok: false, error_code: r.status, description: "bad json" }));
  } catch (e) { return { ok: false, error_code: 0, description: String(e) }; }
}

export const send =(env, chat_id, text, kb, extra = {}) =>
  tg(env, "sendMessage", { chat_id, text, parse_mode: "HTML", disable_web_page_preview: true, ...(kb ? { reply_markup: kb } : {}), ...extra });
// edit the message under the pressed button; if that fails (too old, a photo), send a new one
export async function show(env, chat_id, message_id, text, kb) {
  if (message_id) {
    const r = await tg(env, "editMessageText", { chat_id, message_id, text, parse_mode: "HTML", disable_web_page_preview: true, ...(kb ? { reply_markup: kb } : {}) }, { quiet: true });
    if (r.ok || /not modified/.test(r.description || "")) return r;
  }
  return send(env, chat_id, text, kb);
}
export const answer = (env, id, text, alert = false) =>
  tg(env, "answerCallbackQuery", { callback_query_id: id, ...(text ? { text, show_alert: alert } : {}) }, { quiet: true });

// keyboards
export const ik = rows => ({ inline_keyboard: rows.filter(r => r && r.length) });
export const btn = (text, data) => ({ text, callback_data: String(data).slice(0, 64) });
export const link = (text, u) => ({ text, url: u });
export const reply = rows => ({ keyboard: rows, resize_keyboard: true, is_persistent: true });
export const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

// HTML-safe text from users
export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

let ME = null;
export async function botUsername(env) {
  if (env.BOT_USERNAME) return env.BOT_USERNAME;
  if (ME) return ME;
  const r = await tg(env, "getMe", {}, { quiet: true });
  if (r.ok) ME = r.result.username;
  return ME || "bot";
}
