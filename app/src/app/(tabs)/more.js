// More: notifications, language, theme, recovery code, Telegram link, policy, delete everything.
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useApp } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { api, VERSION } from "../../lib/api";
import { openDoc, openTelegram, openTgLink } from "../../lib/links";
import { Btn, Card, Divider, Field, H1, Icon, Label, Row, Screen, Seg, Sheet, Txt, haptic , TAB_SPACE } from "../../components/ui";
import { Appear } from "../../components/motion";

export default function More() {
  const { T, lang, prefs, setPrefs, user, inbox, refresh, wipeAll, toast } = useApp();
  const c = useTheme();
  const [sheet, setSheet] = useState(null), [code, setCode] = useState(null), [tg, setTg] = useState(""), [busy, setBusy] = useState(false);
  const unread = inbox.filter(x => !x.read).length;
  const linked = user?.telegram;

  const newCode = async () => {
    setBusy(true);
    try { const r = await api("/app/recovery-code", { method: "POST" }); setCode(r.code); } catch (e) { toast(e.code === "net" ? T.net : T.err); }
    setBusy(false);
  };
  const tgStart = async () => {
    try { const r = await api("/app/link/start", { method: "POST" }); if (r.url) await openTgLink(r.url, { toast, T }); } catch (e) { toast(e.code === "net" ? T.net : T.err); }
  };
  const tgCode = async () => {
    setBusy(true);
    try { await api("/app/link/code", { method: "POST", body: { code: tg.replace(/\D/g, "") } }); setSheet(null); setTg(""); toast(T.tgDone); await refresh(); }
    catch (e) { toast(e.code === "net" ? T.net : T.recBad); }
    setBusy(false);
  };
  const delAll = () => Alert.alert(T.delAll, T.delAllQ, [{ text: T.no }, { text: T.delAllYes, style: "destructive", onPress: async () => {
    try { await api("/app/delete", { method: "POST", body: { confirm: true } }); await wipeAll(); }
    catch (e) { toast(e.code === "net" ? T.net : T.err); }
  } }]);

  return (
    <Screen bottom={TAB_SPACE}>
      <H1 style={{ marginTop: 8, marginBottom: 16 }}>{T.tMore}</H1>
      <Appear i={1}><Card pad={6}>
        <Row icon="bell" title={T.inbox} onPress={() => router.push("/inbox")} right={unread ? <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: c.or, alignItems: "center", justifyContent: "center", paddingHorizontal: 7 }}><Txt w="b" size={12.5} color={c.onOr}>{unread}</Txt></View> : undefined} />
      </Card></Appear>

      <Label>{T.profile}</Label>
      <Appear i={2}><Card pad={6}>
        <Row icon="user" title={user?.name && user.name !== "—" ? user.name : T.client} sub={user?.phone || (linked ? T.tgLinked : "ID " + Math.abs(user?.id || 0))} right={null} />
        <Divider />
        <Row icon="send" title={linked ? T.tgLinked : T.tgLink} sub={linked ? null : T.tgLinkSub} onPress={linked ? undefined : () => setSheet("tg")} right={linked ? <Icon name="check-circle" size={20} color={c.ok} /> : undefined} />
        {!linked ? <><Divider /><Row icon="key" title={T.recCode} onPress={() => { setCode(null); setSheet("code"); }} /></> : null}
      </Card></Appear>

      <Label>{T.lang} · {T.theme}</Label>
      <Appear i={3}><Card>
        <Seg items={[["ru", "Русский"], ["uz", "O'zbekcha"]]} value={lang} onChange={l => setPrefs({ lang: l })} />
        <View style={{ height: 10 }} />
        <Seg items={[["system", T.themeSys], ["light", T.themeLight], ["dark", T.themeDark]]} value={prefs.theme || "system"} onChange={t => setPrefs({ theme: t })} />
      </Card></Appear>

      <Label>Navbat</Label>
      <Appear i={4}><Card pad={6}>
        <Row icon="shield" title={T.privacy} onPress={() => openDoc("privacy")} />
        <Divider />
        <Row icon="file-text" title={T.terms} onPress={() => openDoc("terms")} />
        <Divider />
        <Row icon="message-circle" title={T.support} sub="@navbatonline_bot" onPress={() => openTelegram(undefined, undefined, { toast, T })} />
      </Card></Appear>

      <Appear i={5}><Card pad={6} style={{ marginTop: 22 }}>
        <Row icon="trash-2" title={T.delAll} danger onPress={delAll} />
      </Card></Appear>
      <Txt mu center size={13.5} style={{ marginTop: 22, lineHeight: 20 }}>{T.version(VERSION)}</Txt>

      <Sheet visible={sheet === "code"} onClose={() => setSheet(null)} title={T.recCode}>
        <Txt mu style={{ lineHeight: 21, marginBottom: 16 }}>{T.recCodeSub}</Txt>
        {code ? <>
          <View style={{ backgroundColor: c.soft, borderRadius: 18, paddingVertical: 22, alignItems: "center" }}><Txt w="x" size={26} color={c.oink} selectable style={{ letterSpacing: 2 }}>{code}</Txt></View>
          <Btn title={T.copy} icon="copy" kind="line" onPress={async () => { await Clipboard.setStringAsync(code); haptic(); toast(T.copied); }} style={{ marginTop: 12 }} />
        </> : <Btn title={T.recShow} icon="key" onPress={newCode} loading={busy} />}
      </Sheet>
      <Sheet visible={sheet === "tg"} onClose={() => setSheet(null)} title={T.tgLink}>
        <Txt mu style={{ lineHeight: 21, marginBottom: 14 }}>{T.tgLinkSub}</Txt>
        <Btn title={T.tgOpen} icon="send" onPress={tgStart} />
        <Txt w="s" size={14} style={{ marginTop: 20, marginBottom: 6 }}>{T.tgCode}</Txt>
        <Txt mu size={13.5} style={{ marginBottom: 10 }}>{T.tgCodeSub}</Txt>
        <Field value={tg} onChangeText={setTg} placeholder="123456" keyboardType="number-pad" maxLength={6} />
        <Btn title={T.obGo} kind="soft" onPress={tgCode} loading={busy} disabled={tg.replace(/\D/g, "").length !== 6} />
      </Sheet>
    </Screen>
  );
}
