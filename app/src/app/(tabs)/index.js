// Find: search, categories, list or map, "nearby" (location stays on the phone).
import React, { useMemo, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { router } from "expo-router";
import * as Location from "expo-location";
import { useApp } from "../../lib/store";
import { useTheme, F } from "../../lib/theme";
import { CATS, CAT_ICON, CAT_NAMES } from "../../lib/i18n";
import { km, money } from "../../lib/fmt";
import { Avatar, Card, Chip, Empty, H1, Icon, OfflineBar, Screen, Seg, Star, Txt } from "../../components/ui";
import MapView from "../../components/MapView";
import { Appear, CardBone } from "../../components/motion";

export default function Find() {
  const { T, lang, catalog, toast, syncing } = useApp();
  const c = useTheme();
  const [q, setQ] = useState(""), [cat, setCat] = useState(null), [mode, setMode] = useState("list"), [me, setMe] = useState(null), [locBusy, setLocBusy] = useState(false);

  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let vs = Object.values(catalog).filter(v => v.active && (!cat || v.category === cat) &&
      words.every(w => [v.name, v.city, v.address, CAT_NAMES[lang][v.category], ...v.services.map(s => s.name)].join(" ").toLowerCase().includes(w)));
    vs = vs.map(v => ({ ...v, km: me && v.lat != null ? km(me, v) : null, from: Math.min(...v.services.map(s => s.price || 0)) }));
    return me ? vs.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9)) : vs.sort((a, b) => (b.ratingN ? b.rating : 0) - (a.ratingN ? a.rating : 0) || b.id - a.id);
  }, [catalog, q, cat, me, lang]);

  const near = async () => {
    if (me) { setMe(null); return; }
    setLocBusy(true);
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) { toast(T.locDenied); return; }
      const pos = await Location.getLastKnownPositionAsync() || await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch { toast(T.locDenied); } finally { setLocBusy(false); }
  };

  return (
    <Screen bottom={120}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 18 }}>
        <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: c.or }} /><Txt w="x" size={20}>navbat</Txt>
      </View>
      <H1 style={{ marginBottom: 16 }}>{T.hello}</H1>
      <OfflineBar />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 54, borderRadius: 18, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, paddingHorizontal: 16 }}>
        <Icon name="search" size={19} color={c.mu} />
        <TextInput value={q} onChangeText={setQ} placeholder={T.search} placeholderTextColor={c.mu} returnKeyType="search"
          style={{ flex: 1, fontFamily: F.r, fontSize: 16, color: c.ink, height: "100%" }} />
        {q ? <Icon name="x" size={18} color={c.mu} onPress={() => setQ("")} /> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginTop: 14 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
        <Chip title={T.near} icon="navigation" on={!!me} onPress={near} />
        <Chip title={T.all} on={!cat} onPress={() => setCat(null)} />
        {CATS.map(k => <Chip key={k} title={CAT_NAMES[lang][k]} icon={CAT_ICON[k]} on={cat === k} onPress={() => setCat(cat === k ? null : k)} />)}
      </ScrollView>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 16, marginBottom: 14, gap: 12 }}>
        <Txt w="s" size={13} mu style={{ flex: 1 }}>{locBusy ? "…" : me ? T.locOff : ""}</Txt>
        <View style={{ width: 170 }}><Seg items={[["list", T.list], ["map", T.map]]} value={mode} onChange={setMode} /></View>
      </View>

      {mode === "map" ? (
        <MapView height={480} points={list.filter(v => v.lat != null).map(v => ({ id: v.id, lat: v.lat, lng: v.lng, label: v.rating ? v.rating.toFixed(1) : "" }))}
          me={me} flyMe={!!me} onSelect={id => router.push("/venue/" + id)} />
      ) : list.length ? (
        <View style={{ gap: 10 }}>
          {list.map((v, i) => (
            <Appear key={v.id} i={i}><Card pad={14} onPress={() => router.push("/venue/" + v.id)} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <Avatar v={v} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt w="s" size={16.5} lines={1}>{v.name}</Txt>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 }}>
                  <Icon name={CAT_ICON[v.category]} size={13} color={c.mu} />
                  <Txt size={13.5} mu lines={1} style={{ flexShrink: 1 }}>{CAT_NAMES[lang][v.category]}</Txt>
                  {v.ratingN ? <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}><Star size={13} /><Txt w="s" size={13.5} color={c.star}>{v.rating.toFixed(1)}</Txt></View> : null}
                </View>
                <Txt size={13.5} mu lines={1} style={{ marginTop: 2 }}>{v.km != null ? `${T.km(v.km)} · ` : ""}{v.address || v.city || ""}</Txt>
              </View>
              {v.from ? <View style={{ backgroundColor: c.soft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 }}><Txt w="b" size={12.5} color={c.oink}>{T.from(money(v.from, T).replace(" " + T.sum, ""))}</Txt></View> : null}
            </Card></Appear>
          ))}
        </View>
      ) : syncing && !Object.keys(catalog).length ? <View style={{ gap: 10 }}>{[0, 1, 2, 3].map(k => <CardBone key={k} />)}</View>
        : <Empty icon="search" title={T.none} sub={T.noneSub} />}
    </Screen>
  );
}
