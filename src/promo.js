// The ready-made ad: banner + text in Russian and Uzbek + a button to the bot.
// Two ways to post it anywhere: inline mode (type @bot in any chat) and /promo (the bot sends it, you forward it).
import { tg, botUsername } from "./tg.js";

export const PROMO_TEXT = `📅 <b>Запись без звонков — прямо в Telegram</b>
📅 <b>Qo'ng'iroqsiz yozilish — to'g'ridan-to'g'ri Telegramda</b>

👤 Клиентам: выберите место, услугу и свободное время за 10 секунд. За час до визита бот напомнит.
👤 Mijozlarga: joy, xizmat va bo'sh vaqtni 10 soniyada tanlang. Tashrifdan bir soat oldin bot eslatadi.

🏪 Заведениям: подключение бесплатно, за 2 минуты. Клиенты записываются сами, а вы получаете уведомление о каждой записи.
🏪 Muassasalarga: ulanish bepul, 2 daqiqada. Mijozlar o'zlari yoziladi, siz esa har bir yozuv haqida xabar olasiz.`;

const base = env => (env.PUBLIC_URL || "").replace(/\/$/, "");
const keyboard = async env => ({ inline_keyboard: [[{ text: "📅 Открыть Navbat · Navbat'ni ochish", url: `https://t.me/${await botUsername(env)}?start=promo` }]] });

// inline mode: @navbatonline_bot in any chat → one result, the ad with the button
export async function inlineAd(env, q) {
  const kb = await keyboard(env);
  return tg(env, "answerInlineQuery", {
    inline_query_id: q.id, cache_time: 300, is_personal: false,
    results: [{
      type: "photo", id: "promo-v1",
      photo_url: base(env) + "/promo.jpg", thumbnail_url: base(env) + "/promo-thumb.jpg", photo_width: 1080, photo_height: 1350,
      title: "Navbat — реклама", description: "Баннер + текст + кнопка на бота",
      caption: PROMO_TEXT, parse_mode: "HTML", reply_markup: kb,
    }],
  }, { quiet: true });
}

// /promo: the bot sends the ad, the user forwards it (forwarded messages keep URL buttons)
export async function sendPromo(env, chatId) {
  return tg(env, "sendPhoto", { chat_id: chatId, photo: base(env) + "/promo.jpg", caption: PROMO_TEXT, parse_mode: "HTML", reply_markup: await keyboard(env) });
}
