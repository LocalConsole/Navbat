// One way to tell a user something: inbox (the app syncs it) + Telegram chat (Telegram users) + push (app installs).
// Telegram ids are positive; app-only users are negative and have no chat.
import * as db from "./db.js";
import { send } from "./tg.js";
import { pushTo } from "./fcm.js";
import { log } from "./log.js";

// Telegram HTML → plain text for push / inbox
export const plain = s => String(s ?? "").replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").trim();

export function titleBody(html) {
  const lines = plain(html).split("\n").map(s => s.trim()).filter(Boolean);
  return { title: lines[0] || "Navbat", body: lines.slice(1).join("\n") || lines[0] || "" };
}

// kind: booking_new | booking_cancelled | reminder | review_ask | review_new | venue_hidden | … ; data goes to the app as is
export async function notify(env, uid, { kind, text, kb, data = {}, telegram = true, push = true, inbox = true }) {
  if (!uid) return;
  const { title, body } = titleBody(text);
  try {
    if (inbox) await db.addInbox(env, uid, kind, title, body, data);
    if (telegram && uid > 0) await send(env, uid, text, kb);
    if (push) {
      const tokens = (await db.pushTokens(env, uid)).map(r => r.token);
      if (tokens.length) for (const dead of await pushTo(env, tokens, { title, body, data: { kind, ...data } })) await db.delPush(env, dead);
    }
  } catch (e) { await log(env, "error", "notify." + kind, (e && e.stack) || String(e)); }
}

// how a client is shown to an owner: Telegram users as a link, app users by name + phone
export const who = (esc, name, username, phone, uid) => uid > 0
  ? `<a href="tg://user?id=${uid}">${esc(name || "—")}</a>` + (username ? ` @${esc(username)}` : "") + (phone ? ` · ${esc(phone)}` : "")
  : `${esc(name || "—")}` + (phone ? ` · ${esc(phone)}` : "") + " · 📱";
