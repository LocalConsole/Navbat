// A venue: info, hours, map, services (→ booking), reviews, complaint.
import React, { useEffect, useState } from "react";
import { Share, View } from "react-native";
import { openOut, openTel } from "../../lib/links";
import { router, useLocalSearchParams } from "expo-router";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { api } from "../../lib/api";
import * as db from "../../lib/db";
import { WD } from "../../lib/i18n";
import { catName, subNames } from "../../lib/cats";
import { CatIcon } from "../../components/ui";
import { dur, hm, money, wdOf, todayLocal } from "../../lib/fmt";
import { Avatar, Badge, Btn, Card, Empty, H1, Icon, Label, Press, Screen, Sheet, Stars, TopBar, Txt, Star } from "../../components/ui";
import { Appear, Pop } from "../../components/motion";
import MapView from "../../components/MapView";

export const mapLink = v => v.lat != null ? `https://yandex.uz/maps/?pt=${v.lng},${v.lat}&z=17&l=map&rtext=~${v.lat},${v.lng}` : "https://yandex.uz/maps/?text=" + encodeURIComponent([v.city, v.address].filter(Boolean).join(", "));

export default function Venue() {
  const { id } = useLocalSearchParams();
  const { T, lang, catalog, owner, act, toast } = useApp(); const { allCats } = useApp();
  const c = useTheme();
  const [v, setV] = useState(catalog[id] || null);
  const [reviews, setReviews] = useState(() => db.get("rev:" + id, null));
  const [sheet, setSheet] = useState(false);
  const mine = owner.some(o => o.venue.id === +id);

  useEffect(() => {
    api("/venues/" + id).then(r => setV(r.venue)).catch(() => {});
    api(`/venues/${id}/reviews`).then(r => { setReviews(r.reviews); db.set("rev:" + id, r.reviews); }).catch(() => {});
  }, [id]);

  if (!v) return <Screen header={<TopBar onBack={router.back} />}><Empty icon="map-pin" title={T.none} /></Screen>;
  const today = wdOf(todayLocal(v.tz));
  const order = [1, 2, 3, 4, 5, 6, 0];
  const complain = async reason => {
    setSheet(false);
    try { await act("POST", `/venues/${v.id}/complaint`, { reason }); toast(T.complained); }
    catch (e) { toast(e.code === "exists" ? (lang === "uz" ? "Siz allaqachon shikoyat qilgansiz" : "Вы уже жаловались на это место") : e.code === "limit" ? T.err : T.err); }
  };
  const share = () => Share.share({ message: `${v.name} — ${lang === "uz" ? "onlayn yozilish" : "запись онлайн"}: https://t.me/navbatonline_bot?start=v${v.id}` });

  return (
    <Screen bottom={40} header={<TopBar onBack={router.back} right={<Press onPress={share} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name="share-2" size={21} /></Press>} />}>
      <View style={{ flexDirection: "row", gap: 16, alignItems: "center", marginTop: 4 }}>
        <Pop from={0.8}><Avatar v={v} size={76} /></Pop>
        <Appear delay={60} style={{ flex: 1 }}>
          <H1 style={{ fontSize: 23, lineHeight: 28 }} numberOfLines={4}>{v.name}</H1>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
            <CatIcon k={v.category} size={24} icon={14} /><Txt w="s" size={14} color={c.ink}>{catName(lang, v.category, allCats)}</Txt>
            {v.ratingN ? <><Txt mu>·</Txt><Star size={15} /><Txt w="b" size={14} color={c.ink}>{v.rating.toFixed(1)}</Txt><Txt size={14} mu>({T.reviewsN(v.ratingN)})</Txt></> : null}
          </View>
        </Appear>
      </View>
      {subNames(lang, v.category, v.subs, allCats).length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 14 }}>
        {subNames(lang, v.category, v.subs, allCats).map(n => <View key={n} style={{ backgroundColor: c.card2, borderRadius: 99, paddingHorizontal: 11, paddingVertical: 6, borderWidth: 1, borderColor: c.line }}><Txt w="m" size={13}>{n}</Txt></View>)}
      </View> : null}
      {v.description ? <Txt size={15.5} style={{ marginTop: 16, lineHeight: 23 }}>{v.description}</Txt> : null}

      <Appear delay={140}><Card style={{ marginTop: 18, gap: 2 }} pad={6}>
        {v.address || v.city ? <InfoRow icon="map-pin" text={[v.city, v.address].filter(Boolean).join(", ")} action={T.route} onPress={() => openOut(mapLink(v), { toast, T })} /> : null}
        {v.phone ? <InfoRow icon="phone" text={v.phone} action={T.call} onPress={() => openTel(v.phone, { toast, T })} /> : null}
        <View style={{ flexDirection: "row", gap: 14, padding: 12 }}>
          <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.soft, alignItems: "center", justifyContent: "center" }}><Icon name="clock" size={17} color={c.orT} /></View>
          <View style={{ flex: 1, gap: 4 }}>
            {order.map(d => (
              <View key={d} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Txt size={14.5} w={d === today ? "b" : "r"} color={d === today ? c.orT : c.mu}>{WD[lang][d]}</Txt>
                <Txt size={14.5} w={d === today ? "b" : "r"} color={d === today ? c.orT : v.week[d] ? c.ink : c.mu}>{v.week[d] ? `${hm(v.week[d][0])}–${hm(v.week[d][1] === 1440 ? 1439 : v.week[d][1])}` : T.off}</Txt>
              </View>
            ))}
          </View>
        </View>
      </Card></Appear>
      {v.lat != null ? <View style={{ marginTop: 12 }}><MapView height={200} points={[{ id: v.id, lat: v.lat, lng: v.lng }]} center={[v.lat, v.lng]} zoom={15} autoMe /></View> : null}

      <Label>{v.tables?.length ? T.tableBook : T.services}</Label>
      {v.tables?.length ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10, marginLeft: 2 }}><Icon name="users" size={15} color={c.mu} /><Txt size={14} mu>{T.tablesInfo(v.tables.length, Math.max(...v.tables))}</Txt></View> : null}
      {v.onCheck ? <Card><Txt mu>{T.onCheck}</Txt></Card> : !v.active ? <Card><Txt mu>{T.paused}</Txt></Card> : (
        <View style={{ gap: 8 }}>
          {v.services.map((s, i) => (
            <Appear key={s.id} i={i} delay={200}><Card pad={15} onPress={() => router.push({ pathname: "/book", params: { v: v.id, s: s.id } })} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ flex: 1 }}><Txt w="s" size={16}>{s.name}</Txt><Txt size={13.5} mu style={{ marginTop: 2 }}>{dur(s.duration, T)}</Txt></View>
              <Txt w="b" size={15.5}>{money(s.price, T)}</Txt>
              <View style={{ width: 32, height: 32, borderRadius: 11, backgroundColor: c.or, alignItems: "center", justifyContent: "center" }}><Icon name="plus" size={18} color={c.onOr} /></View>
            </Card></Appear>
          ))}
        </View>
      )}

      <Label>{T.reviews}</Label>
      {reviews?.length ? <View style={{ gap: 8 }}>{reviews.slice(0, 20).map(r => (
        <Card key={r.id} pad={14}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Txt w="s" size={15}>{r.name}</Txt><Stars value={r.stars} size={14} /></View>
          {r.text ? <Txt size={14.5} style={{ marginTop: 6, lineHeight: 21 }}>{r.text}</Txt> : null}
          {r.reply ? <View style={{ backgroundColor: c.soft, borderRadius: 12, padding: 10, marginTop: 10 }}><Txt w="s" size={12} color={c.oink}>{T.ownerReply}</Txt><Txt size={14} style={{ marginTop: 2 }}>{r.reply}</Txt></View> : null}
        </Card>))}</View>
        : <Txt mu size={14.5} style={{ marginLeft: 2 }}>{T.noReviews}</Txt>}

      {!mine ? <Btn title={T.complain} kind="mu" small icon="flag" onPress={() => setSheet(true)} style={{ marginTop: 24 }} /> : <View style={{ marginTop: 16 }}><Badge title={lang === "uz" ? "Sizning muassasangiz" : "Ваше заведение"} /></View>}
      <Sheet visible={sheet} onClose={() => setSheet(false)} title={T.complainQ}>
        <View style={{ gap: 8 }}>{Object.entries(T.reasons).map(([k, t]) => <Btn key={k} title={t} kind="line" onPress={() => complain(k)} />)}</View>
      </Sheet>
    </Screen>
  );
}

function InfoRow({ icon, text, action, onPress }) {
  const c = useTheme();
  return (
    <Press onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 12 }}>
      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.soft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={17} color={c.orT} /></View>
      <Txt size={15} style={{ flex: 1 }}>{text}</Txt>
      <Txt w="s" size={13.5} color={c.orT}>{action}</Txt>
    </Press>
  );
}
