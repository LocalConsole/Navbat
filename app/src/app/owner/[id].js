// Owner panel: bookings by day (call, cancel, no-show), services, reviews with replies, settings.
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Linking, ScrollView, Share, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { api } from "../../lib/api";
import * as db from "../../lib/db";
import { CATS, CAT_ICON, CAT_NAMES, WD } from "../../lib/i18n";
import { addDays } from "../../lib/time";
import { dayNum, dur, hm, money, normPhone, todayLocal, wdOf } from "../../lib/fmt";
import { Avatar, Badge, Btn, Card, Chip, Divider, Empty, Field, Icon, Label, Pill, Press, Row, Screen, Seg, Sheet, Stars, TopBar, Txt, haptic, Star } from "../../components/ui";
import { PointPicker, ServiceRow, TimeBox, WeekEditor } from "../../components/OwnerParts";

export default function Panel() {
  const { id } = useLocalSearchParams();
  const vid = +id;
  const { T, lang, owner, act, refresh, toast } = useApp();
  const c = useTheme();
  const entry = owner.find(o => o.venue.id === vid);
  const [extra, setExtra] = useState(() => db.get("ov:" + vid, {}));
  const [seg, setSeg] = useState("book");
  const v = entry?.venue;
  const load = () => api("/owner/v/" + vid).then(r => { const x = { link: r.venue.link, qr: r.venue.qr, card: r.venue.card, reviews: r.venue.reviews }; setExtra(x); db.set("ov:" + vid, x); }).catch(() => {});
  useEffect(() => { load(); }, [vid]);
  if (!v) return <Screen header={<TopBar onBack={router.back} />}><Empty icon="home" title={T.none} /></Screen>;

  return (
    <Screen bottom={60} header={<TopBar onBack={router.back} title={v.name} right={extra.link ? <Press onPress={() => Share.share({ message: `${v.name}: ${extra.link}` })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name="share-2" size={21} /></Press> : null} />}>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center", marginBottom: 16 }}>
        <Avatar v={v} size={60} />
        <View style={{ flex: 1, gap: 6 }}>
          <Txt w="b" size={19} lines={1}>{v.name}</Txt>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Badge title={v.onCheck ? T.onCheck.split(" — ")[0] : v.active ? T.accepting : T.pausedS} kind={v.onCheck ? "bad" : v.active ? "ok" : "mu"} />
            {v.ratingN ? <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Star size={14} /><Txt w="b" size={13.5} color={c.star}>{v.rating.toFixed(1)} <Txt size={13} mu>({v.ratingN})</Txt></Txt></View> : null}
          </View>
        </View>
      </View>
      {v.onCheck ? <Card style={{ marginBottom: 14, backgroundColor: c.badSoft, borderColor: c.badSoft }}><Txt size={14} color={c.bad}>{T.onCheck}</Txt></Card> : null}
      <Seg items={[["book", T.segBook], ["svc", T.segSvc], ["rev", T.segRev], ["set", T.segSet]]} value={seg} onChange={setSeg} />
      <View style={{ marginTop: 16 }}>
        {seg === "book" ? <Bookings v={v} list={entry.bookings} /> : seg === "svc" ? <Services v={v} /> : seg === "rev" ? <Reviews reviews={extra.reviews} reload={load} /> : <Settings v={v} extra={extra} />}
      </View>
    </Screen>
  );
}

function Bookings({ v, list }) {
  const { T, lang, act, refresh, toast } = useApp();
  const c = useTheme();
  const today = todayLocal(v.tz);
  const [date, setDate] = useState(today);
  const days = useMemo(() => Array.from({ length: Math.max(14, v.horizon || 14) + 1 }, (_, i) => addDays(today, i - 1)), [today]);
  const count = useMemo(() => { const m = {}; for (const b of list) if (b.status === "active") m[b.date] = (m[b.date] || 0) + 1; return m; }, [list]);
  const day = list.filter(b => b.date === date && b.status !== "cancelled_client" && b.status !== "cancelled_venue").sort((a, b) => a.start - b.start);
  const open = !!v.week[wdOf(date)] && !(v.closed || []).includes(date);
  const now = Date.now();
  const run = async (q, path, ok) => Alert.alert(q, "", [{ text: T.no }, { text: T.yes, style: "destructive", onPress: async () => {
    try { await act("POST", path, {}); haptic("medium"); toast(ok); refresh(); } catch { toast(T.err); }
  } }]);
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
        {days.map(d => { const on = d === date, off = !v.week[wdOf(d)] || (v.closed || []).includes(d); return (
          <Press key={d} onPress={() => setDate(d)} style={{ width: 56, height: 72, borderRadius: 17, alignItems: "center", justifyContent: "center", gap: 3, backgroundColor: on ? c.or : c.card, borderWidth: 1, borderColor: on ? c.or : c.line, opacity: off && !on ? 0.5 : 1 }}>
            <Txt w="m" size={12} color={on ? "rgba(255,255,255,0.85)" : c.mu}>{d === today ? T.today.slice(0, 4) + "." : WD[lang][wdOf(d)]}</Txt>
            <Txt w="x" size={20} color={on ? "#fff" : c.ink}>{dayNum(d)}</Txt>
            {count[d] ? <View style={{ position: "absolute", top: 5, right: 5, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: on ? "#fff" : c.or, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}><Txt w="b" size={10.5} color={on ? c.or : "#fff"}>{count[d]}</Txt></View> : null}
          </Press>); })}
      </ScrollView>
      <View style={{ marginTop: 14, gap: 10 }}>
        {day.length ? day.map(b => (
          <Card key={b.id} pad={14} style={{ flexDirection: "row", gap: 14, opacity: b.status === "noshow" ? 0.6 : 1 }}>
            <View style={{ width: 56 }}><Txt w="x" size={19}>{hm(b.start)}</Txt><Txt size={12.5} mu>{hm(b.end)}</Txt></View>
            <View style={{ flex: 1 }}>
              <Txt w="s" size={15.5}>{b.service}</Txt>
              <Txt size={14} style={{ marginTop: 2 }}>{b.name || T.client}{b.app ? <Txt size={12} mu>  · 📱 {T.fromApp}</Txt> : null}</Txt>
              {b.phone ? <Txt size={13.5} mu>{b.phone}</Txt> : null}
              {b.status === "noshow" ? <View style={{ marginTop: 6 }}><Badge title={T.noShow} kind="mu" /></View> : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {b.phone ? <Pill title={T.call} icon="phone" kind="or" onPress={() => Linking.openURL("tel:" + b.phone.replace(/[^\d+]/g, ""))} /> : null}
                {b.status === "active" && b.startsAt > now ? <Pill title={T.cancel} kind="red" onPress={() => run(T.cancelQ, `/owner/booking/${b.id}/cancel`, T.cancelled)} /> : null}
                {b.status === "active" && b.startsAt <= now && b.startsAt > now - 2 * 86400000 ? <Pill title={T.noShow} icon="user-x" onPress={() => run(T.noShowQ, `/owner/booking/${b.id}/noshow`, T.saved)} /> : null}
              </View>
            </View>
          </Card>
        )) : <Empty icon={open ? "coffee" : "moon"} title={open ? T.dayEmpty : T.dayOff} />}
      </View>
    </View>
  );
}

function Services({ v }) {
  const { T, refresh, toast } = useApp();
  const c = useTheme();
  const [edit, setEdit] = useState(null), [busy, setBusy] = useState(false);
  const save = async () => {
    if (edit.name.trim().length < 2 || edit.duration < 5) return toast(T.need);
    setBusy(true);
    try {
      const body = { name: edit.name.trim(), duration: edit.duration, price: edit.price || 0 };
      if (edit.id) await api(`/owner/v/${v.id}/services/${edit.id}`, { method: "PUT", body }); else await api(`/owner/v/${v.id}/services`, { method: "POST", body });
      setEdit(null); toast(T.saved); refresh();
    } catch (e) { toast(e.code === "net" ? T.ownerOnline : T.err); }
    setBusy(false);
  };
  const del = () => Alert.alert(T.delSvcQ, edit.name, [{ text: T.no }, { text: T.del, style: "destructive", onPress: async () => {
    try { await api(`/owner/v/${v.id}/services/${edit.id}`, { method: "DELETE" }); setEdit(null); refresh(); } catch (e) { toast(e.code === "last" ? T.lastSvc : e.code === "net" ? T.ownerOnline : T.err); }
  } }]);
  return (
    <View style={{ gap: 8 }}>
      {v.services.map(s => (
        <Card key={s.id} pad={15} onPress={() => setEdit({ ...s })} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}><Txt w="s" size={16}>{s.name}</Txt><Txt size={13.5} mu>{dur(s.duration, T)}</Txt></View>
          <Txt w="b" size={15}>{money(s.price, T)}</Txt><Icon name="edit-2" size={16} color={c.mu} />
        </Card>
      ))}
      <Btn kind="soft" icon="plus" title={T.addSvc} onPress={() => setEdit({ name: "", duration: 30, price: 0 })} style={{ marginTop: 6 }} />
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? edit.name || T.segSvc : T.addSvc}>
        {edit ? <ServiceRow s={edit} onChange={setEdit} /> : null}
        <Btn title={T.save} onPress={save} loading={busy} style={{ marginTop: 14 }} />
        {edit?.id ? <Btn title={T.del} kind="red" onPress={del} style={{ marginTop: 8 }} /> : null}
      </Sheet>
    </View>
  );
}

