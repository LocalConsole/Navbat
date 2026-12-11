// Small set of building blocks in the Mini App style: soft cards, orange accent, Onest type.
import React, { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Dimensions, Easing, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import Feather from "@expo/vector-icons/Feather";
import MCI from "@expo/vector-icons/MaterialCommunityIcons";
import * as Haptics from "expo-haptics";
import { F, R, useTheme, lift, catColor } from "../lib/theme";
import { CAT_MCI, normCat } from "../lib/cats";
import { useApp } from "../lib/store";
import { Appear, OUT, Pop, useReduced, useSlide } from "./motion";

export const haptic = (k = "light") => Haptics.impactAsync(k === "medium" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
export const Icon = ({ name, size = 20, color, style }) => { const c = useTheme(); return <Feather name={name} size={size} color={color || c.ink} style={style} />; };

export function Txt({ style, w = "r", size = 16, color, mu, center, lines, children, ...p }) {
  const c = useTheme();
  return <Text numberOfLines={lines} style={[{ fontFamily: F[w], fontSize: size, color: color || (mu ? c.mu : c.ink), textAlign: center ? "center" : undefined, letterSpacing: size >= 24 ? -0.6 : size >= 18 ? -0.2 : 0 }, style]} {...p}>{children}</Text>;
}
export const H1 = p => <Txt w="x" size={30} style={{ lineHeight: 36 }} {...p} />;
export const H2 = p => <Txt w="b" size={21} {...p} />;
export const Label = ({ children, style }) => <Txt w="s" size={12.5} mu style={[{ textTransform: "uppercase", letterSpacing: 0.8, marginTop: 22, marginBottom: 10, marginLeft: 2 }, style]}>{children}</Txt>;

// size and position go to the outer Pressable (so flex / width % / margins work), the look to the inner view
const OUTER = ["flex", "flexGrow", "flexShrink", "flexBasis", "width", "alignSelf", "margin", "marginTop", "marginBottom", "marginLeft", "marginRight", "marginHorizontal", "marginVertical", "position", "left", "right", "top", "bottom"];
export function Press({ onPress, style, children, disabled, haptics = true, ...p }) {
  const a = useRef(new Animated.Value(1)).current;
  const to = v => Animated.spring(a, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  const flat = StyleSheet.flatten(style) || {}, outer = {}, inner = {};
  for (const k in flat) (OUTER.includes(k) ? outer : inner)[k] = flat[k];
  if (outer.flex != null || outer.flexGrow != null) inner.flexGrow = 1;
  return (
    <Pressable style={outer} disabled={disabled} onPress={e => { if (haptics) haptic(); onPress?.(e); }} onPressIn={() => to(0.975)} onPressOut={() => to(1)} {...p}>
      <Animated.View style={[{ transform: [{ scale: a }], opacity: disabled ? 0.5 : 1 }, inner]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Card({ style, children, onPress, pad = 16 }) {
  const c = useTheme();
  const st = [{ backgroundColor: c.card, borderRadius: R, borderWidth: c.dark ? 1 : 0, borderColor: c.line, padding: pad }, lift(c), style];
  return onPress ? <Press onPress={onPress} style={st}>{children}</Press> : <View style={st}>{children}</View>;
}

export function Btn({ title, onPress, kind = "or", icon, loading, disabled, small, style }) {
  const c = useTheme();
  const bg = { or: c.or, line: "transparent", soft: c.soft, red: c.badSoft, ghost: "transparent", mu: "transparent" }[kind];
  const fg = { or: c.onOr, line: c.ink, soft: c.oink, red: c.bad, ghost: c.orT, mu: c.mu }[kind];
  return (
    <Press onPress={onPress} disabled={disabled || loading} style={[{ height: small ? 42 : 54, borderRadius: small ? 14 : 18, backgroundColor: bg, borderWidth: kind === "line" ? 1.5 : 0, borderColor: c.line,
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: small ? 14 : 18 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <>{icon ? <Icon name={icon} size={small ? 16 : 19} color={fg} /> : null}<Txt w="b" size={small ? 14.5 : 16.5} color={fg}>{title}</Txt></>}
    </Press>
  );
}
export function Pill({ title, icon, onPress, kind, style }) {
  const c = useTheme();
  const col = kind === "red" ? c.bad : kind === "or" ? c.oink : c.ink;
  return (
    <Press onPress={onPress} style={[{ height: 36, paddingHorizontal: 13, borderRadius: 99, flexDirection: "row", alignItems: "center", gap: 6,
      backgroundColor: kind === "or" ? c.soft : "transparent", borderWidth: kind === "or" ? 0 : 1, borderColor: c.line }, style]}>
      {icon ? <Icon name={icon} size={15} color={col} /> : null}<Txt w="s" size={13.5} color={col}>{title}</Txt>
    </Press>
  );
}
export function Chip({ title, icon, on, onPress }) {
  const c = useTheme();
  return (
    <Press onPress={onPress} style={{ height: 40, paddingHorizontal: 14, borderRadius: 99, flexDirection: "row", alignItems: "center", gap: 7,
      backgroundColor: on ? c.or : c.card, borderWidth: 1, borderColor: on ? c.or : c.line }}>
      {icon ? <Icon name={icon} size={15} color={on ? c.onOr : c.mu} /> : null}<Txt w="m" size={14.5} color={on ? c.onOr : c.ink}>{title}</Txt>
    </Press>
  );
}

export function Field({ label, hint, error, style, multiline, onChangeText, ...p }) {
  const c = useTheme();
  const bad = !!error;
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      {label ? <Txt w="m" size={13.5} color={bad ? c.bad : c.mu} style={{ marginBottom: 7, marginLeft: 2 }}>{label}</Txt> : null}
      <TextInput placeholderTextColor={c.mu} multiline={multiline} onChangeText={onChangeText} {...p} onFocus={e => { kbFocus(); p.onFocus?.(e); }}
        style={{ minHeight: multiline ? 96 : 52, borderRadius: 16, borderWidth: bad ? 2 : 1, borderColor: bad ? c.bad : c.line2, backgroundColor: bad ? c.badSoft : c.card, color: c.ink, paddingHorizontal: bad ? 14 : 15,
          paddingTop: multiline ? 13 : 0, textAlignVertical: multiline ? "top" : "center", fontFamily: F.r, fontSize: 16 }} />
      {bad ? <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, marginLeft: 2 }}><Icon name="alert-circle" size={14} color={c.bad} /><Txt size={13} color={c.bad} style={{ flex: 1 }}>{error}</Txt></View>
        : hint ? <Txt size={12.5} mu style={{ marginTop: 6, marginLeft: 2 }}>{hint}</Txt> : null}
    </View>
  );
}

export function Seg({ items, value, onChange }) {
  const c = useTheme();
  const idx = Math.max(0, items.findIndex(([k]) => k === value));
  const s = useSlide(idx, items.length, 4, 4);
  return (
    <View onLayout={s.onLayout} style={{ flexDirection: "row", backgroundColor: c.seg, borderRadius: 14, padding: 4, gap: 4 }}>
      <Animated.View style={[s.thumb, { borderRadius: 11, backgroundColor: c.dark ? c.card2 : "#fff", shadowColor: c.shadow, shadowOpacity: c.dark ? 0 : 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: c.dark ? 0 : 1 }]} />
      {items.map(([k, t]) => (
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: value === k }} onPress={() => { if (value !== k) { haptic(); onChange(k); } }} style={{ flex: 1, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" }}>
          <Txt w={value === k ? "b" : "m"} size={13.5} color={value === k ? c.ink : c.mu} lines={1}>{t}</Txt>
        </Pressable>
      ))}
    </View>
  );
}

// Android draws the app under the keyboard (edge-to-edge), so the window does not shrink:
// give the scroll room for the keyboard and bring the focused field above it (on open and when focus moves).
const focusSubs = new Set();
export const kbFocus = () => focusSubs.forEach(f => f());
export function useKbScroll() {
  const ref = useRef(null), off = useRef(0), top = useRef(0);
  const [kb, setKb] = React.useState(0);
  useEffect(() => {
    const lift = () => setTimeout(() => {
      const inp = TextInput.State.currentlyFocusedInput?.();
      if (!inp || !ref.current || !top.current) return;
      inp.measureInWindow((x, y, w, h) => { const over = y + h + 28 - top.current; if (over > 0) ref.current?.scrollTo({ y: off.current + over, animated: true }); });
    }, 80);
    const s1 = Keyboard.addListener("keyboardDidShow", e => {
      const k = e.endCoordinates || {}, H = Dimensions.get("screen").height;
      top.current = k.screenY || H - (k.height || 0); setKb(H - top.current); lift();
    });
    const s2 = Keyboard.addListener("keyboardDidHide", () => { top.current = 0; setKb(0); });
    const onF = () => { if (top.current) lift(); };
    focusSubs.add(onF);
    return () => { s1.remove(); s2.remove(); focusSubs.delete(onF); };
  }, []);
  return { kb, scroll: { ref, onScroll: e => { off.current = e.nativeEvent.contentOffset.y; }, scrollEventThrottle: 32 } };
}

// space the floating tab bar takes (56 + paddings + gap); Screen adds the system inset itself
export const TAB_SPACE = 104;
export function Screen({ children, scroll = true, refresh, header, pad = 18, bottom = 24, style }) {
  const c = useTheme();
  const ins = useSafeAreaInsets();
  const { syncing, refresh: doRefresh } = useApp();
  const { kb, scroll: ks } = useKbScroll();
  // bottom: space under the content, above the system navigation bar (3-button bar or gesture line)
  const content = <View style={[{ paddingHorizontal: pad, paddingTop: header ? 0 : ins.top + 10, paddingBottom: bottom + ins.bottom + kb }, style]}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {header}
      {scroll ? <ScrollView {...ks} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        refreshControl={refresh !== false ? <RefreshControl refreshing={!!syncing && refresh === true} onRefresh={refresh === true || refresh === undefined ? doRefresh : refresh} tintColor={c.or} colors={[c.or]} progressBackgroundColor={c.card} /> : undefined}>{content}</ScrollView> : content}
      {/* content scrolls under the status bar: keep the clock and icons readable */}
      {!header && scroll ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: ins.top, backgroundColor: c.bg, opacity: 0.97 }} /> : null}
    </View>
  );
}

export function TopBar({ title, onBack, right }) {
  const c = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: ins.top + 6, paddingHorizontal: 10, paddingBottom: 6, flexDirection: "row", alignItems: "center", backgroundColor: c.bg, gap: 4 }}>
      {onBack ? <Press onPress={onBack} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}><Icon name="chevron-left" size={26} /></Press> : <View style={{ width: 8 }} />}
      <Txt w="b" size={18} lines={1} style={{ flex: 1 }}>{title}</Txt>
      {right}
    </View>
  );
}

