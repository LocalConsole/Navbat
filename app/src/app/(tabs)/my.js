// My bookings: upcoming (with the ones waiting for internet), history, rating after a visit.
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { dayLong, hm, todayLocal } from "../../lib/fmt";
import { Badge, Btn, Card, Empty, Field, H1, Icon, Label, OfflineBar, Pill, Screen, Sheet, Stars, Txt, haptic, Tear , TAB_SPACE } from "../../components/ui";
import { Appear } from "../../components/motion";
import { scoreCol } from "../../components/Trust";
import { endOf } from "../../lib/sync";

const nowMin = (ms, tz = 300) => { const d = new Date(ms + tz * 60000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };

export default function My() {
  const { T, lang, my, ops, act, patchMy, toast, trust } = useApp();
  const c = useTheme();
  const [rate, setRate] = useState(null), [stars, setStars] = useState(0), [text, setText] = useState(""), [busy, setBusy] = useState(false);
  // the list moves past visits to the history by itself, also without internet
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const today = todayLocal();
  const all = Object.values(my);
  const pending = ops.filter(o => o.meta?.kind === "book").map(o => ({ ...o.meta, id: o.id, pending: true })).filter(b => !b.date || b.date > today || (b.date === today && b.start > nowMin(now)));
  const cancelling = new Set(ops.filter(o => /^\/my\/\d+\/cancel$/.test(o.path)).map(o => +o.path.split("/")[2]));
  const upcoming = all.filter(b => b.status === "active" && endOf(b) > now && !cancelling.has(b.id)).sort((a, b) => a.startsAt - b.startsAt);
  const history = all.filter(b => !upcoming.includes(b)).sort((a, b) => b.startsAt - a.startsAt).slice(0, 40);
  const st = b => cancelling.has(b.id) || b.status === "cancelled_client" ? T.stCancC : b.status === "cancelled_venue" ? T.stCancV : b.status === "noshow" ? T.stNoShow : T.stDone;

  const cancel = b => Alert.alert(T.cancelQ, `${b.venue} · ${hm(b.start)}`, [{ text: T.no }, { text: T.cancel, style: "destructive", onPress: async () => {
    try { await act("POST", `/my/${b.id}/cancel`, {}); patchMy(b.id, { status: "cancelled_client", canCancel: false }); haptic("medium"); toast(T.cancelled); } catch { toast(T.err); }
  } }]);
  const sendRate = async () => {
    setBusy(true);
    try { await act("POST", "/reviews", { booking: rate.id, stars, text: text.trim() || null }); patchMy(rate.id, { reviewed: true, canReview: false }); setRate(null); toast(T.rated); haptic("medium"); }
    catch (e) { toast(e.code === "exists" ? T.rated : T.err); if (e.code === "exists") { patchMy(rate.id, { reviewed: true, canReview: false }); setRate(null); } }
    setBusy(false);
  };

  return (
    <Screen bottom={TAB_SPACE}>
      <H1 style={{ marginBottom: 16, marginTop: 8 }}>{T.tMy}</H1>
      <OfflineBar />
      {trust ? <TrustBar trust={trust} /> : null}
      {!upcoming.length && !pending.length ? (
        <Empty icon="calendar" title={T.myNone} sub={T.myNoneSub}><Btn small title={T.findBtn} icon="search" onPress={() => router.navigate("/")} /></Empty>
      ) : (
        <View style={{ gap: 14 }}>
          {[...pending, ...upcoming].map((b, i) => (
            <Appear key={b.id} i={i}>
              <View style={{ backgroundColor: b.pending ? c.card : c.or, borderRadius: 24, padding: 18, borderWidth: b.pending ? 1.5 : 0, borderColor: c.or, borderStyle: b.pending ? "dashed" : "solid" }}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
                  <View>
                    <Txt w="x" size={30} color={b.pending ? c.ink : c.onOr}>{hm(b.start)}</Txt>
                    <Txt w="s" size={14} color={b.pending ? c.mu : c.onOr}>{dayLong(b.date, lang, today)}</Txt>
                  </View>
                  {b.pending ? <Badge title={T.stPending} /> : <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: c.dark ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" }}><Icon name="bookmark" size={19} color={c.onOr} /></View>}
                </View>
                {b.pending ? <View style={{ height: 1, backgroundColor: c.line, marginVertical: 14 }} /> : <Tear />}
                {b.waitConfirm ? <View style={{ alignSelf: "flex-start", backgroundColor: c.card, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 8, flexDirection: "row", gap: 6, alignItems: "center" }}><Icon name="clock" size={13} color={c.warn} /><Txt w="b" size={12} color={c.warn}>{T.waitConfirm}</Txt></View> : null}
                <Txt w="b" size={17} color={b.pending ? c.ink : c.onOr}>{b.venue}</Txt>
                <Txt size={14.5} color={b.pending ? c.mu : c.onOr}>{b.service}{b.guests ? ` · ${T.guestsN(b.guests)}` : ""}{b.address ? ` · ${b.address}` : ""}</Txt>
              </View>
              {!b.pending ? <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                <Pill title={b.venue} icon="arrow-up-right" kind="or" onPress={() => router.push("/venue/" + b.venueId)} style={{ flexShrink: 1 }} />
                {b.canCancel !== false && b.startsAt > now ? <Pill title={T.cancel} kind="red" onPress={() => cancel(b)} /> : null}
              </View> : null}
            </Appear>
          ))}
        </View>
      )}
      {history.length ? <>
        <Label>{T.history}</Label>
        <View style={{ gap: 8 }}>
          {history.map((b, i) => (
            <Appear key={b.id} i={i + 2}><Card pad={14} style={{ flexDirection: "row", gap: 14, alignItems: "center", opacity: b.status === "active" || b.reviewed ? 1 : 0.75 }}>
              <View style={{ width: 54, alignItems: "center" }}><Txt w="b" size={16} color={c.mu}>{hm(b.start)}</Txt><Txt size={12} mu>{b.date.slice(8)}.{b.date.slice(5, 7)}</Txt></View>
              <View style={{ flex: 1 }}>
                <Txt w="s" size={15.5} lines={1}>{b.venue}</Txt>
                <Txt size={13} mu lines={1}>{b.service} · {st(b)}{b.reviewed ? ` · ${T.reviewed}` : ""}</Txt>
                {b.canReview ? <Pill title={T.rate} icon="star" kind="or" onPress={() => { setRate(b); setStars(0); setText(""); }} style={{ marginTop: 8, alignSelf: "flex-start" }} /> : null}
              </View>
            </Card></Appear>
          ))}
        </View>
      </> : null}
      <Sheet visible={!!rate} onClose={() => setRate(null)} title={T.rateQ}>
        <Txt mu style={{ marginBottom: 6 }}>{rate?.venue} · {rate?.service}</Txt>
        <View style={{ alignItems: "center", marginVertical: 10 }}><Stars value={stars} size={40} gap={4} onPick={n => { haptic(); setStars(n); }} /></View>
        <Field label={T.rateText} value={text} onChangeText={setText} multiline maxLength={500} />
        <Btn title={T.send} onPress={sendRate} disabled={!stars} loading={busy} />
      </Sheet>
    </Screen>
  );
}

// the client's own reliability: a row with the % → the full screen
function TrustBar({ trust }) {
  const { T } = useApp();
  const c = useTheme();
  const [fg, bg] = scoreCol(c, trust.score);
  return (
    <Card pad={14} onPress={() => router.push("/trust")} style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 }}>
      <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Txt w="x" size={15} color={fg}>{trust.score}%</Txt></View>
      <View style={{ flex: 1 }}>
        <Txt w="b" size={15.5}>{T.trustTitle}</Txt>
        <Txt size={13} mu lines={2} style={{ marginTop: 2 }}>{trust.blockedUntil ? T.trustBlocked(new Date(trust.blockedUntil).toLocaleDateString()) : trust.veryLow ? T.trustVeryLow : trust.low ? T.trustLow : T.trustSub}</Txt>
      </View>
      <Icon name="chevron-right" size={20} color={c.mu} />
    </Card>
  );
}