function Reviews({ reviews, reload }) {
  const { T, toast } = useApp();
  const c = useTheme();
  const [r, setR] = useState(null), [text, setText] = useState(""), [busy, setBusy] = useState(false);
  if (!reviews) return <Empty icon="wifi-off" title={T.ownerOnline} />;
  if (!reviews.length) return <Empty icon="star" title={T.noReviews} />;
  const send = async () => {
    setBusy(true);
    try { await api(`/owner/reviews/${r.id}/reply`, { method: "POST", body: { text: text.trim() } }); setR(null); toast(T.replied); reload(); }
    catch (e) { toast(e.code === "net" ? T.ownerOnline : T.err); }
    setBusy(false);
  };
  return (
    <View style={{ gap: 8 }}>
      {reviews.map(x => (
        <Card key={x.id} pad={14}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Txt w="s" size={15}>{x.name || T.client}</Txt><Stars value={x.stars} size={14} /></View>
          {x.text ? <Txt size={14.5} style={{ marginTop: 6, lineHeight: 21 }}>{x.text}</Txt> : null}
          {x.reply ? <View style={{ backgroundColor: c.soft, borderRadius: 12, padding: 10, marginTop: 10 }}><Txt w="s" size={12} color={c.oink}>{T.ownerReply}</Txt><Txt size={14}>{x.reply}</Txt></View>
            : <Pill title={T.reply} icon="corner-down-right" kind="or" onPress={() => { setR(x); setText(""); }} style={{ marginTop: 10, alignSelf: "flex-start" }} />}
        </Card>
      ))}
      <Sheet visible={!!r} onClose={() => setR(null)} title={T.replyQ}>
        {r?.text ? <Txt mu style={{ marginBottom: 12 }}>«{r.text}»</Txt> : null}
        <Field value={text} onChangeText={setText} multiline maxLength={500} autoFocus />
        <Btn title={T.send} onPress={send} loading={busy} disabled={text.trim().length < 2} />
      </Sheet>
    </View>
  );
}

