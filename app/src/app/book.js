// Booking: day → time → name + phone → done. Times come from the server; offline they are computed on the phone
// (the server checks again when the queued booking is sent).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, ScrollView, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { api, isNet } from "../lib/api";
import { openDays, freeSlots, addDays } from "../lib/time";
import { asRow, dayLong, dayNum, dur, hm, money, normPhone, wdOf, todayLocal } from "../lib/fmt";
import { WD } from "../lib/i18n";
import { Btn, Card, CatIcon, Empty, Field, H1, Icon, Label, Press, Screen, Sheet, Stepper, Tear, TopBar, Txt, haptic } from "../components/ui";
import { Appear, Bone, OUT, Pop, useReduced } from "../components/motion";

export default function Book() {
  const { v: vid, s: sid } = useLocalSearchParams();
  const { T, lang, catalog, user, act, refresh, toast } = useApp();
  const c = useTheme();
  const ins = useSafeAreaInsets();
  const v = catalog[vid];
  const s = v?.services.find(x => x.id === +sid);
  const days = useMemo(() => v ? openDays(asRow(v)) : [], [v]);
  const [day, setDay] = useState(days[0]);
  const [slots, setSlots] = useState(null), [offline, setOffline] = useState(false), [pick, setPick] = useState(null);
  const [sheet, setSheet] = useState(false), [name, setName] = useState(user?.name && user.name !== "—" ? user.name : ""), [phone, setPhone] = useState(user?.phone || "");
  const [busy, setBusy] = useState(false), [done, setDone] = useState(null), [ferr, setFerr] = useState({});
  // a cafe: the client says how many guests, the server finds a free table that seats them
  const tables = v?.tables || [], maxG = tables.length ? Math.max(...tables) : 0;
  const [guests, setGuests] = useState(Math.min(2, maxG || 2));

  useEffect(() => {
    if (!day || !s) return;
    setSlots(null); setPick(null);
    let live = true;
    api(`/slots?service=${s.id}&date=${day}` + (maxG ? `&guests=${guests}` : "")).then(r => { if (live) { setSlots(r.slots); setOffline(false); } })
      .catch(e => { if (live) { setSlots(isNet(e) ? freeSlots(asRow(v), s.duration, day, [], Date.now(), v.lead ?? 15, guests) : []); setOffline(isNet(e)); } });
    return () => { live = false; };
  }, [day, guests]);

  if (!v || !s) return <Screen header={<TopBar onBack={router.back} />}><Empty icon="calendar" title={T.none} /></Screen>;

  const submit = async () => {
    const p = normPhone(phone);
    const fe = {};
    if (name.trim().length < 2) fe.name = T.eName;
    if (!p) fe.phone = phone.trim() ? T.ePhone : T.eReqPhone;
    setFerr(fe);
    if (Object.keys(fe).length) { haptic("medium"); return toast(T.eFixAbove); }
    setBusy(true);
    try {
      const r = await act("POST", "/book", { service: s.id, date: day, start: pick, name: name.trim(), phone: p, ...(maxG ? { guests } : {}) },
        { kind: "book", venue: v.name, venueId: v.id, service: s.name, date: day, start: pick, end: pick + s.duration, address: v.address, guests: maxG ? guests : null });
      setSheet(false); haptic("medium");
      setDone({ queued: !!r.queued, wait: !!r.r?.waitConfirm, notice: r.r?.notice || null });
      refresh();
    } catch (e) {
      if (e.code === "blocked" || e.code === "low_limit") { setSheet(false); Alert.alert(T.trustTitle, e.data?.message || T.trustLow, [{ text: T.close }, { text: T.trustTitle, onPress: () => router.push("/trust") }]); }
      else toast({ taken: T.eTaken, mine: T.eMine, limit: T.eLimit, phone: T.ePhone, phone_required: T.ePhone }[e.code] || T.err);
      if (e.code === "taken") { setSheet(false); setDay(d => d); setSlots(sl => sl?.filter(x => x !== pick)); setPick(null); }
    }
    setBusy(false);
  };

  if (done) return <Booked done={done} v={v} s={s} day={day} pick={pick} guests={maxG ? guests : null} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen bottom={130} header={<TopBar onBack={router.back} title={v.name} />}>
        <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <CatIcon k={v.category} size={44} icon={21} />
          <View style={{ flex: 1 }}><Txt w="b" size={16.5}>{s.name}</Txt><Txt size={13.5} mu>{dur(s.duration, T)}</Txt></View>
          <Txt w="b" size={16}>{money(s.price, T)}</Txt>
        </Card>
        {maxG ? <>
          <Label>{T.guests}</Label>
          <Card style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}><Icon name="users" size={20} color={c.orT} /><Txt w="s" size={16}>{T.guestsN(guests)}</Txt></View>
            <Stepper value={guests} min={1} max={maxG} label={T.guests} onChange={setGuests} />
          </Card>
        </> : null}
        <Label>{T.pickDay}</Label>
        {days.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
            {days.map((d, i) => { const on = d === day; return (
              <Press key={d} onPress={() => setDay(d)} style={{ width: 62, height: 76, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 4,
                backgroundColor: on ? c.or : c.card, borderWidth: 1, borderColor: on ? c.or : c.line }}>
                <Txt w="m" size={12.5} color={on ? c.onOr : c.mu}>{d === todayLocal(v.tz) ? T.today : WD[lang][wdOf(d)]}</Txt>
                <Txt w="x" size={22} color={on ? c.onOr : c.ink}>{dayNum(d)}</Txt>
              </Press>); })}
          </ScrollView>
        ) : <Txt mu>{T.noDays}</Txt>}
        <Label>{T.pickTime}</Label>
        {offline ? <Txt size={13} color={c.oink} style={{ marginBottom: 10, marginLeft: 2 }}>{T.offlineSlots}</Txt> : null}
        {slots == null ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{Array.from({ length: 8 }, (_, i) => <Bone key={i} w="23%" h={48} r={14} />)}</View>
        ) : slots.length ? (
          <View key={day} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {slots.map((m, i) => { const on = m === pick; return (
              <Appear key={m} i={i} dy={8} duration={260} style={{ width: "23%" }}>
                <Press onPress={() => setPick(m)} accessibilityState={{ selected: on }} style={{ height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center",
                  backgroundColor: on ? c.or : c.card, borderWidth: 1, borderColor: on ? c.or : c.line }}>
                  <Txt w={on ? "b" : "s"} size={15.5} color={on ? c.onOr : c.ink}>{hm(m)}</Txt>
                </Press>
              </Appear>); })}
          </View>
        ) : <Card><Txt mu center>{maxG && !tables.some(n => n >= guests) ? T.noTableFor(guests) : T.noSlots}</Txt></Card>}
      </Screen>
      <View style={{ position: "absolute", left: 18, right: 18, bottom: ins.bottom + 16 }}>
        <Btn title={pick != null ? (maxG ? T.bookTable(hm(pick)) : T.bookAt(hm(pick))) : T.chooseTime} disabled={pick == null} onPress={() => setSheet(true)} />
      </View>
      <Sheet visible={sheet} onClose={() => setSheet(false)} title={T.confirm}>
        <Txt mu style={{ marginBottom: 16 }}>{s.name}{maxG ? " · " + T.guestsN(guests) : ""} · {dayLong(day, lang, todayLocal(v.tz))}, {pick != null ? hm(pick) : ""}</Txt>
        <Field label={T.yourName} value={name} onChangeText={x => { setName(x); setFerr({}); }} error={ferr.name} autoComplete="name" textContentType="name" maxLength={80} />
        <Field label={T.yourPhone} value={phone} onChangeText={x => { setPhone(x); setFerr({}); }} error={ferr.phone} placeholder="+998 90 123 45 67" keyboardType="phone-pad" autoComplete="tel" hint={T.phoneHint} maxLength={20} />
        <Btn title={T.book} onPress={submit} loading={busy} />
      </Sheet>
    </View>
  );
}

