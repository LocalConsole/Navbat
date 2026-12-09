// Local notifications: the reminder an hour before a visit (works offline), and inbox items while push is not set up.
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { TX } from "./i18n";
import { fmtMin } from "./time";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function setupChannel() {
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", { name: "Navbat", importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200], lightColor: "#EA580C" });
}
export async function askPermission() {
  try {
    await setupChannel();
    const s = await Notifications.getPermissionsAsync();
    if (s.granted) return true;
    if (!s.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch { return false; }
}
export async function pushToken() {
  try { const t = await Notifications.getDevicePushTokenAsync(); return t?.data || null; } catch { return null; }   // no Firebase in this build → no push, local only
}

// reschedule reminders for all upcoming active bookings (1 hour before)
export async function syncReminders(list, lang) {
  try {
    const T = TX[lang] || TX.ru;
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const want = new Map();
    for (const b of list) {
      const at = b.startsAt - 3600000;
      if (b.status === "active" && at > Date.now() + 60000) want.set("r" + b.id, { b, at });
    }
    for (const n of all) if (n.identifier.startsWith("r") && !want.has(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    const have = new Set(all.map(n => n.identifier));
    for (const [id, { b, at }] of want) {
      if (have.has(id)) continue;
      await Notifications.scheduleNotificationAsync({ identifier: id,
        content: { title: T.notifTitle, body: T.notifBody(b.venue, b.service, fmtMin(b.start)), data: { url: "/my" } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: "default" } });
    }
  } catch {}
}
export async function showNow(title, body, data = {}) {
  try { await Notifications.scheduleNotificationAsync({ content: { title, body, data }, trigger: null }); } catch {}
}
