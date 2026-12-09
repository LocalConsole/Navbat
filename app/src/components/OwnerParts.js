// Pieces of the owner's forms: week schedule, time fields, point on the map, service rows.
import React, { useState } from "react";
import { TextInput, View } from "react-native";
import * as Location from "expo-location";
import { useApp } from "../lib/store";
import { useTheme, F } from "../lib/theme";
import { WD } from "../lib/i18n";
import { hm } from "../lib/fmt";
import { Btn, Icon, Press, Txt } from "./ui";
import MapView from "./MapView";

export const toMin = s => { const m = /^(\d{1,2})[:.]?(\d{2})$/.exec(String(s).trim()); if (!m) return null; const v = +m[1] * 60 + +m[2]; return +m[1] <= 24 && +m[2] < 60 && v <= 1440 ? v : null; };

export function TimeBox({ value, onChange, width = 76 }) {
  const c = useTheme();
  const [t, setT] = useState(value == null ? "" : hm(value === 1440 ? 1440 : value).replace("24:00", "24:00"));
  return <TextInput value={t} onChangeText={x => { setT(x); const m = toMin(x); if (m != null) onChange(m); }} placeholder="09:00" placeholderTextColor={c.mu} keyboardType="numbers-and-punctuation" maxLength={5}
    style={{ width, height: 42, borderRadius: 12, borderWidth: 1, borderColor: toMin(t) == null && t ? c.bad : c.line, backgroundColor: c.card, color: c.ink, textAlign: "center", fontFamily: F.s, fontSize: 15 }} />;
}

// week: {0..6: [from, to] | null}
export function WeekEditor({ week, onChange }) {
  const { T, lang } = useApp();
  const c = useTheme();
  const set = (d, v) => onChange({ ...week, [d]: v });
  return (
    <View style={{ gap: 8 }}>
      {[1, 2, 3, 4, 5, 6, 0].map(d => {
        const h = week[d];
        return (
          <View key={d} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 42 }}>
            <Press onPress={() => set(d, h ? null : [540, 1080])} style={{ flexDirection: "row", alignItems: "center", gap: 10, width: 86 }}>
              <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: h ? c.or : "transparent", borderWidth: 2, borderColor: h ? c.or : c.line, alignItems: "center", justifyContent: "center" }}>
                {h ? <Icon name="check" size={14} color="#fff" /> : null}
              </View>
              <Txt w="s" size={15} color={h ? c.ink : c.mu}>{WD[lang][d]}</Txt>
            </Press>
            {h ? <>
              <TimeBox key={d + "a" + h[0]} value={h[0]} onChange={m => set(d, [m, h[1]])} />
              <Txt mu>—</Txt>
              <TimeBox key={d + "b" + h[1]} value={h[1]} onChange={m => set(d, [h[0], m])} />
            </> : <Txt mu size={14}>{T.off}</Txt>}
          </View>
        );
      })}
    </View>
  );
}

export function PointPicker({ point, onChange }) {
  const { T, toast } = useApp();
  const c = useTheme();
  const [me, setMe] = useState(null);
  const where = async () => {
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) return toast(T.locDenied);
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const pt = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) };
      setMe(pt); onChange(pt);
    } catch { toast(T.locDenied); }
  };
  return (
    <View>
      <Txt size={13.5} mu style={{ marginBottom: 10, lineHeight: 19 }}>{T.pointHint}</Txt>
      <MapView height={280} pick={point} me={me} flyMe={!!me} center={point ? [point.lat, point.lng] : undefined} zoom={point ? 16 : 12} onPick={onChange} />
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <Btn small kind="soft" icon="crosshair" title={T.myLoc} onPress={where} style={{ flex: 1 }} />
        {point ? <Btn small kind="line" icon="x" title={T.logoDel} onPress={() => onChange(null)} /> : null}
      </View>
    </View>
  );
}

export function ServiceRow({ s, onChange, onDelete }) {
  const { T } = useApp();
  const c = useTheme();
  const inp = { height: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, color: c.ink, paddingHorizontal: 12, fontFamily: F.r, fontSize: 15 };
  return (
    <View style={{ gap: 8, padding: 12, borderRadius: 18, backgroundColor: c.dark ? "#171411" : "#F8F8F6", borderWidth: 1, borderColor: c.line }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput value={s.name} onChangeText={name => onChange({ ...s, name })} placeholder={T.svcName} placeholderTextColor={c.mu} style={[inp, { flex: 1 }]} maxLength={60} />
        {onDelete ? <Press onPress={onDelete} style={{ width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.badSoft }}><Icon name="trash-2" size={17} color={c.bad} /></Press> : null}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput value={s.duration ? String(s.duration) : ""} onChangeText={x => onChange({ ...s, duration: +x.replace(/\D/g, "") || 0 })} placeholder={T.svcDur} placeholderTextColor={c.mu} keyboardType="number-pad" style={[inp, { flex: 1 }]} maxLength={3} />
        <TextInput value={s.price ? String(s.price) : ""} onChangeText={x => onChange({ ...s, price: +x.replace(/\D/g, "") || 0 })} placeholder={T.svcPrice} placeholderTextColor={c.mu} keyboardType="number-pad" style={[inp, { flex: 1.3 }]} maxLength={9} />
      </View>
    </View>
  );
}
