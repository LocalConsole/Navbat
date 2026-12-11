// Reliability: the client card a venue sees, the visit-mark sheet, and the score ring for the client's own screen.
import React, { useState } from "react";
import { View } from "react-native";
import { useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { Btn, Chip, Field, Icon, Press, Sheet, Txt, haptic } from "./ui";

export const scoreKind = s => s >= 85 ? "ok" : s >= 70 ? "warn" : "bad";
export function scoreCol(c, s) { const k = scoreKind(s); return k === "ok" ? [c.ok, c.okSoft] : k === "warn" ? [c.warn, c.warnSoft] : [c.bad, c.badSoft]; }

// a pill with the %; tap → notes
export function ClientCard({ client }) {
  const { T } = useApp();
  const c = useTheme();
  const [open, setOpen] = useState(false);
  if (!client) return null;
  const cnt = client.counts || {}, fresh = !Object.keys(cnt).length;
  const [fg, bg] = fresh ? [c.mu, c.seg] : scoreCol(c, client.score);
  const bad = ["noshow", "late", "late_cancel", "conflict"].filter(k => cnt[k]);
  return (
    <View style={{ marginTop: 8 }}>
      <Press onPress={() => !fresh && setOpen(!open)} haptics={!fresh} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: bg, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 }}>
        <Icon name={fresh ? "user" : client.score >= 70 ? "shield" : "alert-triangle"} size={13} color={fg} />
        <Txt w="b" size={12.5} color={fg}>{fresh ? T.clientNew : T.clientTrust(client.score)}</Txt>
        {bad.length ? <Txt w="m" size={12} color={fg}>· {bad.map(k => `${T.kind[k]} ${cnt[k]}`).join(", ")}</Txt> : null}
        {!fresh ? <Icon name={open ? "chevron-up" : "chevron-down"} size={13} color={fg} /> : null}
      </Press>
      {open ? (
        <View style={{ marginTop: 8, gap: 6, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: c.line }}>
          {(client.notes || []).length ? client.notes.map((n, i) => (
            <Txt key={i} size={13} color={c.ink} style={{ lineHeight: 18 }}><Txt w="b" size={13} color={n.kind === "good" ? c.ok : c.bad}>{T.kind[n.kind]}</Txt>{n.text ? ` — ${n.text}` : ""}</Txt>
          )) : <Txt size={13} mu>{T.trustNone}</Txt>}
        </View>
      ) : null}
    </View>
  );
}

const KINDS = [["came", "check-circle", "ok"], ["good", "thumbs-up", "ok"], ["late", "clock", "warn"], ["noshow", "user-x", "bad"], ["conflict", "alert-octagon", "bad"]];
// the owner marks a finished visit; conflict needs a text
export function MarkSheet({ booking, onClose, onDone }) {
  const { T, act, toast } = useApp();
  const c = useTheme();
  const [kind, setKind] = useState(null), [text, setText] = useState(""), [busy, setBusy] = useState(false), [bad, setBad] = useState(false);
  const send = async () => {
    if (!kind) return;
    if (kind === "conflict" && text.trim().length < 3) { setBad(true); haptic("medium"); return; }
    setBusy(true);
    try { await act("POST", `/owner/booking/${booking.id}/mark`, { kind, text: text.trim() || null }); haptic("medium"); toast(T.marked); onDone?.(kind); onClose(); }
    catch { toast(T.err); }
    setBusy(false);
  };
  return (
    <Sheet visible={!!booking} onClose={onClose} title={T.markTitle}>
      {booking ? <Txt mu size={14} style={{ marginBottom: 14 }}>{booking.name || T.client} · {booking.service}</Txt> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {KINDS.map(([k, icon, tone]) => {
          const on = kind === k, col = tone === "ok" ? c.ok : tone === "warn" ? c.warn : c.bad;
          return (
            <Press key={k} onPress={() => setKind(k)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5,
                borderColor: on ? col : c.line, backgroundColor: on ? (tone === "ok" ? c.okSoft : tone === "warn" ? c.warnSoft : c.badSoft) : c.card }}>
              <Icon name={icon} size={17} color={col} /><Txt w={on ? "b" : "m"} size={14.5} color={on ? col : c.ink}>{T.kind[k]}</Txt>
            </Press>
          );
        })}
      </View>
      {kind && kind !== "came" ? <Field style={{ marginTop: 14 }} value={text} onChangeText={x => { setText(x); setBad(false); }} placeholder={kind === "conflict" ? T.markTextReq : T.markText} multiline maxLength={200} error={bad ? T.markTextReq : null} /> : null}
      <Btn title={T.mark} icon="check" onPress={send} loading={busy} disabled={!kind} style={{ marginTop: kind && kind !== "came" ? 0 : 16 }} />
    </Sheet>
  );
}
