import React from "react";
import { Animated, View } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { Icon, Press, Txt } from "../../components/ui";
import { useReduced, useSlide } from "../../components/motion";

function Bar({ state, emitter, navigateToTab, navigation }) {
  const { T, inbox } = useApp();
  const c = useTheme();
  const ins = useSafeAreaInsets();
  const items = { index: ["search", T.tFind], my: ["bookmark", T.tMy], own: ["home", T.tOwn], more: ["menu", T.tMore] };
  const unread = inbox.filter(x => !x.read).length;
  const s = useSlide(state.index, state.routes.length, 0, 6);
  return (
    <View onLayout={s.onLayout} style={{ position: "absolute", left: 12, right: 12, bottom: ins.bottom + 10, flexDirection: "row", backgroundColor: c.card, borderRadius: 26, padding: 6,
      borderWidth: 1, borderColor: c.line, shadowColor: "#000", shadowOpacity: c.dark ? 0 : 0.1, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
      <Animated.View style={[s.thumb, { borderRadius: 20, backgroundColor: c.soft }]} />
      {state.routes.map((r, i) => {
        const on = state.index === i, [icon, label] = items[r.name] || ["circle", r.name];
        return (
          <Press key={r.key} onPress={() => { if (on) return; const ev = emitter?.emit({ type: "tabPress", target: r.key, canPreventDefault: true }); if (ev?.defaultPrevented) return; navigateToTab ? navigateToTab(r.key) : navigation?.navigate(r.name); }} style={{ flex: 1, height: 56, borderRadius: 20, alignItems: "center", justifyContent: "center", gap: 3 }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}>
            <View>
              <Icon name={icon} size={21} color={on ? c.orT : c.mu} />
              {r.name === "more" && unread ? <View style={{ position: "absolute", top: -3, right: -6, width: 9, height: 9, borderRadius: 5, backgroundColor: c.or, borderWidth: 2, borderColor: c.card }} /> : null}
            </View>
            <Txt w={on ? "b" : "m"} size={11.5} color={on ? c.oink : c.mu} lines={1}>{label}</Txt>
          </Press>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const c = useTheme();
  const reduced = useReduced();
  return <Tabs tabBar={p => <Bar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg }, animation: reduced ? "none" : "shift" }}>
    <Tabs.Screen name="index" /><Tabs.Screen name="my" /><Tabs.Screen name="own" /><Tabs.Screen name="more" />
  </Tabs>;
}
