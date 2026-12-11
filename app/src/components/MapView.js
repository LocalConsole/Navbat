// Map in a WebView: MapLibre GL + free OpenFreeMap tiles (no key). Needs internet for tiles.
// Modes: show venues (tap a pin → onSelect(id)) or pick a point: the pin stays in the centre, the map moves under it (onMove({lat, lng})).
// A round button finds "where I am" (blue dot). Links inside the map never open: it works only as a map.
import React, { useMemo, useRef, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { WebView } from "react-native-webview";
import * as Location from "expo-location";
import { useTheme, lift } from "../lib/theme";
import { useApp } from "../lib/store";
import { Icon, Txt, Btn, Press } from "./ui";

const html = (dark, center, zoom) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css" rel="stylesheet"><script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script>
<style>html,body,#m{margin:0;height:100%;background:${dark ? "#0B0D12" : "#F4F5F9"}}.pin{width:34px;height:34px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);background:#EA580C;border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}
.pin b{transform:rotate(45deg);color:#fff;font:700 13px system-ui}.me{width:16px;height:16px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.2)}
.maplibregl-ctrl-attrib{font-size:10px}${dark ? ".maplibregl-ctrl-attrib{background:rgba(11,13,18,.6)!important;color:#8a91a3}" : ""}.maplibregl-ctrl-attrib a{pointer-events:none;color:inherit;text-decoration:none}.maplibregl-ctrl-attrib-button{display:none}</style></head><body><div id="m"></div><script>
const post=d=>window.ReactNativeWebView.postMessage(JSON.stringify(d));
document.addEventListener("click",e=>{if(e.target.closest("a")){e.preventDefault();e.stopPropagation()}},true);
const map=new maplibregl.Map({container:"m",style:"https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}",center:[${center[1]},${center[0]}],zoom:${zoom},pixelRatio:Math.min(window.devicePixelRatio||1,2),fadeDuration:0,attributionControl:false});
map.addControl(new maplibregl.AttributionControl({compact:false}),"bottom-left");
let marks=[],pick=null,me=null;
function el(c,t){const d=document.createElement("div");d.className=c;if(t)d.innerHTML="<b>"+t+"</b>";return d}
window.setPoints=function(ps,fit){marks.forEach(m=>m.remove());marks=ps.map(p=>{const e=el("pin",p.label||"");e.onclick=ev=>{ev.stopPropagation();post({type:"venue",id:p.id})};return new maplibregl.Marker({element:e,anchor:"bottom"}).setLngLat([p.lng,p.lat]).addTo(map)});
 if(fit&&ps.length===1)map.jumpTo({center:[ps[0].lng,ps[0].lat],zoom:14});if(fit&&ps.length>1){const b=new maplibregl.LngLatBounds();ps.forEach(p=>b.extend([p.lng,p.lat]));map.fitBounds(b,{padding:60,maxZoom:15,duration:0})}};
window.setPick=function(p){if(pick)pick.remove();pick=p?new maplibregl.Marker({element:el("pin","●"),anchor:"bottom"}).setLngLat([p.lng,p.lat]).addTo(map):null};
window.setMe=function(p,fly){if(me)me.remove();me=p?new maplibregl.Marker({element:el("me")}).setLngLat([p.lng,p.lat]).addTo(map):null;if(p&&fly)map.flyTo({center:[p.lng,p.lat],zoom:Math.max(map.getZoom(),15)})};
window.goTo=function(p){map.flyTo({center:[p.lng,p.lat],zoom:Math.max(map.getZoom(),16)})};
const ctr=()=>{const c=map.getCenter();post({type:"move",lat:c.lat,lng:c.lng})};
map.on("click",e=>post({type:"tap",lat:e.lngLat.lat,lng:e.lngLat.lng}));
map.on("movestart",()=>post({type:"moving"}));
map.on("moveend",ctr);
map.on("load",()=>{post({type:"ready"});ctr()});
</script></body></html>`;

// "where am I": permission → last known (fast) → precise
export async function locateMe(ask = true) {
  const p = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  if (!p.granted) return null;
  const last = await Location.getLastKnownPositionAsync().catch(() => null);
  const pos = last || await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) };
}

export default function MapView({ points = [], pick, me: meProp, onSelect, onPick, onMove, onMe, center, zoom = 12, height = 360, flyMe, centerPin, autoMe }) {
  const c = useTheme();
  const { T, toast } = useApp();
  const ref = useRef(null);
  const [gen, setGen] = useState(0); // remount counter after a WebView renderer crash
  const [dead, setDead] = useState(false);
  const [meOwn, setMeOwn] = useState(null), [locBusy, setLocBusy] = useState(false), [moving, setMoving] = useState(false);
  const me = meProp || meOwn;
  const ready = useRef(false), fitted = useRef(false), fly = useRef(!!flyMe);
  const start = useMemo(() => center || (pick ? [pick.lat, pick.lng] : points[0] ? [points[0].lat, points[0].lng] : [41.3111, 69.2797]), []);
  const src = useMemo(() => ({ html: html(c.dark, start, pick || center ? 16 : zoom), baseUrl: "https://navbat.local/" }), [c.dark]);
  const js = s => ready.current && ref.current?.injectJavaScript(s + ";true;");
  const push = () => {
    if (!ready.current) return;
    const fit = !fitted.current && !pick && !centerPin; fitted.current = true;
    js(`setPoints(${JSON.stringify(points)},${fit});setPick(${centerPin ? "null" : JSON.stringify(pick || null)});setMe(${JSON.stringify(me || null)},${fly.current})`);
    fly.current = false;
  };
  useEffect(push, [JSON.stringify(points), JSON.stringify(pick), JSON.stringify(me)]);
  useEffect(() => { if (flyMe) fly.current = true; }, [flyMe]);
  // show "where I am" right away when the permission is already given (no prompt)
  useEffect(() => { if (autoMe && !meProp) locateMe(false).then(p => { if (p) { fly.current = !pick && !center; setMeOwn(p); onMe?.(p); } }).catch(() => {}); }, []);
  const where = async () => {
    setLocBusy(true);
    try {
      const p = await locateMe(true);
      if (!p) toast(T.locDenied);
      else { fly.current = true; setMeOwn(p); onMe?.(p); if (JSON.stringify(p) === JSON.stringify(me)) js(`setMe(${JSON.stringify(p)},true)`); }
    } catch { toast(T.locDenied); }
    setLocBusy(false);
  };
  const gone = () => { ready.current = false; if (gen >= 2) setDead(true); else setGen(g => g + 1); };
  if (dead) return (
    <View style={{ height, borderRadius: 22, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, alignItems: "center", justifyContent: "center", gap: 12, padding: 20 }}>
      <Icon name="map" size={26} color={c.mu} />
      <Txt color={c.mu}>{T.mapFail}</Txt>
      <Btn title={T.retry} kind="soft" small onPress={() => { setGen(0); setDead(false); }} />
    </View>
  );
  return (
    <View style={{ height, borderRadius: 22, overflow: "hidden", backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
      <WebView key={gen} ref={ref} source={src} onRenderProcessGone={gone} onContentProcessDidTerminate={gone} originWhitelist={["*"]} javaScriptEnabled domStorageEnabled setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={r => r.url.startsWith("https://navbat.local") || r.url.startsWith("about:")}
        style={{ backgroundColor: "transparent" }} overScrollMode="never" nestedScrollEnabled
        onMessage={e => { let d; try { d = JSON.parse(e.nativeEvent.data); } catch { return; }
          if (d.type === "ready") { ready.current = true; push(); }
          else if (d.type === "venue") onSelect?.(d.id);
          else if (d.type === "moving") centerPin && setMoving(true);
          else if (d.type === "move") { setMoving(false); centerPin && onMove?.({ lat: +d.lat.toFixed(6), lng: +d.lng.toFixed(6) }); }
          else if (d.type === "tap") {
            if (centerPin) js(`goTo(${JSON.stringify({ lat: d.lat, lng: d.lng })})`);
            else onPick?.({ lat: +d.lat.toFixed(6), lng: +d.lng.toFixed(6) });
          } }} />
      {centerPin ? <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
        <View style={{ alignItems: "center", transform: [{ translateY: moving ? -26 : -19 }] }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.or, borderWidth: 3, borderColor: "#fff", alignItems: "center", justifyContent: "center", elevation: 4, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#fff" }} />
          </View>
          <View style={{ width: 3, height: 12, backgroundColor: c.or, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 }} />
        </View>
        <View style={{ position: "absolute", width: moving ? 10 : 6, height: 4, borderRadius: 3, backgroundColor: "rgba(0,0,0,.3)" }} />
      </View> : null}
      <Press onPress={where} accessibilityLabel={T.myLoc} style={[{ position: "absolute", right: 12, top: 12, width: 46, height: 46, borderRadius: 23, backgroundColor: c.card, borderWidth: c.dark ? 1 : 0, borderColor: c.line, alignItems: "center", justifyContent: "center" }, lift(c, 2)]}>
        {locBusy ? <ActivityIndicator color={c.orT} /> : <Icon name="navigation" size={19} color={me ? "#2563EB" : c.ink} />}
      </Press>
    </View>
  );
}