// The one authored moment: the queue ticket is issued. Mark pops with a single ripple, the ticket
// slides up out of the "printer" and straightens, then the action arrives.
function Booked({ done, v, s, day, pick, guests }) {
  const { T, lang } = useApp();
  const c = useTheme();
  const reduced = useReduced();
  const t = useRef(new Animated.Value(0)).current, ring = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Haptics.notificationAsync(done.queued ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(() => {});
    Animated.parallel([
      Animated.timing(ring, { toValue: 1, duration: reduced ? 0 : 900, delay: 120, easing: OUT, useNativeDriver: true }),
      Animated.timing(t, { toValue: 1, duration: reduced ? 180 : 720, delay: reduced ? 0 : 220, easing: OUT, useNativeDriver: true }),
    ]).start();
  }, []);
  const tone = done.queued ? c.soft : done.wait ? c.warnSoft : c.okSoft, ink = done.queued ? c.orT : done.wait ? c.warn : c.ok;
  const ticket = reduced ? { opacity: t } : {
    opacity: t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
    transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }, { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["-4deg", "0deg"] }) }],
  };
  return (
    <Screen scroll={false} style={{ flex: 1, justifyContent: "center" }}>
      <View style={{ alignItems: "center", marginBottom: 26 }}>
        <View style={{ width: 84, height: 84, alignItems: "center", justifyContent: "center" }}>
          {!reduced ? <Animated.View style={{ position: "absolute", width: 84, height: 84, borderRadius: 30, backgroundColor: tone,
            opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }] }} /> : null}
          <Pop style={{ width: 84, height: 84, borderRadius: 30, backgroundColor: tone, alignItems: "center", justifyContent: "center" }}>
            <Icon name={done.queued ? "upload-cloud" : done.wait ? "clock" : "check"} size={40} color={ink} />
          </Pop>
        </View>
        <Appear delay={120}>
          <H1 style={{ marginTop: 20, textAlign: "center" }}>{done.queued ? T.stPending[0].toUpperCase() + T.stPending.slice(1) : done.wait ? T.waitConfirm : T.booked}</H1>
          <Txt mu center style={{ marginTop: 8, lineHeight: 22 }}>{done.queued ? T.queued : done.notice || T.bookedSub}</Txt>
        </Appear>
      </View>
      <Animated.View style={[{ backgroundColor: c.or, borderRadius: 24, padding: 20, shadowColor: c.or, shadowOpacity: c.dark ? 0 : 0.25, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 6 }, ticket]}>
        <Txt w="s" size={13} color={c.onOr}>{T.when}</Txt>
        <Txt w="x" size={28} color={c.onOr} style={{ marginTop: 2 }}>{hm(pick)} · {dayLong(day, lang, todayLocal(v.tz))}</Txt>
        <Tear pad={20} />
        <Txt w="s" size={13} color={c.onOr}>{T.where}</Txt>
        <Txt w="b" size={17} color={c.onOr}>{v.name}</Txt>
        {v.address ? <Txt size={14} color={c.onOr}>{v.address}</Txt> : null}
        <Txt w="s" size={13} color={c.onOr} style={{ marginTop: 10 }}>{T.what}</Txt>
        <Txt w="b" size={16} color={c.onOr}>{guests ? `${s.name} · ${T.guestsN(guests)}` : `${s.name} · ${money(s.price, T)}`}</Txt>
      </Animated.View>
      <Appear delay={reduced ? 0 : 620}><Btn title={T.done} onPress={() => { router.dismissAll(); router.replace("/my"); }} style={{ marginTop: 22 }} /></Appear>
    </Screen>
  );
}