const FILL = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 };
export function Sheet({ visible, onClose, children, title }) {
  const c = useTheme();
  const ins = useSafeAreaInsets();
  const reduced = useReduced();
  const [shown, setShown] = React.useState(visible);
  const a = useRef(new Animated.Value(0)).current;
  // Android: the modal is edge-to-edge, so the window does not resize for the keyboard; lift the sheet ourselves
  const [kb, setKb] = React.useState(0);
  useEffect(() => {
    if (Platform.OS !== "android" || !shown) return;
    const s1 = Keyboard.addListener("keyboardDidShow", e => { const k = e.endCoordinates || {}; setKb(Math.max(k.height || 0, k.screenY ? Dimensions.get("screen").height - k.screenY : 0)); });
    const s2 = Keyboard.addListener("keyboardDidHide", () => setKb(0));
    return () => { s1.remove(); s2.remove(); setKb(0); };
  }, [shown]);
  const open = () => Animated.timing(a, { toValue: 1, duration: reduced ? 150 : 380, easing: OUT, useNativeDriver: true }).start();
  useEffect(() => {
    if (visible) { if (shown) open(); else { a.setValue(0); setShown(true); } }
    else if (shown) Animated.timing(a, { toValue: 0, duration: reduced ? 120 : 220, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => setShown(false));
  }, [visible]);
  return (
    <Modal visible={shown} transparent animationType="none" onShow={open} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end", paddingBottom: kb }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Animated.View pointerEvents="none" style={{ ...FILL, backgroundColor: c.overlay, opacity: a }} />
        <Pressable style={FILL} onPress={onClose} accessibilityRole="button" accessibilityLabel="close" />
        <Animated.View style={{ backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 18, paddingTop: 10, paddingBottom: kb ? 16 : Math.max(ins.bottom, 16) + 12, maxHeight: "90%", marginTop: ins.top + 24,
          transform: [{ translateY: reduced ? 0 : a.interpolate({ inputRange: [0, 1], outputRange: [420, 0] }) }], opacity: reduced ? a : 1 }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: c.line2, alignSelf: "center", marginBottom: 14 }} />
          {title ? <H2 style={{ marginBottom: 14 }}>{title}</H2> : null}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const Star = ({ size = 14, color, on = true }) => { const c = useTheme(); return <MCI name={on ? "star" : "star-outline"} size={size} color={color || (on ? c.star : c.line)} />; };
function PickStar({ n, on, size, onPick }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => { if (on) Animated.sequence([Animated.timing(a, { toValue: 1.25, duration: 110, delay: (n - 1) * 40, useNativeDriver: true }), Animated.spring(a, { toValue: 1, speed: 20, bounciness: 6, useNativeDriver: true })]).start(); }, [on]);
  return <Press onPress={() => onPick(n)} style={{ padding: 4 }} accessibilityLabel={String(n)}><Animated.View style={{ transform: [{ scale: a }] }}><Star size={size} on={on} /></Animated.View></Press>;
}
export function Stars({ value = 0, size = 15, onPick, gap = 2 }) {
  return (
    <View style={{ flexDirection: "row", gap }}>
      {[1, 2, 3, 4, 5].map(n => onPick
        ? <PickStar key={n} n={n} on={n <= value} size={size} onPick={onPick} />
        : <Star key={n} size={size} on={n <= Math.round(value)} />)}
    </View>
  );
}

// Ticket tear: punched notches + a dotted perforation, the "navbat" queue-ticket motif.
export function Tear({ pad = 18, color = "rgba(255,255,255,0.35)", hole }) {
  const c = useTheme();
  const h = { width: 22, height: 22, borderRadius: 11, backgroundColor: hole || c.bg };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginHorizontal: -pad, marginVertical: 12 }}>
      <View style={[h, { marginLeft: -11 }]} />
      <View style={{ flex: 1, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8 }}>
        {Array.from({ length: 22 }, (_, i) => <View key={i} style={{ width: 5, height: 2, borderRadius: 1, backgroundColor: color }} />)}
      </View>
      <View style={[h, { marginRight: -11 }]} />
    </View>
  );
}

