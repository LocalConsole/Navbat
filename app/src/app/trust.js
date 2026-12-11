// "My reliability": the %, what the rules mean now, and the minuses with a one-time dispute (venues' texts are never shown).
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { api } from "../lib/api";
import * as db from "../lib/db";
import { Badge, Btn, Card, Empty, Field, Pill, Screen, Sheet, TopBar, Txt, haptic } from "../components/ui";
import { Appear } from "../components/motion";
import { scoreCol } from "../components/Trust";

export default function TrustScreen() {
  const { T, lang, trust, act, toast, reload } = useApp();
  const c = useTheme();
  const [m, setM] = useState(null), [text, setText] = useState(""), [busy, setBusy] = useState(false), [bad, setBad] = useState(false);
  useEffect(() => { api("/me/trust").then(r => { db.set("trust", r.trust); reload(); }).catch(() => {}); }, []);
  if (!trust) return <Screen header={<TopBar onBack={router.back} title={T.trustTitle} />}><Empty icon="wifi-off" title={T.net} /></Screen>;
  const [fg, bg] = scoreCol(c, trust.score);
  const date = ts => new Date(ts).toLocaleDateString(lang === "uz" ? "uz-UZ" : "ru-RU", { day: "numeric", month: "short" });
  const rule = trust.blockedUntil ? T.trustBlocked(date(trust.blockedUntil)) : trust.veryLow ? T.trustVeryLow : trust.low ? T.trustLow : null;

  const send = async () => {
    if (text.trim().length < 3) { setBad(true); haptic("medium"); return; }
    setBusy(true);
    try {
      await act("POST", `/me/marks/${m.id}/dispute`, { text: text.trim() });
      db.set("trust", { ...trust, marks: trust.marks.map(x => x.id === m.id ? { ...x, disputed: true, canDispute: false } : x) }); reload();
      haptic("medium"); toast(T.disputeSent); setM(null); setText("");
    } catch { toast(T.err); }
    setBusy(false);
  };

  return (
    <Screen header={<TopBar onBack={router.back} title={T.trustTitle} />}>
      <Appear><Card style={{ alignItems: "center", paddingVertical: 26 }}>
        <View style={{ width: 128, height: 128, borderRadius: 64, borderWidth: 10, borderColor: bg, alignItems: "center", justifyContent: "center" }}>
          <Txt w="x" size={36} color={fg}>{trust.score}%</Txt>
        </View>
        <Txt mu center size={14} style={{ marginTop: 14, lineHeight: 20, paddingHorizontal: 10 }}>{T.trustSub}</Txt>
        {rule ? <View style={{ marginTop: 12 }}><Badge title={rule} kind={trust.blockedUntil || trust.veryLow ? "bad" : "warn"} /></View> : null}
      </Card></Appear>
      <View style={{ gap: 10, marginTop: 16 }}>
        {trust.marks?.length ? trust.marks.map((x, i) => (
          <Appear key={x.id} i={i}><Card pad={14} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 52, height: 36, borderRadius: 12, backgroundColor: x.delta > 0 ? c.okSoft : c.badSoft, alignItems: "center", justifyContent: "center" }}>
              <Txt w="x" size={14.5} color={x.delta > 0 ? c.ok : c.bad}>{x.delta > 0 ? "+" : ""}{x.delta}</Txt>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt w="s" size={15}>{T.kind[x.kind] || x.kind}</Txt>
              <Txt size={13} mu lines={1}>{x.venue} · {date(x.created)}</Txt>
            </View>
            {x.disputed ? <Badge title={T.disputed} kind="mu" /> : x.canDispute ? <Pill title={T.dispute} onPress={() => setM(x)} /> : null}
          </Card></Appear>
        )) : <Empty icon="shield" title={T.trustNone} />}
      </View>
      <Sheet visible={!!m} onClose={() => setM(null)} title={T.dispute}>
        <Txt mu size={14} style={{ marginBottom: 12, lineHeight: 20 }}>{T.disputeQ}</Txt>
        <Field value={text} onChangeText={x => { setText(x); setBad(false); }} multiline maxLength={300} error={bad ? T.markTextReq : null} />
        <Btn title={T.dispute} icon="send" onPress={send} loading={busy} />
      </Sheet>
    </Screen>
  );
}
