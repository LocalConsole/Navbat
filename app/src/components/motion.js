// Motion kit. Native-driver Animated only (no extra deps). Every effect respects the system
// "Remove animations" setting: movement is dropped, a short fade stays so state changes still read.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, View } from "react-native";
import { useTheme } from "../lib/theme";

export const OUT = Easing.bezier(0.16, 1, 0.3, 1); // confident deceleration

let reducedNow = false;
AccessibilityInfo.isReduceMotionEnabled?.().then(v => { reducedNow = !!v; }).catch(() => {});
export function useReduced() {
  const [r, setR] = useState(reducedNow);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(v => { reducedNow = !!v; setR(!!v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", v => { reducedNow = !!v; setR(!!v); });
    return () => sub?.remove?.();
  }, []);
  return r;
}

// Arrive once: fade + short rise. `i` staggers siblings of a list (capped so long lists never wait).
export function Appear({ i = 0, dy = 12, delay = 0, duration = 340, style, children }) {
  const a = useRef(new Animated.Value(0)).current;
  const reduced = useReduced();
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: reduced ? 160 : duration, delay: delay + Math.min(i, 7) * 45, easing: OUT, useNativeDriver: true }).start();
  }, []);
  const ty = reduced ? 0 : a.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] });
  return <Animated.View style={[style, { opacity: a, transform: [{ translateY: ty }] }]}>{children}</Animated.View>;
}

// Placeholder blocks while the first data arrives: one shared slow pulse, not a sweeping shimmer.
const pulse = new Animated.Value(0);
let pulsing = 0;
function usePulse() {
  useEffect(() => {
    if (pulsing++ === 0) Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ])).start();
    return () => { if (--pulsing === 0) pulse.stopAnimation(); };
  }, []);
  return pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
}
export function Bone({ w = "100%", h = 14, r = 8, style }) {
  const c = useTheme();
  const o = usePulse();
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: c.dark ? "#2A2622" : "#E7E4DF", opacity: o }, style]} />;
}
// A list-row skeleton shaped like the real venue card, so nothing jumps when data lands.
export function CardBone() {
  const c = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 22, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
      <Bone w={56} h={56} r={18} />
      <View style={{ flex: 1, gap: 8 }}><Bone w="70%" h={15} /><Bone w="45%" h={12} /><Bone w="55%" h={12} /></View>
    </View>
  );
}

// Pop in with a small overshoot-free scale: used for success marks.
export function Pop({ delay = 0, from = 0.6, style, children }) {
  const a = useRef(new Animated.Value(0)).current;
  const reduced = useReduced();
  useEffect(() => { Animated.timing(a, { toValue: 1, duration: reduced ? 160 : 460, delay, easing: OUT, useNativeDriver: true }).start(); }, []);
  const sc = reduced ? 1 : a.interpolate({ inputRange: [0, 1], outputRange: [from, 1] });
  return <Animated.View style={[style, { opacity: a, transform: [{ scale: sc }] }]}>{children}</Animated.View>;
}

// Sliding selection thumb for segmented controls and the tab bar.
export function useSlide(index, count, gap = 0, pad = 0) {
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(index)).current;
  const reduced = useReduced();
  useEffect(() => {
    if (reduced) x.setValue(index);
    else Animated.spring(x, { toValue: index, useNativeDriver: true, speed: 18, bounciness: 0 }).start();
  }, [index, reduced]);
  const item = w ? (w - pad * 2 - gap * (count - 1)) / count : 0;
  const translateX = x.interpolate({ inputRange: [0, Math.max(1, count - 1)], outputRange: [0, Math.max(1, count - 1) * (item + gap)] });
  return { onLayout: e => setW(e.nativeEvent.layout.width), item, thumb: { position: "absolute", top: pad, bottom: pad, left: pad, width: item, transform: [{ translateX }], opacity: w ? 1 : 0 } };
}