export function Empty({ icon, title, sub, children }) {
  const c = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: 44, paddingHorizontal: 18 }}>
      <Pop style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: c.soft, alignItems: "center", justifyContent: "center", marginBottom: 16 }}><Icon name={icon} size={28} color={c.orT} /></Pop>
      <Appear delay={90} style={{ alignItems: "center" }}>
        <Txt w="b" size={17} center>{title}</Txt>
        {sub ? <Txt mu center size={14.5} style={{ marginTop: 6, lineHeight: 21 }}>{sub}</Txt> : null}
        {children ? <View style={{ marginTop: 18 }}>{children}</View> : null}
      </Appear>
    </View>
  );
}

export function Avatar({ v, size = 56 }) {
  const c = useTheme();
  if (v.logo) return <Image source={{ uri: v.logo }} style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: c.soft }} contentFit="cover" transition={150} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: catColor(c, normCat(v.category)).bg, alignItems: "center", justifyContent: "center" }}>
      <Txt w="x" size={size * 0.38} color={catColor(c, normCat(v.category)).fg}>{(v.name || "?").trim()[0]?.toUpperCase()}</Txt>
    </View>
  );
}

export function Badge({ title, kind = "or" }) {
  const c = useTheme();
  const m = { or: [c.soft, c.oink], ok: [c.okSoft, c.ok], bad: [c.badSoft, c.bad], mu: [c.line, c.mu], warn: [c.warnSoft, c.warn] }[kind];
  return <View style={{ backgroundColor: m[0], borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" }}><Txt w="b" size={12} color={m[1]}>{title}</Txt></View>;
}

export function Toast() {
  const { toastMsg } = useApp();
  const c = useTheme();
  const ins = useSafeAreaInsets();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!toastMsg) return;
    Animated.sequence([Animated.spring(a, { toValue: 1, speed: 16, bounciness: 4, useNativeDriver: true }), Animated.delay(2400), Animated.timing(a, { toValue: 0, duration: 220, useNativeDriver: true })]).start();
  }, [toastMsg]);
  if (!toastMsg) return null;
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 18, right: 18, bottom: ins.bottom + 92, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
      <View style={{ backgroundColor: c.dark ? "#F4F6FA" : "#0E1120", borderRadius: 16, paddingVertical: 14, paddingHorizontal: 18 }}>
        <Txt w="m" size={15} color={c.dark ? "#0E1120" : "#fff"} center>{toastMsg.msg}</Txt>
      </View>
    </Animated.View>
  );
}

