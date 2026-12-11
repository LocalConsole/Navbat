// A document (terms / privacy) as native text: readable in both themes, works offline, never leaves the app.
import React from "react";
import { View } from "react-native";
import { useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { LEGAL } from "../lib/legal";
import { Txt } from "./ui";

export function DocBody({ k }) {
  const { lang } = useApp();
  const c = useTheme();
  const d = (LEGAL[lang] || LEGAL.ru)[k] || LEGAL.ru.terms;
  return (
    <View>
      <Txt size={13.5} mu style={{ marginBottom: 6 }}>{d.date}</Txt>
      {d.parts.map(([h, ...ps], i) => (
        <View key={i} style={{ marginTop: 16 }}>
          <Txt w="b" size={17} style={{ marginBottom: 8 }}>{h}</Txt>
          {ps.map((p, j) => p.startsWith("• ")
            ? <View key={j} style={{ flexDirection: "row", gap: 10, marginBottom: 8 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.orT, marginTop: 9 }} />
                <Txt size={15.5} style={{ flex: 1, lineHeight: 23 }}>{p.slice(2)}</Txt>
              </View>
            : <Txt key={j} size={15.5} style={{ lineHeight: 23, marginBottom: 8 }}>{p}</Txt>)}
        </View>
      ))}
    </View>
  );
}
export const docTitle = (lang, k) => ((LEGAL[lang] || LEGAL.ru)[k] || LEGAL.ru.terms).title;
