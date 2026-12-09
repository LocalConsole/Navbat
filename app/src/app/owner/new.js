// New venue in one form: info, category, schedule, services, point on the map.
import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { api } from "../../lib/api";
import { CATS, CAT_ICON, CAT_NAMES } from "../../lib/i18n";
import { normPhone } from "../../lib/fmt";
import { Btn, Chip, Field, H1, Icon, Label, Screen, TopBar, Txt, haptic } from "../../components/ui";
import { PointPicker, ServiceRow, WeekEditor } from "../../components/OwnerParts";

const W = { 0: null, 1: [540, 1080], 2: [540, 1080], 3: [540, 1080], 4: [540, 1080], 5: [540, 1080], 6: [600, 1020] };

export default function NewVenue() {
  const { T, lang, user, refresh, toast } = useApp();
  const c = useTheme();
  const [f, setF] = useState({ name: "", category: "barber", city: lang === "uz" ? "Toshkent" : "Ташкент", address: "", phone: user?.phone || "", description: "" });
  const [week, setWeek] = useState(W);
  const [svcs, setSvcs] = useState([{ name: "", duration: 30, price: 0 }]);
  const [point, setPoint] = useState(null);
  const [busy, setBusy] = useState(false);
  const up = (k, v) => setF(p => ({ ...p, [k]: v }));

  const create = async () => {
    const ok = svcs.filter(s => s.name.trim().length >= 2 && s.duration >= 5);
    if (f.name.trim().length < 2 || !normPhone(f.phone) || !ok.length) return toast(T.need);
    setBusy(true);
    try {
      const r = await api("/owner/venues", { method: "POST", body: { ...f, phone: normPhone(f.phone), week, services: ok, ...(point || {}) } });
      await refresh();
      haptic("medium"); toast(T.created);
      router.replace("/owner/" + r.id);
    } catch (e) { toast(e.code === "net" ? T.ownerOnline : e.code === "max" ? T.err : T.need); }
    setBusy(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen refresh={false} bottom={110} header={<TopBar onBack={router.back} title={T.regTitle} />}>
        <Label style={{ marginTop: 6 }}>{T.info}</Label>
        <Field label={T.name} value={f.name} onChangeText={v => up("name", v)} placeholder="Barber Ali" maxLength={60} />
        <Txt w="m" size={13.5} mu style={{ marginBottom: 8, marginLeft: 2 }}>{T.cat}</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginBottom: 16 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
          {CATS.map(k => <Chip key={k} title={CAT_NAMES[lang][k]} icon={CAT_ICON[k]} on={f.category === k} onPress={() => up("category", k)} />)}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Field style={{ flex: 1 }} label={T.city} value={f.city} onChangeText={v => up("city", v)} maxLength={40} />
          <Field style={{ flex: 1.4 }} label={T.address} value={f.address} onChangeText={v => up("address", v)} maxLength={110} />
        </View>
        <Field label={T.phone} value={f.phone} onChangeText={v => up("phone", v)} keyboardType="phone-pad" placeholder="+998 90 123 45 67" maxLength={20} />
        <Field label={T.desc} value={f.description} onChangeText={v => up("description", v)} multiline maxLength={300} />

        <Label>{T.services}</Label>
        <Txt size={13.5} mu style={{ marginBottom: 10, marginLeft: 2 }}>{T.regSvcHint}</Txt>
        <View style={{ gap: 8 }}>
          {svcs.map((s, i) => <ServiceRow key={i} s={s} onChange={n => setSvcs(svcs.map((x, j) => j === i ? n : x))} onDelete={svcs.length > 1 ? () => setSvcs(svcs.filter((_, j) => j !== i)) : null} />)}
        </View>
        <Btn small kind="soft" icon="plus" title={T.addSvc} onPress={() => setSvcs([...svcs, { name: "", duration: 30, price: 0 }])} style={{ marginTop: 10, alignSelf: "flex-start" }} />

        <Label>{T.week}</Label>
        <WeekEditor week={week} onChange={setWeek} />

        <Label>{T.point}</Label>
        <PointPicker point={point} onChange={setPoint} />
      </Screen>
      <View style={{ position: "absolute", left: 18, right: 18, bottom: 26 }}><Btn title={T.create} icon="check" onPress={create} loading={busy} /></View>
    </View>
  );
}