export function OfflineBar() {
  const { online, T, ops } = useApp();
  const c = useTheme();
  if (online && !ops.length) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.soft, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 14 }}>
      <Icon name={online ? "upload-cloud" : "wifi-off"} size={16} color={c.oink} />
      <Txt w="m" size={13.5} color={c.oink} style={{ flex: 1 }}>{online ? T.syncing : T.offline}</Txt>
    </View>
  );
}

// − n + (guests, seats). Big enough to hit, the number is read out by screen readers.
export function Stepper({ value, min = 1, max = 50, onChange, label, size = "m" }) {
  const c = useTheme();
  const h = size === "s" ? 40 : 48;
  const b = (d, icon, dis) => (
    <Press onPress={() => !dis && onChange(value + d)} disabled={dis} accessibilityLabel={(label || "") + (d > 0 ? " +" : " −")}
      style={{ width: h, height: h, borderRadius: h / 2.6, alignItems: "center", justifyContent: "center", backgroundColor: c.soft }}>
      <Icon name={icon} size={18} color={c.oink} />
    </Press>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }}>
      {b(-1, "minus", value <= min)}
      <Txt w="x" size={size === "s" ? 17 : 21} style={{ minWidth: 30 }} center>{value}</Txt>
      {b(1, "plus", value >= max)}
    </View>
  );
}

