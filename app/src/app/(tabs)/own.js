// Owner tab: pitch + "add a venue", or the list of own venues.
import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { CAT_NAMES } from "../../lib/i18n";
import { todayLocal } from "../../lib/fmt";
import { Avatar, Badge, Btn, Card, H1, Icon, OfflineBar, Screen, Txt } from "../../components/ui";
import { Appear } from "../../components/motion";

export default function Own() {
  const { T, lang, owner } = useApp();
  const c = useTheme();
  if (!owner.length) return (
    <Screen bottom={120}>
      <H1 style={{ marginTop: 8, marginBottom: 18 }}>{T.tOwn}</H1>
      <Appear><View style={{ backgroundColor: c.or, borderRadius: 28, padding: 22, overflow: "hidden" }}>
        <View style={{ position: "absolute", right: -40, top: -40, width: 180, height: 180, borderRadius: 90, backgroundColor: "rgba(255,255,255,0.12)" }} />
        <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center", marginBottom: 18 }}><Icon name="home" size={24} color="#fff" /></View>
        <Txt w="x" size={25} color="#fff" style={{ lineHeight: 31 }}>{T.ownPitch}</Txt>
        <View style={{ gap: 10, marginTop: 18 }}>
          {[T.ownL1, T.ownL2, T.ownL3].map((x, i) => <Appear key={i} i={i} delay={180} style={{ flexDirection: "row", gap: 10, alignItems: "center" }}><Icon name="check-circle" size={18} color="#fff" /><Txt w="m" size={15} color="#fff">{x}</Txt></Appear>)}
        </View>
        <Btn title={T.addVenue} icon="plus" kind="line" onPress={() => router.push("/owner/new")} style={{ marginTop: 22, backgroundColor: "#fff", borderWidth: 0 }} />
      </View></Appear>
    </Screen>
  );
  return (
    <Screen bottom={120}>
      <H1 style={{ marginTop: 8, marginBottom: 16 }}>{T.myVenues}</H1>
      <OfflineBar />
      <View style={{ gap: 10 }}>
        {owner.map(({ venue: v, bookings }, i) => {
          const today = todayLocal(v.tz);
          const n = bookings.filter(b => b.date === today && b.status === "active").length;
          return (
            <Appear key={v.id} i={i}><Card pad={14} onPress={() => router.push("/owner/" + v.id)} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <Avatar v={v} />
              <View style={{ flex: 1 }}>
                <Txt w="s" size={16.5} lines={1}>{v.name}</Txt>
                <Txt size={13.5} mu>{CAT_NAMES[lang][v.category]}{v.ratingN ? `  ·  ${v.rating.toFixed(1)} / 5` : ""}</Txt>
                <View style={{ marginTop: 6 }}><Badge title={v.onCheck ? T.onCheck.split(" — ")[0] : v.active ? T.accepting : T.pausedS} kind={v.onCheck ? "bad" : v.active ? "ok" : "mu"} /></View>
              </View>
              <View style={{ alignItems: "center" }}><Txt w="x" size={24} color={n ? c.or : c.mu}>{n}</Txt><Txt size={11.5} mu>{T.today.toLowerCase()}</Txt></View>
            </Card></Appear>
          );
        })}
      </View>
      {owner.length < 5 ? <Btn title={T.addMore} icon="plus" kind="line" onPress={() => router.push("/owner/new")} style={{ marginTop: 14 }} /> : null}
    </Screen>
  );
}
