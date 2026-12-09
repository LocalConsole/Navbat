// Private admin chat: the owner adds the bot to a group → that group gets
// events (new venue, new booking), a daily report at 09:00 and the whole database as a JSON file.
// Commands there (only from ADMIN_IDS): /stats, /backup, /bind.
import { tg, tgFile, send, esc, botUsername } from "./tg.js";
import * as db from "./db.js";
import { localNow, addDays, startsAt, fmtMin, fmtDate } from "./time.js";
import { log } from "./log.js";

const tzOf = env => +(env.DEFAULT_TZ ?? 300) || 0;
export const isAdmin = (env, uid) => String(env.ADMIN_IDS || "").split(",").map(s => s.trim()).includes(String(uid));
const adminChat = async env => { const v = await db.getMeta(env, "admin_chat"); return v ? Number(v) : null; };

// send to the admin chat; follows a group → supergroup migration.
// uid: the message mentions this user → it is deleted when the user deletes their data. kb: buttons (moderation).
export async function toAdmin(env, text, { uid = null, kb = null } = {}) {
  const chat = await adminChat(env);
  if (!chat) return null;
  const body = { text, parse_mode: "HTML", disable_web_page_preview: true, ...(kb ? { reply_markup: kb } : {}) };
  let r = await tg(env, "sendMessage", { chat_id: chat, ...body }, { quiet: true });
  const moved = r.parameters?.migrate_to_chat_id;
  if (moved) { await db.setMeta(env, "admin_chat", moved); r = await tg(env, "sendMessage", { chat_id: moved, ...body }, { quiet: true }); }
  if (r.ok && uid) await db.addAdminMsg(env, r.result.chat?.id ?? (moved || chat), r.result.message_id, uid).catch(() => {});
  return r.ok ? r.result : null;
}

export const userRef = (name, username, uid) => `<a href="tg://user?id=${uid}">${esc(name || "—")}</a>` + (username ? ` @${esc(username)}` : "");

// a message from a group or supergroup
export async function groupMessage(env, m) {
  const chat = m.chat.id, from = m.from;
  // the group became a supergroup: its id changes
  if (m.migrate_to_chat_id && String(await adminChat(env)) === String(chat)) {
    await db.setMeta(env, "admin_chat", m.migrate_to_chat_id);
    return;
  }
  if (!isAdmin(env, from?.id)) return;   // only the owner controls the bot in groups
  // the owner created a group with the bot in it, or added the bot to a group
  const me = await botUsername(env);
  const added = m.group_chat_created || m.supergroup_chat_created || (m.new_chat_members || []).some(u => u.is_bot && u.username === me);
  const cmd = (m.text || "").split(/[\s@]/)[0];
  if (added || cmd === "/bind") {
    await db.setMeta(env, "admin_chat", chat);
    return send(env, chat, "✅ <b>Этот чат подключён к Navbat.</b>\n\nСюда будут приходить:\n🏪 новые заведения\n📅 новые записи\n📊 каждый день в 09:00 — отчёт и вся база данных файлом\n\nКоманды: /stats — статистика сейчас, /backup — база прямо сейчас.");
  }
  if (String(await adminChat(env)) !== String(chat)) return;
  if (cmd === "/stats") return send(env, chat, await reportText(env));
  if (cmd === "/backup") return sendBackup(env, chat);
}

async function reportText(env) {
  const tz = tzOf(env), today = localNow(tz).date;
  const since = startsAt(today, 0, tz);   // since local midnight
  const s = await db.stats(env, since);
  const day = await db.stats(env, Date.now() - 86400000);
  return `📊 <b>Navbat — статистика</b> (${fmtDate(today)}, ${fmtMin(localNow(tz).min)})\n\n` +
    `👤 Пользователей: <b>${s.users}</b> (+${day.usersNew} за сутки)\n` +
    `🏪 Заведений: <b>${s.venues}</b>, принимают записи: <b>${s.venuesActive}</b> (+${day.venuesNew} за сутки)\n` +
    `📅 Записей за сутки: <b>${day.bookingsNew}</b>, отмен: ${day.cancelled}\n` +
    `⏳ Предстоящих записей: <b>${s.upcoming}</b>\n` +
    `💬 Сообщений боту за сутки: ${day.messages}`;
}

async function sendBackup(env, chat) {
  const data = await db.exportAll(env);
  const today = localNow(tzOf(env)).date;
  const json = JSON.stringify({ exported_at: new Date().toISOString(), ...data }, null, 1);
  const caption = `💾 База Navbat на ${fmtDate(today)}\n` + Object.entries(data).map(([k, v]) => `${k}: ${v.length}`).join(" · ");
  let r = await tgFile(env, "sendDocument", { chat_id: chat, caption }, { field: "document", name: `navbat-backup-${today}.json`, bytes: new TextEncoder().encode(json), type: "application/json" });
  const moved = r.parameters?.migrate_to_chat_id;
  if (moved) {
    await db.setMeta(env, "admin_chat", moved);
    r = await tgFile(env, "sendDocument", { chat_id: moved, caption }, { field: "document", name: `navbat-backup-${today}.json`, bytes: new TextEncoder().encode(json), type: "application/json" });
  }
  if (!r.ok) await log(env, "error", "backup", `${r.error_code} ${r.description}`);
  else await db.addAdminMsg(env, r.result.chat?.id ?? chat, r.result.message_id, 0).catch(() => {});   // deleted after 30 days
  return r;
}

// cron: once a day at 09:00 local time → report + backup; also prunes the message journal
export async function daily(env) {
  const tz = tzOf(env), now = localNow(tz);
  if (now.min < 9 * 60) return;
  if ((await db.getMeta(env, "last_report")) === now.date) return;
  await db.setMeta(env, "last_report", now.date);   // first mark: a failure must not spam every 5 minutes
  await db.pruneMessages(env);
  await db.pruneApp(env);
  await purgeBackups(env);
  const chat = await adminChat(env);
  if (!chat) return;
  await toAdmin(env, await reportText(env));
  await sendBackup(env, await adminChat(env));
}

// backups older than 30 days leave the admin chat (the bot must be an admin of the group with "delete messages")
async function purgeBackups(env) {
  for (const m of await db.oldBackups(env, Date.now() - 30 * 86400000)) {
    await tg(env, "deleteMessage", { chat_id: m.chat, message_id: m.msg_id }, { quiet: true });
    await db.delAdminMsg(env, m.chat, m.msg_id);
  }
}

// a user deleted their data: messages about them leave the admin chat too
export async function eraseAdminTraces(env, uid) {
  for (const m of await db.adminMsgsOf(env, uid)) {
    await tg(env, "deleteMessage", { chat_id: m.chat, message_id: m.msg_id }, { quiet: true });
    await db.delAdminMsg(env, m.chat, m.msg_id);
  }
}
