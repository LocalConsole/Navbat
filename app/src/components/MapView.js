// Map in a WebView: MapLibre GL + free OpenFreeMap tiles (no key). Needs internet for tiles.
// Modes: show venues (tap a pin → onSelect(id)) or pick a point (tap the map → onPick({lat, lng})).
import React, { useMemo, useRef, useEffect, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { useTheme } from "../lib/theme";
import { useApp } from "../lib/store";
import { Icon, Txt, Btn } from "./ui";

const html = (dark, center, zoom) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css" rel="stylesheet"><script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script>
<style>html,body,#m{margin:0;height:100%;background:${dark ? "#12100E" : "#F2F2F0"}}.pin{width:34px;height:34px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);background:#EA580C;border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}
.pin b{transform:rotate(45deg);color:#fff;font:700 13px system-ui}.me{width:16px;height:16px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.2)}
.maplibregl-ctrl-attrib{font-size:10px}</style></head><body><div id="m"></div><script>
const post=d=>window.ReactNativeWebView.postMessage(JSON.stringify(d));
const map=new maplibregl.Map({container:"m",style:"https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}",center:[${center[1]},${center[0]}],zoom:${zoom},pixelRatio:Math.min(window.devicePixelRatio||1,2),fadeDuration:0,attributionControl:{compact:true}});
let marks=[],pick=null,me=null;
function el(c,t){const d=document.createElement("div");d.className=c;if(t)d.innerHTML="<b>"+t+"</b>";return d}
window.setPoints=function(ps){marks.forEach(m=>m.remove());marks=ps.map(p=>{const e=el("pin",p.label||"");e.onclick=ev=>{ev.stopPropagation();post({type:"venue",id:p.id})};return new maplibregl.Marker({element:e,anchor:"bottom"}).setLngLat([p.lng,p.lat]).addTo(map)});
 if(ps.length>1){const b=new maplibregl.LngLatBounds();ps.forEach(p=>b.extend([p.lng,p.lat]));map.fitBounds(b,{padding:60,maxZoom:15,duration:0})}};
window.setPick=function(p){if(pick)pick.remove();pick=p?new maplibregl.Marker({element:el("pin","●"),anchor:"bottom"}).setLngLat([p.lng,p.lat]).addTo(map):null};
window.setMe=function(p,fly){if(me)me.remove();me=new maplibregl.Marker({element:el("me")}).setLngLat([p.lng,p.lat]).addTo(map);if(fly)map.flyTo({center:[p.lng,p.lat],zoom:15})};
map.on("click",e=>post({type:"tap",lat:e.lngLat.lat,lng:e.lngLat.lng}));
map.on("load",()=>post({type:"ready"}));
</script></body></html>`;

export default function MapView({ points = [], pick, me, onSelect, onPick, center, zoom = 12, height = 360, flyMe }) {
  const c = useTheme();
  const { T } = useApp();
  const ref = useRef(null);
  const [gen, setGen] = useState(0); // remount counter after a WebView renderer crash
  const [dead, setDead] = useState(false);
  const ready = useRef(false);
  const start = useMemo(() => center || (pick ? [pick.lat, pick.lng] : points[0] ? [points[0].lat, points[0].lng] : [41.3111, 69.2797]), []);
  const src = useMemo(() => ({ html: html(c.dark, start, pick ? 16 : zoom), baseUrl: "https://navbat.local/" }), [c.dark]);
  const push = () => {
    if (!ready.current || !ref.current) return;
    ref.current.injectJavaScript(`setPoints(${JSON.stringify(points)});setPick(${JSON.stringify(pick || null)});${me ? `setMe(${JSON.stringify(me)},${!!flyMe});` : ""}true;`);
  };
  useEffect(push, [JSON.stringify(points), JSON.stringify(pick), JSON.stringify(me)]);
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
        style={{ backgroundColor: "transparent" }} overScrollMode="never" nestedScrollEnabled
        onMessage={e => { let d; try { d = JSON.parse(e.nativeEvent.data); } catch { return; }
          if (d.type === "ready") { ready.current = true; push(); }
          else if (d.type === "venue") onSelect?.(d.id);
          else if (d.type === "tap" && onPick) onPick({ lat: +d.lat.toFixed(6), lng: +d.lng.toFixed(6) }); }} />
    </View>
  );
}
