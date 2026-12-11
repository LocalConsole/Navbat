// Pieces of the owner's forms: week schedule, time fields, point on the map, service rows.
import React, { useEffect, useRef, useState } from "react";
import { Share, TextInput, View } from "react-native";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import { openWeb } from "../lib/links";
import { api } from "../lib/api";
import { useApp } from "../lib/store";
import { useTheme, F } from "../lib/theme";
import { WD } from "../lib/i18n";
import { hm } from "../lib/fmt";
import { Btn, CatIcon, Chip, Field, Icon, Press, Stepper, Txt, kbFocus } from "./ui";
import { CATS, catName } from "../lib/cats";
import { catColor, lift } from "../lib/theme";
import MapView from "./MapView";

export const toMin = s => { const m = /^(\d{1,2})[:.]?(\d{2})$/.exec(String(s).trim()); if (!m) return null; const v = +m[1] * 60 + +m[2]; return +m[1] <= 24 && +m[2] < 60 && v <= 1440 ? v : null; };

export function TimeBox({ value, onChange, width = 76 }) {
  const c = useTheme();
  const [t, setT] = useState(value == null ? "" : hm(value === 1440 ? 1440 : value).replace("24:00", "24:00"));
  return <TextInput onFocus={kbFocus} value={t} onChangeText={x => { setT(x); const m = toMin(x); if (m != null) onChange(m); }} placeholder="09:00" placeholderTextColor={c.mu} keyboardType="numbers-and-punctuation" maxLength={5}
    style={{ width, height: 42, borderRadius: 12, borderWidth: 1, borderColor: toMin(t) == null && t ? c.bad : c.line2, backgroundColor: c.card, color: c.ink, textAlign: "center", fontFamily: F.s, fontSize: 15 }} />;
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
              <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: h ? c.or : "transparent", borderWidth: 2, borderColor: h ? c.or : c.line2, alignItems: "center", justifyContent: "center" }}>
                {h ? <Icon name="check" size={14} color={c.onOr} /> : null}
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

