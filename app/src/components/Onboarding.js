// First launch: what Navbat is, language, 16+ and consent (Google Play: both are required before anything is stored).
import React, { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { api } from "../lib/api";
import { DocBody, docTitle } from "./Doc";
import { Btn, Field, Icon, Press, Seg, Sheet, Txt, haptic } from "./ui";
import { Appear, OUT, useReduced } from "./motion";

const POLICY = "2026-12";

function Check({ on, onPress, children }) {
  const c = useTheme();
  return (
    <Press onPress={onPress} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 10 }}>
      <View accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: on ? c.or : c.line2, backgroundColor: on ? c.or : "transparent", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
        {on ? <Appear dy={0} duration={160}><Icon name="check" size={16} color={c.onOr} /></Appear> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Press>
  );
}

// The app's mark drops in and settles at its tilt: the calendar "ticket" being handed over.
function Logo() {
  const c = useTheme();
  const reduced = useReduced();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(a, { toValue: 1, duration: reduced ? 160 : 760, easing: OUT, useNativeDriver: true }).start(); }, []);
  const tf = reduced ? [{ rotate: "-6deg" }] : [
    { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
    { rotate: a.interpolate({ inputRange: [0, 1], outputRange: ["14deg", "-6deg"] }) },
    { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) },
  ];
  return (
    <Animated.View style={{ width: 76, height: 76, borderRadius: 26, backgroundColor: c.or, alignItems: "center", justifyContent: "center", marginBottom: 26, opacity: a, transform: tf,
      shadowColor: c.or, shadowOpacity: c.dark ? 0 : 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 6 }}>
      <Icon name="calendar" size={36} color={c.onOr} />
    </Animated.View>
  );
}

export default function Onboarding() {
  const { T, lang, setPrefs, login, toast } = useApp();
  const c = useTheme();
  const ins = useSafeAreaInsets();
  const [age, setAge] = useState(false), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null), [code, setCode] = useState("");
  const L = lang;

  const register = async () => {
    const r = await api("/app/register", { method: "POST", body: { lang: L, age16: true, consent: POLICY } });
    return r;
  };
  const go = async () => {
    setBusy(true);
    try { const r = await register(); await login(r.token, r.user); }
    catch (e) { toast(e.code === "net" ? T.obNet : T.err); }
    setBusy(false);
  };
  const recover = async () => {
    setBusy(true);
    try { const r = await api("/app/recover", { method: "POST", body: { code } }); setSheet(null); await login(r.token, r.user); }
    catch (e) { toast(e.code === "net" ? T.obNet : T.recBad); }
    setBusy(false);
  };
  const tgCode = async () => {
    setBusy(true);
    try {
      const r = await register();
      const { saveToken } = require("../lib/api");
      await saveToken(r.token);
      await api("/app/link/code", { method: "POST", body: { code: code.replace(/\D/g, "") } });
      setSheet(null);
      await login(r.token, r.user);
      toast(T.tgDone);
    } catch (e) { toast(e.code === "net" ? T.obNet : T.recBad); }
    setBusy(false);
  };
  const open = p => setSheet(p === "/terms" ? "terms" : "privacy");

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top + 14, paddingBottom: ins.bottom + 16, paddingHorizontal: 22 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.or }} /><Txt w="x" size={21}>navbat</Txt>
        </View>
        <View style={{ width: 120 }}><Seg items={[["ru", "RU"], ["uz", "UZ"]]} value={L} onChange={l => setPrefs({ lang: l })} /></View>
      </View>

      <View style={{ flex: 1, justifyContent: "center" }}>
        <Logo />
        <Appear delay={160}>
          <Txt w="x" size={36} style={{ lineHeight: 42, letterSpacing: -1 }}>{T.obHi}</Txt>
          <Txt mu size={16} style={{ marginTop: 14, lineHeight: 24 }}>{T.obSub}</Txt>
        </Appear>
        <View style={{ marginTop: 22, gap: 12 }}>
          {T.obPoints.map((p, i) => (
            <Appear key={i} i={i} delay={300} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: c.soft, alignItems: "center", justifyContent: "center" }}><Icon name={["zap", "bell", "home"][i]} size={15} color={c.orT} /></View>
              <Txt w="m" size={15}>{p}</Txt>
            </Appear>
          ))}
        </View>
      </View>

      <Check on={age} onPress={() => setAge(!age)}><Txt w="m" size={15}>{T.obAge}</Txt></Check>
      <Check on={ok} onPress={() => setOk(!ok)}>
        <Txt size={15} style={{ lineHeight: 21 }}>{T.obTerms}</Txt>
        <View style={{ flexDirection: "row", gap: 16, marginTop: 6 }}>
          <Txt w="s" size={14} color={c.orT} onPress={() => open("/terms")} accessibilityRole="link">{T.obTermsLink} <Icon name="arrow-up-right" size={13} color={c.orT} /></Txt>
          <Txt w="s" size={14} color={c.orT} onPress={() => open("/privacy")} accessibilityRole="link">{T.obPrivacyLink} <Icon name="arrow-up-right" size={13} color={c.orT} /></Txt>
        </View>
      </Check>
      <Btn title={T.obGo} icon="arrow-right" onPress={go} loading={busy && (!sheet || sheet === "terms" || sheet === "privacy")} disabled={!age || !ok} style={{ marginTop: 14 }} />
      <Btn title={T.obHave} kind="ghost" small onPress={() => { haptic(); setSheet("menu"); }} style={{ marginTop: 6 }} disabled={!age || !ok} />

      <Sheet visible={!!sheet} onClose={() => { setSheet(null); setCode(""); }} title={sheet === "rec" ? T.recTitle : sheet === "tg" ? T.obTg : sheet === "terms" || sheet === "privacy" ? docTitle(L, sheet) : T.obHave}>
        {sheet === "terms" || sheet === "privacy" ? <><DocBody k={sheet} /><Btn title={T.close} kind="soft" onPress={() => setSheet(null)} style={{ marginTop: 16 }} /></>
        : sheet === "menu" ? <>
          <Btn title={T.obRecover} kind="soft" icon="key" onPress={() => setSheet("rec")} />
          <Btn title={T.obTg} kind="line" icon="send" onPress={() => setSheet("tg")} style={{ marginTop: 10 }} />
        </> : sheet === "rec" ? <>
          <Txt mu size={14.5} style={{ marginBottom: 14, lineHeight: 21 }}>{T.recSub}</Txt>
          <Field value={code} onChangeText={setCode} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect={false} />
          <Btn title={T.obGo} onPress={recover} loading={busy} disabled={code.replace(/[^A-Za-z0-9]/g, "").length !== 12} />
        </> : <>
          <Txt mu size={14.5} style={{ marginBottom: 14, lineHeight: 21 }}>{T.tgCodeSub}</Txt>
          <Field value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" maxLength={6} />
          <Btn title={T.obGo} onPress={tgCode} loading={busy} disabled={code.replace(/\D/g, "").length !== 6} />
        </>}
      </Sheet>
    </View>
  );
}
