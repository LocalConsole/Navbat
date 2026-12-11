// Notifications that came to the app (also kept offline).
import React, { useEffect } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { api } from "../lib/api";
import * as db from "../lib/db";
import { Card, Empty, Icon, Screen, TopBar, Txt } from "../components/ui";
import { Appear } from "../components/motion";

const ICON = { booking_new: "calendar", booking_cancelled: "x-circle", review_new: "star", review_reply: "message-square", venue_hidden: "alert-triangle", venue_restored: "check-circle", reminder: "bell" };

export default function Inbox() {
  const { T, lang, inbox, reload } = useApp();
  const c = useTheme();
  useEffect(() => {
    const unread = inbox.filter(x => !x.read).map(x => x.id);
    if (!unread.length) return;
    db.set("inbox", inbox.map(x => ({ ...x, read: 1 }))); reload();
    api("/app/inbox/read", { method: "POST", body: { ids: unread } }).catch(() => {});
  }, []);
  const fmt = ts => new Date(ts).toLocaleString(lang === "uz" ? "uz-UZ" : "ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <Screen header={<TopBar onBack={router.back} title={T.inbox} />}>
      {inbox.length ? <View style={{ gap: 8 }}>{inbox.map((x, i) => (
        <Appear key={x.id} i={i}><Card pad={14} style={{ flexDirection: "row", gap: 12 }} onPress={x.data?.venue ? () => router.push("/venue/" + x.data.venue) : undefined}>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.soft, alignItems: "center", justifyContent: "center" }}><Icon name={ICON[x.kind] || "bell"} size={18} color={c.orT} /></View>
          <View style={{ flex: 1 }}>
            <Txt w="s" size={15}>{x.title}</Txt>
            {x.body ? <Txt size={14} mu style={{ marginTop: 3, lineHeight: 20 }}>{x.body}</Txt> : null}
            <Txt size={12} mu style={{ marginTop: 6 }}>{fmt(x.ts)}</Txt>
          </View>
          {!x.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.or, marginTop: 6 }} /> : null}
        </Card></Appear>))}</View> : <Empty icon="bell" title={T.inboxNone} />}
    </Screen>
  );
}
