// Find: search, category tiles → subcategory chips (only non-empty ones), list or map, "nearby" (location stays on the phone).
import React, { useMemo, useState } from "react";
import { Dimensions, ScrollView, TextInput, View } from "react-native";
import { router } from "expo-router";
import * as Location from "expo-location";
import { useApp } from "../../lib/store";
import { useTheme, F, catColor, lift } from "../../lib/theme";
import { catName, filterTree, normCat, subNames, subsList } from "../../lib/cats";
import { km, money } from "../../lib/fmt";
import { Avatar, Card, CatIcon, Chip, Empty, H1, Icon, OfflineBar, Press, Screen, Seg, Star, Txt, TAB_SPACE } from "../../components/ui";
import MapView from "../../components/MapView";
import { Appear, CardBone } from "../../components/motion";

export default function Find() {
  const { T, lang, catalog, tree, allCats, toast, syncing } = useApp();
  const c = useTheme();
  const [q, setQ] = useState(""), [cat, setCat] = useState(null), [sub, setSub] = useState(null), [mode, setMode] = useState("list"), [me, setMe] = useState(null), [locBusy, setLocBusy] = useState(false);
  const cats = useMemo(() => filterTree(tree, catalog, allCats), [tree, catalog, allCats]);
  const subs = cats.find(x => x.k === cat)?.subs || [];

  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let vs = Object.values(catalog).filter(v => v.active && (!cat || normCat(v.category) === cat) && (!sub || subsList(v).includes(sub)) &&
      words.every(w => [v.name, v.city, v.address, catName(lang, v.category, allCats), ...subNames(lang, v.category, v.subs, allCats), ...v.services.map(s => s.name)].join(" ").toLowerCase().includes(w)));
    vs = vs.map(v => ({ ...v, km: me && v.lat != null ? km(me, v) : null, from: Math.min(...v.services.map(s => s.price || 0)) }));
    return me ? vs.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9)) : vs.sort((a, b) => (b.ratingN ? b.rating : 0) - (a.ratingN ? a.rating : 0) || b.id - a.id);
  }, [catalog, q, cat, sub, me, lang, allCats]);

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
  const pickCat = k => { setSub(null); setCat(cat === k ? null : k); };

  return (
    <Screen bottom={TAB_SPACE}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 16 }}>
        <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: c.or, alignItems: "center", justifyContent: "center" }}><Icon name="clock" size={16} color={c.onOr} /></View>
        <Txt w="x" size={20}>navbat</Txt>
      </View>
      <H1 style={{ marginBottom: 16 }}>{T.hello}</H1>
      <OfflineBar />
      <View style={[{ flexDirection: "row", alignItems: "center", gap: 10, height: 56, borderRadius: 18, backgroundColor: c.card, borderWidth: 1, borderColor: c.dark ? c.line2 : c.line, paddingHorizontal: 16 }, lift(c)]}>
        <Icon name="search" size={19} color={c.orT} />
        <TextInput value={q} onChangeText={setQ} placeholder={T.search} placeholderTextColor={c.mu} returnKeyType="search"
          style={{ flex: 1, fontFamily: F.r, fontSize: 16, color: c.ink, height: "100%" }} />
        {q ? <Press onPress={() => setQ("")} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -10 }}><Icon name="x" size={18} color={c.mu} /></Press> : null}
      </View>

      {cats.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginTop: 16 }} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 4, gap: 10 }}>
          {cats.map(x => {
            const on = cat === x.k, col = catColor(c, x.k);
            return (
              <Press key={x.k} onPress={() => pickCat(x.k)} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={[{ width: 86, paddingVertical: 12, borderRadius: 20, alignItems: "center", gap: 8, backgroundColor: on ? col.bg : c.card, borderWidth: 1.5, borderColor: on ? col.fg : c.dark ? c.line : "transparent" }, !on && lift(c)]}>
                <CatIcon k={x.k} size={44} icon={22} on={on} />
                <Txt w={on ? "b" : "m"} size={12.5} center lines={2} color={on ? col.fg : c.ink} style={{ paddingHorizontal: 4, lineHeight: 15 }}>{x[lang] || catName(lang, x.k)}</Txt>
              </Press>
            );
          })}
        </ScrollView>
      ) : null}
      {cat && subs.length > 1 ? (
        <Appear><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginTop: 12 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
          <Chip title={T.allSubs} on={!sub} onPress={() => setSub(null)} />
          {subs.map(s => <Chip key={s.k} title={s[lang]} on={sub === s.k} onPress={() => setSub(sub === s.k ? null : s.k)} />)}
        </ScrollView></Appear>
      ) : null}

      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 16, marginBottom: 14, gap: 10 }}>
        <Chip title={T.near} icon="navigation" on={!!me} onPress={near} />
        <Txt w="s" size={13} mu style={{ flex: 1 }} lines={1}>{locBusy ? "…" : ""}</Txt>
        <View style={{ width: 160 }}><Seg items={[["list", T.list], ["map", T.map]]} value={mode} onChange={setMode} /></View>
      </View>

      {mode === "map" ? (
        <MapView height={Math.max(280, Math.min(520, Dimensions.get("window").height - 530))} points={list.filter(v => v.lat != null).map(v => ({ id: v.id, lat: v.lat, lng: v.lng, label: v.rating ? v.rating.toFixed(1) : "" }))}
          me={me} flyMe={!!me} autoMe onMe={setMe} onSelect={id => router.push("/venue/" + id)} />
      ) : list.length ? (
        <View style={{ gap: 12 }}>
          {list.map((v, i) => {
            const sn = subNames(lang, v.category, v.subs, allCats);
            return (
              <Appear key={v.id} i={i}><Card pad={14} onPress={() => router.push("/venue/" + v.id)} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                <Avatar v={v} size={60} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w="b" size={16.5} lines={1}>{v.name}</Txt>
                  <Txt size={13.5} lines={1} color={catColor(c, normCat(v.category)).fg} w="s" style={{ marginTop: 3 }}>{sn.length ? sn.slice(0, 2).join(" · ") : catName(lang, v.category, allCats)}</Txt>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                    {v.ratingN ? <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}><Star size={13} /><Txt w="b" size={13.5} color={c.ink}>{v.rating.toFixed(1)}</Txt></View> : null}
                    <Txt size={13.5} mu lines={1} style={{ flexShrink: 1 }}>{v.km != null ? `${T.km(v.km)} · ` : ""}{v.address || v.city || ""}</Txt>
                  </View>
                </View>
                {v.from ? <View style={{ backgroundColor: c.soft, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}><Txt w="b" size={12.5} color={c.oink}>{T.from(money(v.from, T).replace(" " + T.sum, ""))}</Txt></View> : null}
              </Card></Appear>
            );
          })}
        </View>
      ) : syncing && !Object.keys(catalog).length ? <View style={{ gap: 10 }}>{[0, 1, 2, 3].map(k => <CardBone key={k} />)}</View>
        : <Empty icon="search" title={T.none} sub={T.noneSub} />}
    </Screen>
  );
}
