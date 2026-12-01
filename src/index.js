// Worker entry: Telegram webhook, health check, manual setup, cron.
import { handleUpdate, reminders, setupBot } from "./bot.js";
import { getMeta, setMeta, getVenue } from "./db.js";
import { tg, botUsername } from "./tg.js";
import { cardHtml, qrPng } from "./qr.js";
import { daily } from "./admin.js";
import { log } from "./log.js";
import { handleApi } from "./api.js";
import APP from "./app.html";
import PROMO from "../assets/promo.jpg";
import PROMO_THUMB from "../assets/promo-thumb.jpg";

const PRIVACY = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Navbat — политика конфиденциальности</title>
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:680px;margin:40px auto;padding:0 20px;color:#1f2937}h1{color:#ea580c}h2{margin-top:2em}</style></head><body>
<h1>Navbat — политика конфиденциальности</h1>
<p>Бот Navbat помогает записываться в заведения (барбершопы, салоны и др.) и принимать записи.</p>
<h2>Какие данные мы храним</h2>
<ul><li>Telegram ID, имя и username — чтобы показывать ваши записи и присылать уведомления;</li>
<li>номер телефона — только если вы сами его отправили;</li>
<li>ваши записи: заведение, услуга, дата и время;</li>
<li>для владельцев — данные заведения, которые вы ввели;</li>
<li>журнал сообщений боту (текст и нажатые кнопки) — 30 дней, для поддержки и исправления ошибок.</li></ul>
<h2>Кто видит данные</h2>
<p>Ваше имя, username и телефон видит только владелец заведения, к которому вы записались. Мы не продаём и не передаём данные третьим лицам. Данные хранятся на серверах Cloudflare.</p>
<h2>Удаление</h2>
<p>Отправьте боту команду <b>/delete_my_data</b> — ваши активные записи отменятся, имя и телефон будут удалены.</p>
<hr>
<h1>Maxfiylik siyosati</h1>
<p>Navbat boti muassasalarga yozilish va yozuvlarni qabul qilishga yordam beradi. Biz Telegram ID, ism, username, siz yuborgan telefon raqami va yozuvlaringizni saqlaymiz. Ularni faqat siz yozilgan muassasa egasi ko'radi. Ma'lumotlar uchinchi shaxslarga berilmaydi. O'chirish uchun botga <b>/delete_my_data</b> buyrug'ini yuboring.</p>
</body></html>`;

const json = (d, status = 200) => new Response(JSON.stringify(d, null, 2), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

async function hash(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join("");
}

// Connects the webhook by itself as soon as BOT_TOKEN is added (and again if the token or URL changes).
async function ensureWebhook(env, origin) {
  if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET || !origin) return null;
  const url = origin.replace(/\/$/, "") + "/tg";
  const key = await hash(env.BOT_TOKEN + "|" + url + "|" + env.WEBHOOK_SECRET);
  if ((await getMeta(env, "webhook")) === key) return "ok";
  const r = await setupBot(env, url);
  if (r.webhook?.ok) { await setMeta(env, "webhook", key); await log(env, "info", "webhook", "connected " + url); return "connected"; }
  await log(env, "warn", "webhook", JSON.stringify(r.webhook));
  return "failed";
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/tg") {
      if (!env.WEBHOOK_SECRET || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
      let upd;
      try { upd = await req.json(); } catch { return new Response("bad json", { status: 400 }); }
      // answer Telegram at once; the work continues in the background (no retries of slow updates)
      ctx.waitUntil(handleUpdate(env, upd).catch(e => log(env, "error", "update", String(e))));
      return new Response("ok");
    }
    if (url.pathname.startsWith("/api/")) {
      try { return await handleApi(req, env, ctx); }
      catch (e) { await log(env, "error", "api " + url.pathname, (e && e.stack) || String(e)); return json({ ok: false, error: "server" }, 500); }
    }
    if (url.pathname === "/promo.jpg" || url.pathname === "/promo-thumb.jpg")
      return new Response(url.pathname === "/promo.jpg" ? PROMO : PROMO_THUMB, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
    if (url.pathname === "/app" || url.pathname === "/app/") return new Response(APP, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
    if (url.pathname === "/") {
      const hook = await ensureWebhook(env, url.origin).catch(e => "error: " + e);
      return json({ ok: true, bot: "navbat", token: !!env.BOT_TOKEN, webhook: hook });
    }
    // printable QR card, the QR as PNG, and the venue logo (proxied from Telegram: the bot token never leaves the server)
    let m = url.pathname.match(/^\/(card|qr|logo)\/(\d+)(?:\.png)?$/);
    if (m && req.method === "GET") {
      const v = await getVenue(env, +m[2]);
      if (!v) return new Response("not found", { status: 404 });
      const link = `https://t.me/${await botUsername(env)}?start=v${v.id}`;
      if (m[1] === "card") return new Response(cardHtml(v, link, url.searchParams.get("l"), !!v.photo), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
      if (m[1] === "qr") return new Response(await qrPng(link), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
      if (!v.photo || !env.BOT_TOKEN) return new Response("no logo", { status: 404 });
      const f = await tg(env, "getFile", { file_id: v.photo }, { quiet: true });
      if (!f.ok) return new Response("no logo", { status: 404 });
      const img = await fetch(`${env.TG_API || "https://api.telegram.org"}/file/bot${env.BOT_TOKEN}/${f.result.file_path}`);
      return new Response(img.body, { status: img.status, headers: { "Content-Type": img.headers.get("Content-Type") || "image/jpeg", "Cache-Control": "public, max-age=3600" } });
    }
    if (url.pathname === "/privacy") return new Response(PRIVACY, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    if (url.pathname === "/setup") {
      if (!env.WEBHOOK_SECRET || url.searchParams.get("key") !== env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
      return json(await setupBot(env, url.origin + "/tg"));
    }
    return new Response("not found", { status: 404 });
  },

  async scheduled(event, env, ctx) {
    try {
      if (env.PUBLIC_URL) await ensureWebhook(env, env.PUBLIC_URL);
      if (env.BOT_TOKEN) await reminders(env);
      if (env.BOT_TOKEN) await daily(env);
    } catch (e) {
      await log(env, "error", "cron", (e && e.stack) || String(e));
    }
  },
};
