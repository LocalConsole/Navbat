// Errors go to the logs table and (at most once a minute per place) to ADMIN_IDS in Telegram.
const LAST = new Map();

export async function log(env, level, place, msg) {
  console.log(`[${level}] ${place}: ${msg}`);
  try {
    await env.DB.prepare("INSERT INTO logs(ts, level, place, msg) VALUES (?, ?, ?, ?)").bind(Date.now(), level, place, String(msg).slice(0, 2000)).run();
    if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM logs WHERE ts < ?").bind(Date.now() - 14 * 86400000).run();
  } catch {}
  if (level !== "error" || !env.ADMIN_IDS || !env.BOT_TOKEN) return;
  if (Date.now() - (LAST.get(place) || 0) < 60000) return;
  LAST.set(place, Date.now());
  for (const id of String(env.ADMIN_IDS).split(",").map(s => s.trim()).filter(Boolean)) {
    try {
      await fetch((env.TG_API || "https://api.telegram.org") + "/bot" + env.BOT_TOKEN + "/sendMessage", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: id, text: `⚠️ ${place}\n${String(msg).slice(0, 3000)}` }), signal: AbortSignal.timeout(5000),
      });
    } catch {}
  }
}
