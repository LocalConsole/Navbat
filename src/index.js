// Worker entry: Telegram webhook, health check, manual setup, cron.
import { handleUpdate, reminders, setupBot } from "./bot.js";
import { getMeta, setMeta, getVenue } from "./db.js";
import { tg, botUsername } from "./tg.js";
import { cardHtml, qrPng } from "./qr.js";
import { daily } from "./admin.js";
import { log } from "./log.js";
import { handleApi } from "./api.js";
import { reviewPrompts, eraseUser, sha256, nagOwners } from "./core.js";
import { trustCron } from "./trust.js";
import { localNow } from "./time.js";
import { userByRecovery, hit } from "./db.js";
import APP from "./app.html";
import PROMO from "../assets/promo.jpg";
import PROMO_THUMB from "../assets/promo-thumb.jpg";

const PAGE = (title, body) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:680px;margin:40px auto;padding:0 20px;color:#1f2937;background:#fff}h1{color:#ea580c}h2{margin-top:2em}
input,button{font:inherit;padding:10px 14px;border-radius:10px;border:1px solid #d1d5db}button{background:#ea580c;color:#fff;border:0;cursor:pointer}
@media (prefers-color-scheme:dark){body{background:#111827;color:#e5e7eb}input{background:#1f2937;color:#e5e7eb;border-color:#374151}}</style></head><body>${body}</body></html>`;

const PRIVACY = PAGE("Navbat — политика конфиденциальности", `
<h1>Navbat — политика конфиденциальности</h1>
<p>Navbat (Telegram-бот и приложение для Android) помогает записываться в заведения (барбершопы, салоны, кафе и рестораны и др.), бронировать столы и принимать записи. Редакция от 09.12.2026.</p>
<h2>Какие данные мы храним</h2>
<ul><li>в боте — Telegram ID, имя и username; в приложении — случайный номер аккаунта (без Telegram);</li>
<li>имя и номер телефона — для записи (владелец заведения звонит по нему); в приложении они обязательны при записи;</li>
<li>ваши записи и брони: заведение, услуга или стол, число гостей, дата и время; оценки, отзывы и жалобы, которые вы оставили;</li>
<li>для владельцев — данные заведения, которые вы ввели, в том числе точку на карте, логотип и столы;</li>
<li>токен push-уведомлений телефона (чтобы присылать уведомления о записях);</li>
<li>журнал сообщений боту (текст и нажатые кнопки) — 30 дней, для поддержки и исправления ошибок.</li></ul>
<p><b>Ваше местоположение</b> в приложении используется только на телефоне, чтобы показать места рядом, и на сервер не отправляется.</p>
<h2>Возраст</h2><p>Сервис предназначен для пользователей от 16 лет.</p>
<h2>Кто видит данные</h2>
<p>Ваше имя и телефон видит только владелец заведения, к которому вы записались. Оценки и отзывы видят все (с вашим именем). Мы не продаём и не передаём данные третьим лицам. Данные хранятся на серверах Cloudflare, push-уведомления доставляет Google Firebase.</p>
<h2>Удаление</h2>
<p>В приложении: «Ещё» → «Удалить все данные». В боте: команда <b>/delete_my_data</b>. Или на странице <a href="/delete">/delete</a>.
Удаляется всё: аккаунт, имя, телефон, записи, отзывы, жалобы, ваши заведения. Сразу — из базы; из резервных копий — в течение 30 дней.</p>
<hr>
<h1>Maxfiylik siyosati</h1>
<p>Navbat (Telegram-bot va Android ilovasi) muassasalarga yozilish va yozuvlarni qabul qilishga yordam beradi. Biz saqlaymiz: Telegram ID yoki ilova akkaunti raqami, ism, telefon (yozilish uchun), yozuv va stol bronlaringiz (mehmonlar soni bilan), baholar, fikrlar va shikoyatlar, muassasa egalari uchun — muassasa ma'lumotlari va xaritadagi nuqta, push-xabarlar tokeni. Joylashuvingiz faqat telefonda ishlatiladi va serverga yuborilmaydi. Xizmat 16 yoshdan katta foydalanuvchilar uchun. Ism va telefoningizni faqat siz yozilgan muassasa egasi ko'radi; baho va fikrlarni hamma ko'radi. Ma'lumotlar uchinchi shaxslarga berilmaydi.</p>
<p>O'chirish: ilovada «Yana» → «Barcha ma'lumotlarni o'chirish», botda <b>/delete_my_data</b> yoki <a href="/delete">/delete</a> sahifasida. Hammasi o'chiriladi: bazadan darhol, zaxira nusxalardan — 30 kun ichida.</p>
<hr>
<h1>Privacy policy (English)</h1>
<p>Navbat (a Telegram bot and an Android app, package uz.navbatonline.app) lets people book visits to venues such as barbershops, salons, cafes and restaurants (including table reservations), and lets venue owners accept bookings.</p>
<ul><li><b>Data we store:</b> a random account number (or your Telegram ID if you use the bot), your name and phone number (required to book, so the venue can call you), your bookings and table reservations (with the number of guests), the ratings, reviews and complaints you leave, the venue details owners enter (including a map point and a logo), and a push-notification token. Bot messages are logged for 30 days for support.</li>
<li><b>Location</b> is used only on your phone to show nearby places and is never sent to our server.</li>
<li><b>Who sees it:</b> your name and phone are visible only to the venue you booked; ratings and reviews are public with your name. We do not sell or share data with third parties. Data is stored on Cloudflare; push notifications are delivered by Google Firebase. All traffic is encrypted (HTTPS).</li>
<li><b>Age:</b> the service is for users aged 16 and over.</li>
<li><b>Deletion:</b> in the app — More → Delete all data; in the bot — /delete_my_data; or at <a href="/delete">/delete</a>. Everything is deleted immediately from the database and from backups within 30 days.</li></ul>`);

const TERMS = PAGE("Navbat — условия использования", `
<h1>Navbat — условия использования</h1>
<ul><li>Сервис бесплатный. Пользоваться можно с 16 лет.</li>
<li>Заведения сами добавляют и обновляют свои данные и отвечают за них. Navbat не оказывает услуги заведений.</li>
<li>Запрещено: выдуманные заведения, обман клиентов, оскорбительные отзывы, массовые ложные жалобы. Такие заведения и отзывы скрываются или удаляются.</li>
<li>Заведение, на которое пожаловались несколько клиентов, временно скрывается до проверки администратором.</li>
<li>Оценку можно поставить только после визита, одну на запись.</li>
<li>Бронь стола держится в пределах времени, которое указало заведение. Если планы изменились — отмените бронь, чтобы стол достался другим.</li></ul>
<hr><h1>Foydalanish shartlari</h1>
<ul><li>Xizmat bepul, 16 yoshdan.</li><li>Muassasalar o'z ma'lumotlari uchun o'zlari javob beradi.</li>
<li>Taqiqlanadi: soxta muassasalar, aldov, haqoratli fikrlar, ommaviy yolg'on shikoyatlar.</li>
<li>Bir nechta mijoz shikoyat qilgan muassasa administrator tekshiruvigacha yashiriladi.</li><li>Baho faqat tashrifdan keyin, har bir yozuvga bitta.</li><li>Stol broni muassasa ko'rsatgan vaqt ichida saqlanadi. Rejalar o'zgarsa — bronni bekor qiling.</li></ul>`);

const DELETE_PAGE = msg => PAGE("Navbat — удалить данные", `
<h1>Удалить все данные / Barcha ma'lumotlarni o'chirish</h1>
${msg ? `<p><b>${msg}</b></p>` : ""}
<p><b>В приложении:</b> «Ещё» → «Удалить все данные». <b>В боте:</b> отправьте <b>/delete_my_data</b>.</p>
<p>Если приложения уже нет, введите код восстановления (его показывает приложение: «Ещё» → «Код восстановления»):</p>
<form method="post" action="/delete"><input name="code" placeholder="XXXX-XXXX-XXXX" autocomplete="off" required>
<label style="display:block;margin:12px 0"><input type="checkbox" name="sure" value="1" required> Удалить всё навсегда / Hammasini butunlay o'chirish</label>
<button>Удалить / O'chirish</button></form>
<p>Удаляется всё: аккаунт, имя, телефон, записи, отзывы, жалобы, заведения. Из резервных копий — в течение 30 дней.</p>`);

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
    if (url.pathname === "/terms") return new Response(TERMS, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    if (url.pathname === "/healthz") return new Response("ok");
    if (url.pathname === "/delete") {
      const html = (s, st = 200) => new Response(DELETE_PAGE(s), { status: st, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
      if (req.method !== "POST") return html("");
      if ((await hit(env, "del:" + (req.headers.get("CF-Connecting-IP") || "local"), 3600000)) > 10) return html("Слишком много попыток, попробуйте через час.", 429);
      const f = await req.formData().catch(() => null);
      const code = String(f?.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const u = code.length === 12 && f?.get("sure") ? await userByRecovery(env, await sha256(code)) : null;
      if (!u) return html("Код не найден. / Kod topilmadi.", 404);
      await eraseUser(env, u.id);
      return html("✅ Все данные удалены. / Barcha ma'lumotlar o'chirildi.");
    }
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
      await reviewPrompts(env);
      await trustCron(env);
      // once a day after 10:00 (Tashkent): owners without a point / a category get a reminder
      const now = localNow(+(env.DEFAULT_TZ ?? 300) || 0);
      if (now.min >= 600 && (await getMeta(env, "last_nag")) !== now.date) { await setMeta(env, "last_nag", now.date); await nagOwners(env); }
      // keeps the Render relay awake (it proxies the app to this Worker where *.workers.dev is blocked)
      if (env.RELAY_URL) ctx.waitUntil(fetch(env.RELAY_URL.replace(/\/$/, "") + "/healthz", { signal: AbortSignal.timeout(20000) }).catch(() => {}));
      if (env.BOT_TOKEN) await daily(env);
    } catch (e) {
      await log(env, "error", "cron", (e && e.stack) || String(e));
    }
  },
};