export const Divider = () => { const c = useTheme(); return <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: c.line, marginVertical: 4 }} />; };
export function Row({ icon, title, sub, right, onPress, danger }) {
  const c = useTheme();
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14 }}>
      {icon ? <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: danger ? c.badSoft : c.soft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={18} color={danger ? c.bad : c.orT} /></View> : null}
      <View style={{ flex: 1 }}><Txt w="m" size={15.5} color={danger ? c.bad : undefined}>{title}</Txt>{sub ? <Txt size={13} mu style={{ marginTop: 2 }}>{sub}</Txt> : null}</View>
      {right !== undefined ? right : onPress ? <Icon name="chevron-right" size={18} color={c.mu} /> : null}
    </View>
  );
  return onPress ? <Press onPress={onPress} haptics={false}>{body}</Press> : body;
}

// a rounded colour tile with the category icon
export function CatIcon({ k, size = 40, icon = 20, on }) {
  const c = useTheme();
  const col = catColor(c, normCat(k));
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: on ? col.fg : col.bg, alignItems: "center", justifyContent: "center" }}>
      <MCI name={CAT_MCI[normCat(k)] || "shape-outline"} size={icon} color={on ? (c.dark ? "#0B0D12" : "#fff") : col.fg} />
    </View>
  );
}
