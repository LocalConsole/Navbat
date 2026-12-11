// New venue in 4 steps: 1) name + category, 2) point on the map + address + phone, 3) services (tables for food), 4) week → create → "ready" with QR.
// "Next" checks the step and marks empty fields red. The draft is kept on the phone until the venue is created.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { api } from "../../lib/api";
import * as db from "../../lib/db";
import { normPhone } from "../../lib/fmt";
import { Btn, Field, Icon, Label, TopBar, Txt, haptic, useKbScroll } from "../../components/ui";
import { CatPicker, PointPicker, ServiceRow, TablesEditor, VenueShare, WeekEditor } from "../../components/OwnerParts";

const W = { 0: null, 1: [540, 1080], 2: [540, 1080], 3: [540, 1080], 4: [540, 1080], 5: [540, 1080], 6: [600, 1020] };
const N = 4, DRAFT = "draft:newVenue";

export default function NewVenue() {
  const { T, lang, user, refresh, toast } = useApp();
  const c = useTheme();
  const ins = useSafeAreaInsets();
  const d0 = useRef(db.get(DRAFT, null)).current;
  const [step, setStep] = useState(d0?.step || 1);
  const [f, setF] = useState(d0?.f || { name: "", category: null, subs: [], ownSub: "", city: lang === "uz" ? "Toshkent" : "Ташкент", address: "", phone: user?.phone || "", description: "" });
  const [week, setWeek] = useState(d0?.week || W);
  const [svcs, setSvcs] = useState(d0?.svcs || [{ name: "", duration: 30, price: 0 }]);
  const [point, setPoint] = useState(d0?.point || null);
  const [tables, setTables] = useState(d0?.tables || [2, 2, 4, 4, 6]);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // {id, extra}
  const { kb, scroll: ks } = useKbScroll();
  const scroll = ks.ref, ys = useRef({}), autoAddr = useRef(d0?.auto || {});
  const at = k => ({ onLayout: e => { ys.current[k] = e.nativeEvent.layout.y; } });
  const toErr = e => { const k = ["name", "category", "point", "phone", "svcs", "week"].find(x => e[x]); setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, (ys.current[k] ?? 0) - 24), animated: true }), 50); };
  const food = f.category === "food";

  useEffect(() => { if (d0) toast(T.draftKept); }, []);
  useEffect(() => { if (!done) db.set(DRAFT, { step, f, week, svcs, point, tables, auto: autoAddr.current }); }, [step, f, week, svcs, point, tables, done]);

  const up = (k, v) => { setF(p => ({ ...p, [k]: v })); if (err[k]) setErr(e => ({ ...e, [k]: null })); };
  // choosing "Food" puts the table booking in place of an empty first service (and back)
  const pickCat = ({ category: k, subs }) => {
    setF(p => ({ ...p, category: k, subs })); setErr(e => ({ ...e, category: null }));
    const blank = svcs.length === 1 && (!svcs[0].name || svcs[0].name === T.tableSvc);
    if (blank) setSvcs([k === "food" ? { name: T.tableSvc, duration: 120, price: 0 } : { name: "", duration: 30, price: 0 }]);
  };
  const okSvcs = svcs.filter(s => s.name.trim().length >= 2 && s.duration >= 5);

  const errsOf = n => {
    const e = {};
    if (n === 1) {
      if (f.name.trim().length < 2) e.name = T.eReqName;
      if (!f.category) e.category = T.catNeed;
    } else if (n === 2) {
      if (!point) e.point = T.pointNeed;
      if (!normPhone(f.phone)) e.phone = f.phone.trim() ? T.ePhone : T.eReqPhone;
    } else if (n === 3) {
      if (!okSvcs.length) e.svcs = T.eReqSvc;
    } else if (n === 4) {
      if (!Object.values(week).some(Boolean)) e.week = T.eReqWeek;
    }
    return e;
  };
  const check = n => {
    const e = errsOf(n);
    setErr(e);
    if (Object.keys(e).length) { haptic("medium"); toast(T.eFixAbove); toErr(e); return false; }
    return true;
  };
  const go = n => { setStep(n); setErr({}); scroll.current?.scrollTo({ y: 0, animated: false }); };
  const back = () => { if (done) return router.replace("/owner/" + done.id); if (step > 1) go(step - 1); else router.back(); };
  useFocusEffect(useCallback(() => { const h = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; }); return () => h.remove(); }, [step, done]));

  const create = async () => {
    for (let n = 1; n <= N; n++) {
      const e = errsOf(n);
      if (Object.keys(e).length) { go(n); setErr(e); haptic("medium"); toast(T.eFixAbove); toErr(e); return; }
    }
    setBusy(true);
    try {
      const r = await api("/owner/venues", { method: "POST", body: { ...f, phone: normPhone(f.phone), week, services: okSvcs, ...(food ? { tables } : {}), ...point } });
      db.set(DRAFT, null);
      haptic("medium");
      let extra = {};
      try { const x = await api("/owner/v/" + r.id); extra = { link: x.venue.link, qr: x.venue.qr, card: x.venue.card, reviews: x.venue.reviews }; db.set("ov:" + r.id, extra); } catch {}
      setDone({ id: r.id, extra });
      refresh();
    } catch (e) {
      toast({ net: T.ownerOnline, point: T.pointNeed, category: T.catNeed, phone: T.ePhone }[e.code] || (e.code === "max" ? T.err : T.need));
      if (e.code === "point") { go(2); setErr({ point: T.pointNeed }); }
      else if (e.code === "category") { go(1); setErr({ category: T.catNeed }); }
      else if (e.code === "phone") { go(2); setErr({ phone: T.ePhone }); }
    }
    setBusy(false);
  };

  // ---- ready: QR, link, share, print
  if (done) return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar onBack={back} title={f.name} />
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: ins.bottom + 110 }}>
        <View style={{ alignItems: "center", marginTop: 6, marginBottom: 20 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.okSoft, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Icon name="check" size={32} color={c.ok} /></View>
          <Txt w="x" size={26} center>{T.created}</Txt>
          <Txt mu center size={15} style={{ marginTop: 6, lineHeight: 21, maxWidth: 320 }}>{T.createdSub}</Txt>
        </View>
        <VenueShare name={f.name} extra={done.extra} />
      </ScrollView>
      <View style={{ position: "absolute", left: 18, right: 18, bottom: ins.bottom + 16 }}><Btn title={T.readyOpen} icon="arrow-right" onPress={() => router.replace("/owner/" + done.id)} /></View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar onBack={back} title={T.regTitle} />
      <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}>
        <View style={{ flexDirection: "row", gap: 6 }} accessibilityLabel={T.stepN(step, N)}>
          {Array.from({ length: N }, (_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < step ? c.or : c.seg }} />)}
        </View>
        <Txt w="s" size={13} mu style={{ marginTop: 10 }}>{T.stepN(step, N)}</Txt>
        <Txt w="x" size={24} style={{ marginTop: 2 }}>{T.stepNames[step - 1]}</Txt>
      </View>
      <ScrollView {...ks} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 10, paddingBottom: ins.bottom + 110 + kb }}>
        {step === 1 ? <>
          <View {...at("name")}><Field label={T.name} value={f.name} onChangeText={v => up("name", v)} placeholder="Barber Ali" maxLength={60} error={err.name} /></View>
          <View {...at("category")}><Label style={{ marginTop: 6 }}>{T.cat}</Label></View>
          <View style={{ borderRadius: 22, borderWidth: err.category ? 2 : 0, borderColor: c.bad, padding: err.category ? 6 : 0 }}>
            <CatPicker category={f.category} subs={f.subs} onChange={pickCat} own={f.ownSub} onOwn={x => up("ownSub", x)} />
          </View>
          {err.category ? <ErrLine text={err.category} /> : null}
        </> : null}

        {step === 2 ? <>
          <View {...at("point")} /><PointPicker point={point} onChange={p => { setPoint(p); setErr(e => ({ ...e, point: null })); }} required error={err.point}
            onAddress={(g, auto) => {
              // the map fills the address and city itself, but never over what the owner typed
              const a = autoAddr.current;
              const okA = g.address && (!auto || !f.address.trim() || f.address === a.address);
              if (okA) up("address", g.address);
              if (g.city && (!auto || !f.city.trim() || f.city === a.city || f.city === (lang === "uz" ? "Toshkent" : "Ташкент"))) up("city", g.city);
              autoAddr.current = { address: g.address || a.address, city: g.city || a.city };
              return !!okA || !g.address;   // true: the field already shows this address
            }} />
          <View style={{ height: 18 }} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Field style={{ flex: 1 }} label={T.city} value={f.city} onChangeText={v => up("city", v)} maxLength={40} />
            <Field style={{ flex: 1.4 }} label={T.address} value={f.address} onChangeText={v => up("address", v)} maxLength={110} />
          </View>
          <View {...at("phone")}><Field label={T.phone} value={f.phone} onChangeText={v => up("phone", v)} keyboardType="phone-pad" placeholder="+998 90 123 45 67" maxLength={20} error={err.phone} /></View>
          <Field label={T.desc} value={f.description} onChangeText={v => up("description", v)} multiline maxLength={300} />
        </> : null}

        {step === 3 ? <>
          {food ? <>
            <Label style={{ marginTop: 0 }}>{T.tables}</Label>
            <Txt size={13.5} mu style={{ marginBottom: 10, marginLeft: 2, lineHeight: 19 }}>{T.tablesSub}</Txt>
            <TablesEditor tables={tables} onChange={setTables} />
          </> : null}
          <Label style={food ? undefined : { marginTop: 0 }}>{food ? T.tableBook : T.services}</Label>
          <Txt size={13.5} mu style={{ marginBottom: 10, marginLeft: 2 }}>{food ? T.tableSvcHint : T.regSvcHint}</Txt>
          <View style={{ gap: 8 }} {...at("svcs")}>
            {svcs.map((s, i) => <ServiceRow key={i} s={s} error={err.svcs && s.name.trim().length < 2}
              onChange={n => { setSvcs(svcs.map((x, j) => j === i ? n : x)); if (err.svcs) setErr({}); }} onDelete={svcs.length > 1 ? () => setSvcs(svcs.filter((_, j) => j !== i)) : null} />)}
          </View>
          {err.svcs ? <ErrLine text={err.svcs} /> : null}
          <Btn small kind="soft" icon="plus" title={T.addSvc} onPress={() => setSvcs([...svcs, { name: "", duration: 30, price: 0 }])} style={{ marginTop: 10, alignSelf: "flex-start" }} />
        </> : null}

        {step === 4 ? <>
          <View style={{ borderRadius: 18, borderWidth: err.week ? 2 : 0, borderColor: c.bad, padding: err.week ? 8 : 0 }}>
            <WeekEditor week={week} onChange={w => { setWeek(w); if (err.week) setErr({}); }} />
          </View>
          {err.week ? <ErrLine text={err.week} /> : null}
        </> : null}
      </ScrollView>
      <View style={{ position: "absolute", left: 18, right: 18, bottom: ins.bottom + 16, flexDirection: "row", gap: 10 }}>
        {step > 1 ? <Btn kind="line" icon="chevron-left" title={T.prevStep} onPress={() => go(step - 1)} style={{ backgroundColor: c.card }} /> : null}
        {step < N ? <Btn title={T.next} icon="arrow-right" onPress={() => check(step) && go(step + 1)} style={{ flex: 1 }} />
          : <Btn title={T.create} icon="check" onPress={create} loading={busy} style={{ flex: 1 }} />}
      </View>
    </View>
  );
}

function ErrLine({ text }) {
  const c = useTheme();
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, marginLeft: 2 }}><Icon name="alert-circle" size={14} color={c.bad} /><Txt size={13} color={c.bad} style={{ flex: 1 }}>{text}</Txt></View>;
}