// address of the venue point: our server first (cached), and if it has none, OpenStreetMap straight from the phone
async function addrOf(p, lang) {
  try { const r = await api(`/geo?lat=${p.lat}&lng=${p.lng}&lang=${lang}`); if (r.address || r.city) return r; } catch {}
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${p.lat}&lon=${p.lng}&accept-language=${lang},ru,en`,
      { headers: { "User-Agent": "navbat-app/1.0 (venue address lookup)" }, signal: AbortSignal.timeout(8000) });
    const d = await r.json(), a = d.address || {};
    const mah = /махалл|mahall/i.test(a.city || "") ? a.city : null;   // OSM sometimes tags a mahalla as a city
    const street = a.road || a.pedestrian || a.footway || a.neighbourhood || a.quarter || mah || a.suburb || null;
    return { address: street ? [street, a.house_number].filter(Boolean).join(", ") : null, city: (mah ? null : a.city) || a.town || a.state || (a["ISO3166-2-lvl4"] === "UZ-TK" ? (lang === "uz" ? "Toshkent" : "Ташкент") : null), place: d.name && d.name !== street ? d.name : null };
  } catch { return null; }
}

// point on the map: the pin stays in the centre, the owner moves the map, sees the address and confirms "yes, it's here"
export function PointPicker({ point, onChange, required, onAddress, error, height = 300 }) {
  const { T, lang } = useApp();
  const c = useTheme();
  const [cur, setCur] = useState(point || null);
  const [geo, setGeo] = useState(null), [geoBusy, setGeoBusy] = useState(false), [used, setUsed] = useState(false);
  const tm = useRef(null), seq = useRef(0);
  const same = point && cur && Math.abs(point.lat - cur.lat) < 2e-5 && Math.abs(point.lng - cur.lng) < 2e-5;
  const move = p => {
    setCur(p); clearTimeout(tm.current);
    const n = ++seq.current; setGeoBusy(true);
    tm.current = setTimeout(() => addrOf(p, lang).then(r => { if (n !== seq.current) return; setGeo(r); setUsed(!!(r && (r.address || r.city)) && onAddress?.(r, true) === true); }).catch(() => n === seq.current && setGeo(null)).finally(() => n === seq.current && setGeoBusy(false)), 600);
  };
  useEffect(() => () => clearTimeout(tm.current), []);
  const addr = geo && [geo.address, geo.city].filter(Boolean).join(", ");
  return (
    <View>
      <Txt size={13.5} mu style={{ marginBottom: 10, lineHeight: 19 }}>{T.pointHint}</Txt>
      <View style={{ borderRadius: 24, borderWidth: error && !point ? 2 : 0, borderColor: c.bad, padding: error && !point ? 2 : 0 }}>
        <MapView height={height} centerPin autoMe center={point ? [point.lat, point.lng] : undefined} onMove={move} />
      </View>
      <View style={[{ marginTop: 10, padding: 14, borderRadius: 18, backgroundColor: c.card, borderWidth: c.dark ? 1 : 0, borderColor: c.line, gap: 10 }, lift(c)]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="map-pin" size={18} color={c.orT} />
          <Txt w="m" size={14.5} style={{ flex: 1 }} lines={2}>{geoBusy ? T.addrLoading : addr || (geo?.place) || T.addrNone}</Txt>
        </View>
        {onAddress && geo?.address && !geoBusy && !used ? <Press onPress={() => { onAddress(geo); setUsed(true); }} style={{ alignSelf: "flex-start" }}><Txt w="s" size={14} color={c.orT}>{T.addrUse}</Txt></Press> : null}
        {same ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 46, justifyContent: "center", borderRadius: 14, backgroundColor: c.okSoft || c.soft }}>
          <Icon name="check-circle" size={18} color={c.ok} /><Txt w="s" size={15} color={c.ok}>{T.pointOk}</Txt>
        </View> : <Btn icon="check" title={T.pointHere} onPress={() => cur && onChange(cur)} disabled={!cur} />}
        {point && !same ? <Txt size={12.5} color={c.warn} center>{T.pointMoved}</Txt> : null}
        {point && !required ? <Btn small kind="mu" icon="x" title={T.logoDel} onPress={() => onChange(null)} /> : null}
      </View>
      {error && !point ? <Txt size={13} color={c.bad} style={{ marginTop: 6, marginLeft: 2 }}>{error}</Txt> : null}
    </View>
  );
}

// tables of a cafe: seats per table, add / remove
export function TablesEditor({ tables, onChange }) {
  const { T } = useApp();
  const c = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {tables.map((n, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 16, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
          <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.soft, alignItems: "center", justifyContent: "center" }}><Txt w="b" size={15} color={c.oink}>{i + 1}</Txt></View>
          <Txt w="m" size={14} lines={2} style={{ flex: 1 }}>{T.seats}</Txt>
          <Stepper size="s" value={n} min={1} max={50} label={T.tableN(i + 1)} onChange={x => onChange(tables.map((y, j) => j === i ? x : y))} />
          <Press onPress={() => onChange(tables.filter((_, j) => j !== i))} disabled={tables.length <= 1} accessibilityLabel={T.del + " " + T.tableN(i + 1)}
            style={{ width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.badSoft }}><Icon name="trash-2" size={16} color={c.bad} /></Press>
        </View>
      ))}
      <Btn small kind="soft" icon="plus" title={T.addTable} onPress={() => onChange([...tables, tables.at(-1) || 2])} style={{ alignSelf: "flex-start", marginTop: 2 }} disabled={tables.length >= 100} />
    </View>
  );
}

export function ServiceRow({ s, onChange, onDelete, error }) {
  const { T } = useApp();
  const c = useTheme();
  // duration is kept in minutes; the owner types it in minutes or hours (1,5 h = 90 min)
  const [unit, setUnit] = useState(() => s.duration >= 60 && s.duration % 30 === 0 ? "h" : "m");
  const show = d => !d ? "" : unit === "h" ? String(+(d / 60).toFixed(2)).replace(".", ",") : String(d);
  const [txt, setTxt] = useState(() => show(s.duration));
  const toMins = (x, u) => { const n = parseFloat(String(x).replace(",", ".")); return Number.isFinite(n) && n > 0 ? Math.round(u === "h" ? n * 60 : n) : 0; };
  const setDur = (x, u = unit) => { setTxt(x); onChange({ ...s, duration: Math.min(toMins(x, u), 600) }); };
  const pickUnit = u => { if (u === unit) return; setUnit(u); const d = s.duration || 0; const t = !d ? "" : u === "h" ? String(+(d / 60).toFixed(2)).replace(".", ",") : String(d); setTxt(t); };
  // another service moved into this row (a row above was deleted): show its value
  useEffect(() => { if (toMins(txt, unit) !== (s.duration || 0) && !(s.duration === 600 && toMins(txt, unit) > 600)) setTxt(show(s.duration)); }, [s.duration]);
  const bad = s.duration > 0 && s.duration < 5;
  const inp = { height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.line2, backgroundColor: c.card, color: c.ink, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16 };
  const lbl = t => <Txt w="m" size={12.5} mu style={{ marginBottom: 5, marginLeft: 2 }}>{t}</Txt>;
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: 18, backgroundColor: c.card2, borderWidth: 1, borderColor: c.line }}>
      <View>
        {lbl(T.svcName)}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput onFocus={kbFocus} value={s.name} onChangeText={name => onChange({ ...s, name })} placeholder={T.svcNamePh} placeholderTextColor={error ? c.bad : c.mu} style={[inp, { flex: 1 }, error && { borderWidth: 2, borderColor: c.bad, backgroundColor: c.badSoft }]} maxLength={60} />
          {onDelete ? <Press onPress={onDelete} accessibilityLabel={T.del} style={{ width: 48, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.badSoft }}><Icon name="trash-2" size={17} color={c.bad} /></Press> : null}
        </View>
      </View>
      <View>
        {lbl(T.svcHowLong)}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput onFocus={kbFocus} value={txt} onChangeText={x => setDur(x.replace(/[^\d.,]/g, ""))} placeholder={unit === "h" ? "1,5" : "30"} placeholderTextColor={c.mu} keyboardType="decimal-pad"
            style={[inp, { flex: 1 }, bad && { borderWidth: 2, borderColor: c.bad }]} maxLength={5} />
          <View style={{ flexDirection: "row", backgroundColor: c.seg, borderRadius: 12, padding: 3, gap: 3 }}>
            {[["m", T.unitMin], ["h", T.unitHour]].map(([k, t]) => (
              <Press key={k} onPress={() => pickUnit(k)} accessibilityRole="radio" accessibilityState={{ checked: unit === k }}
                style={{ minWidth: 58, height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, backgroundColor: unit === k ? c.card : "transparent" }}>
                <Txt w={unit === k ? "b" : "m"} size={14.5} color={unit === k ? c.ink : c.mu}>{t}</Txt>
              </Press>))}
          </View>
        </View>
        <Txt size={12.5} color={bad ? c.bad : c.mu} style={{ marginTop: 5, marginLeft: 2 }}>{bad ? T.svcDurMin : s.duration ? T.svcDurIs(s.duration) : T.svcDurHint}</Txt>
      </View>
      <View>
        {lbl(T.svcPrice)}
        <TextInput onFocus={kbFocus} value={s.price ? String(s.price) : ""} onChangeText={x => onChange({ ...s, price: +x.replace(/\D/g, "") || 0 })} placeholder={T.svcPricePh} placeholderTextColor={c.mu} keyboardType="number-pad" style={inp} maxLength={9} />
      </View>
    </View>
  );
}

// category (one) + subcategories (any number) + "not mine" → a suggestion for the admin
export function CatPicker({ category, subs = [], onChange, own, onOwn }) {
  const { T, lang, allCats } = useApp();
  const c = useTheme();
  const [ownOpen, setOwnOpen] = useState(!!own);
  const list = allCats?.length ? allCats : CATS.map(k => ({ k, subs: [] }));
  const cur = list.find(x => x.k === category);
  const toggle = k => onChange({ category, subs: subs.includes(k) ? subs.filter(x => x !== k) : [...subs, k] });
  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {list.map(x => {
          const on = category === x.k, col = catColor(c, x.k);
          return (
            <Press key={x.k} onPress={() => onChange({ category: x.k, subs: on ? subs : [] })} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[{ width: "31.5%", minHeight: 92, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 7,
                backgroundColor: on ? col.bg : c.card, borderWidth: 1.5, borderColor: on ? col.fg : c.dark ? c.line : "transparent" }, !on && lift(c)]}>
              <CatIcon k={x.k} size={38} icon={19} on={on} />
              <Txt w={on ? "b" : "m"} size={12.5} center lines={2} color={on ? col.fg : c.ink} style={{ lineHeight: 15 }}>{x[lang] || catName(lang, x.k)}</Txt>
            </Press>
          );
        })}
      </View>
      {cur ? <>
        <Txt w="b" size={16} style={{ marginTop: 20 }}>{T.subsTitle}</Txt>
        <Txt size={13.5} mu style={{ marginTop: 4, marginBottom: 12, lineHeight: 19 }}>{T.subsSub}</Txt>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(cur.subs || []).map(s => <Chip key={s.k} title={s[lang]} icon={subs.includes(s.k) ? "check" : undefined} on={subs.includes(s.k)} onPress={() => toggle(s.k)} />)}
          {onOwn ? <Chip title={T.subsOwn} icon="plus" on={ownOpen} onPress={() => { setOwnOpen(!ownOpen); if (ownOpen) onOwn(""); }} /> : null}
        </View>
        {ownOpen && onOwn ? <Field style={{ marginTop: 12 }} value={own} onChangeText={onOwn} placeholder={T.subsOwnPh} maxLength={40} hint={T.subsOwnSent} /> : null}
      </> : null}
    </View>
  );
}

// QR + link + copy / share / print: after creating a venue and in the venue's QR sheet
export function VenueShare({ name, extra, qrSize = 230 }) {
  const { T, toast } = useApp();
  const c = useTheme();
  const acts = [
    ["copy", T.copy, async () => { await Clipboard.setStringAsync(extra.link); toast(T.copied); }],
    ["share-2", T.share, () => Share.share({ message: `${name}: ${extra.link}` })],
    ...(extra.card ? [["printer", T.printCard, () => openWeb(extra.card, T.printCard)]] : []),
  ];
  return (
    <View style={{ alignItems: "center" }}>
      <View style={{ padding: 14, borderRadius: 24, backgroundColor: "#fff", borderWidth: 1, borderColor: c.line }}>
        {extra.qr ? <Image source={{ uri: extra.qr }} style={{ width: qrSize, height: qrSize }} contentFit="contain" /> : <View style={{ width: qrSize, height: qrSize, alignItems: "center", justifyContent: "center" }}><Icon name="wifi-off" size={26} color="#8A91A3" /></View>}
      </View>
      {extra.link ? <Txt w="s" size={14} mu center style={{ marginTop: 12 }} selectable>{extra.link}</Txt> : null}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 16, alignSelf: "stretch" }}>
        {acts.map(([ic, t, f]) => (
          <Press key={ic} onPress={f} disabled={!extra.link} accessibilityRole="button" style={{ flex: 1, minHeight: 74, borderRadius: 18, backgroundColor: c.soft, alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4 }}>
            <Icon name={ic} size={20} color={c.oink} /><Txt w="s" size={13} color={c.oink} center lines={2}>{t}</Txt>
          </Press>
        ))}
      </View>
    </View>
  );
}
