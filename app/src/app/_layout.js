import "../lib/background";
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Stack, router } from "expo-router";
import { useReduced } from "../components/motion";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts, Onest_400Regular, Onest_500Medium, Onest_600SemiBold, Onest_700Bold, Onest_800ExtraBold } from "@expo-google-fonts/onest";
import { AppProvider, useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { Toast } from "../components/ui";
import Onboarding from "../components/Onboarding";
import { askPermission, pushToken } from "../lib/remind";
import { registerBackground } from "../lib/background";
import { api } from "../lib/api";
import * as db from "../lib/db";

SplashScreen.preventAutoHideAsync().catch(() => {});

function Root() {
  const { ready, authed } = useApp();
  const c = useTheme();
  const reduced = useReduced();
  useEffect(() => { SystemUI.setBackgroundColorAsync(c.bg).catch(() => {}); }, [c.bg]);
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  // after sign-in: notifications permission, push token (if this build has Firebase), background sync
  useEffect(() => {
    if (!authed) return;
    (async () => {
      await registerBackground();
      if (!(await askPermission())) return;
      const t = await pushToken();
      if (t) { await api("/app/push-token", { method: "POST", body: { token: t } }).then(() => db.set("pushOk", true)).catch(() => {}); }
    })();
  }, [authed]);
  // a tap on a notification opens the right screen
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(r => { const u = r.notification.request.content.data?.url; if (u) setTimeout(() => router.push(u), 300); });
    return () => sub.remove();
  }, []);
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={c.dark ? "light" : "dark"} />
      {authed ? <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: reduced ? "fade" : "slide_from_right", animationDuration: 280 }} /> : <Onboarding />}
      <Toast />
    </View>
  );
}

export default function Layout() {
  const [fonts] = useFonts({ Onest_400Regular, Onest_500Medium, Onest_600SemiBold, Onest_700Bold, Onest_800ExtraBold });
  if (!fonts) return null;
  return <SafeAreaProvider><AppProvider><Root /></AppProvider></SafeAreaProvider>;
}
