// Leaving the app safely. Every outside link goes through here, so a missing app (no Telegram, no mail app,
// no maps) never ends in a silent failure or a blank browser: we try the app, then the web, then copy the link.
import { Linking } from "react-native";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";

export const BOT = "navbatonline_bot";

async function tryOpen(url) {
  try { await Linking.openURL(url); return true; } catch { return false; }
}

// opens url in another app; false (and the link copied) when nothing on the phone can open it
export async function openOut(url, { toast, T } = {}) {
  if (await tryOpen(url)) return true;
  await Clipboard.setStringAsync(url.replace(/^(mailto|tel):/, "")).catch(() => {});
  toast?.(T?.noApp || "Скопировано");
  return false;
}

// Telegram: the Telegram app (tg://). Without it a t.me page is useless (it only says "open Telegram"),
// so we stay in the app: copy the link and say that Telegram is not installed.
export async function openTelegram(username = BOT, start, ctx = {}) {
  const q = start ? `&start=${encodeURIComponent(start)}` : "";
  if (await tryOpen(`tg://resolve?domain=${username}${q}`)) return true;
  const web = `https://t.me/${username}${start ? "?start=" + encodeURIComponent(start) : ""}`;
  await Clipboard.setStringAsync(start ? web : "@" + username).catch(() => {});
  ctx.toast?.(ctx.T?.noTg || "Telegram не установлен — ссылка скопирована");
  return false;
}
// a t.me link from the server → Telegram app when installed
export function openTgLink(url, ctx) {
  const m = /^https:\/\/t\.me\/([A-Za-z0-9_]+)(?:\?start=([^&]+))?/.exec(url || "");
  return m ? openTelegram(m[1], m[2] && decodeURIComponent(m[2]), ctx) : openOut(url, ctx);
}
export const openMail = (to, subject, ctx) => openOut(`mailto:${to}${subject ? "?subject=" + encodeURIComponent(subject) : ""}`, ctx);
export const openTel = (phone, ctx) => openOut("tel:" + String(phone).replace(/[^\d+]/g, ""), ctx);

// documents (terms, privacy) are shown inside the app; web pages in the app's own viewer
export const openDoc = k => router.push({ pathname: "/doc", params: { k } });
export const openWeb = (url, title) => router.push({ pathname: "/doc", params: { url, title: title || "" } });