const STEPS = [15, 20, 30, 45, 60], LEADS = [0, 15, 60, 120, 1440], HORIZONS = [7, 14, 30, 60];

function Settings({ v, extra }) {
  const { T, lang, refresh, toast } = useApp();
  const c = useTheme();
  const [f, setF] = useState({ name: v.name, category: v.category, city: v.city || "", address: v.address || "", phone: v.phone || "", description: v.description || "" });
  const [week, setWeek] = useState(v.week), [brk, setBrk] = useState(v.breakStart != null ? [v.breakStart, v.breakEnd] : null);
  const [qr, setQr] = useState(false), [busy, setBusy] = useState(null);
  const put = async (body, key = "x") => {
    setBusy(key);
    try { await api("/owner/v/" + v.id, { method: "PUT", body }); toast(T.saved); haptic(); await refresh(); }
    catch (e) { toast(e.code === "net" ? T.ownerOnline : e.code === "phone" ? T.ePhone : T.err); }
    setBusy(null);
  };
  const logo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (r.canceled) return;
    setBusy("logo");
    try {
      const img = await ImageManipulator.manipulateAsync(r.assets[0].uri, [{ resize: { width: 512, height: 512 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
      const blob = await (await fetch(img.uri)).blob();
      await api(`/owner/v/${v.id}/logo`, { method: "POST", body: { _blob: blob, type: "image/jpeg" }, timeout: 60000 });
      toast(T.saved); await refresh();
    } catch (e) { toast(e.code === "net" ? T.ownerOnline : T.err); }
    setBusy(null);
  };
  const delVenue = () => Alert.alert(T.delVenue, T.delVenueQ, [{ text: T.no }, { text: T.del, style: "destructive", onPress: async () => {
    try { await api("/owner/v/" + v.id, { method: "DELETE" }); toast(T.deletedV); await refresh(); router.back(); } catch (e) { toast(e.code === "net" ? T.ownerOnline : T.err); }
  } }]);

  return (
    <View>
      {extra.link ? <Card>
        <Txt w="s" size={13} mu>{T.link}</Txt>
        <Txt w="s" size={15} style={{ marginTop: 4 }} selectable>{extra.link}</Txt>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          <Pill title={T.copy} icon="copy" kind="or" onPress={async () => { await Clipboard.setStringAsync(extra.link); toast(T.copied); }} />
          <Pill title={T.share} icon="share-2" onPress={() => Share.share({ message: `${v.name}: ${extra.link}` })} />
          <Pill title={T.qr} icon="maximize" onPress={() => setQr(true)} />
          {extra.card ? <Pill title={T.printCard} icon="printer" onPress={() => Linking.openURL(extra.card)} /> : null}
        </View>
      </Card> : null}

      <Label>{T.logo}</Label>
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Avatar v={v} size={64} />
        <View style={{ flex: 1, gap: 8 }}>
          <Btn small kind="soft" icon="image" title={T.logoUp} onPress={logo} loading={busy === "logo"} />
          {v.logo ? <Btn small kind="ghost" title={T.logoDel} onPress={async () => { try { await api(`/owner/v/${v.id}/logo`, { method: "DELETE" }); refresh(); } catch { toast(T.ownerOnline); } }} /> : null}
        </View>
      </Card>

      <Label>{T.info}</Label>
      <Field label={T.name} value={f.name} onChangeText={x => setF({ ...f, name: x })} maxLength={60} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginBottom: 14 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
        {CATS.map(k => <Chip key={k} title={CAT_NAMES[lang][k]} icon={CAT_ICON[k]} on={f.category === k} onPress={() => setF({ ...f, category: k })} />)}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Field style={{ flex: 1 }} label={T.city} value={f.city} onChangeText={x => setF({ ...f, city: x })} maxLength={40} />
        <Field style={{ flex: 1.4 }} label={T.address} value={f.address} onChangeText={x => setF({ ...f, address: x })} maxLength={110} />
      </View>
      <Field label={T.phone} value={f.phone} onChangeText={x => setF({ ...f, phone: x })} keyboardType="phone-pad" maxLength={20} />
      <Field label={T.desc} value={f.description} onChangeText={x => setF({ ...f, description: x })} multiline maxLength={300} />
      <Btn title={T.save} onPress={() => put({ ...f, phone: f.phone ? normPhone(f.phone) || f.phone : null }, "info")} loading={busy === "info"} />

      <Label>{T.week}</Label>
      <WeekEditor week={week} onChange={setWeek} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 }}>
        <Press onPress={() => setBrk(brk ? null : [780, 840])} style={{ flexDirection: "row", alignItems: "center", gap: 10, width: 120 }}>
          <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: brk ? c.or : "transparent", borderWidth: 2, borderColor: brk ? c.or : c.line, alignItems: "center", justifyContent: "center" }}>{brk ? <Icon name="check" size={14} color="#fff" /> : null}</View>
          <Txt w="s" size={15}>{T.brk}</Txt>
        </Press>
        {brk ? <><TimeBox value={brk[0]} onChange={m => setBrk([m, brk[1]])} /><Txt mu>—</Txt><TimeBox value={brk[1]} onChange={m => setBrk([brk[0], m])} /></> : <Txt mu size={14}>{T.noBrk}</Txt>}
      </View>
      <Btn title={T.save} onPress={() => put({ week, break: brk }, "week")} loading={busy === "week"} style={{ marginTop: 14 }} />

      <Label>{T.rules}</Label>
      <Card>
        <Opt title={T.step} items={STEPS.map(x => [x, String(x)])} value={v.step} onPick={x => put({ step: x })} />
        <Divider />
        <Opt title={T.cap} items={[1, 2, 3, 4, 5, 8].map(x => [x, String(x)])} value={v.capacity} onPick={x => put({ capacity: x })} />
        <Divider />
        <Opt title={T.lead} items={LEADS.map(x => [x, T.leadM(x)])} value={v.lead} onPick={x => put({ lead: x })} />
        <Divider />
        <Opt title={T.horizon} items={HORIZONS.map(x => [x, T.days(x)])} value={v.horizon} onPick={x => put({ horizon: x })} />
      </Card>

      <Label>{T.point}</Label>
      <PointPicker point={v.lat != null ? { lat: v.lat, lng: v.lng } : null} onChange={p => put(p ? { lat: p.lat, lng: p.lng } : { lat: null, lng: null })} />

      <Label>{T.segSet}</Label>
      <Card pad={6}>
        <Row icon={v.active ? "pause" : "play"} title={v.active ? T.pause : T.resume} onPress={() => put({ active: !v.active })} />
        <Divider />
        <Row icon="trash-2" title={T.delVenue} danger onPress={delVenue} />
      </Card>

      <Sheet visible={qr} onClose={() => setQr(false)} title={T.qr}>
        {extra.qr ? <Image source={{ uri: extra.qr }} style={{ width: 260, height: 260, alignSelf: "center", borderRadius: 16, backgroundColor: "#fff" }} contentFit="contain" /> : null}
        <Txt mu center size={13} style={{ marginVertical: 14 }} selectable>{extra.link}</Txt>
        {extra.card ? <Btn title={T.printCard} icon="printer" kind="soft" onPress={() => Linking.openURL(extra.card)} /> : null}
      </Sheet>
    </View>
  );
}

function Opt({ title, items, value, onPick }) {
  return (
    <View style={{ paddingVertical: 10 }}>
      <Txt w="m" size={14.5} style={{ marginBottom: 10 }}>{title}</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {items.map(([k, t]) => <Chip key={k} title={t} on={value === k} onPress={() => value !== k && onPick(k)} />)}
      </ScrollView>
    </View>
  );
}
