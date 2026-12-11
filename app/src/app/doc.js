// In-app viewer: ?k=terms|privacy → native text; ?url=… → a web page (print card) with "open in browser".
import React, { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { WebView } from "react-native-webview";
import { router, useLocalSearchParams } from "expo-router";
import { useApp } from "../lib/store";
import { useTheme } from "../lib/theme";
import { openOut } from "../lib/links";
import { DocBody, docTitle } from "../components/Doc";
import { Btn, Empty, Icon, Press, Screen, TopBar } from "../components/ui";

export default function Doc() {
  const { k, url, title } = useLocalSearchParams();
  const { T, lang, toast } = useApp();
  const c = useTheme();
  const [state, setState] = useState("load");
  if (!url) return (
    <Screen refresh={false} bottom={32} header={<TopBar onBack={router.back} title={docTitle(lang, k)} />}>
      <DocBody k={k} />
    </Screen>
  );
  const out = <Press onPress={() => openOut(url, { toast, T })} accessibilityLabel={T.openBrowser} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name="external-link" size={20} /></Press>;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar onBack={router.back} title={title || ""} right={out} />
      {state === "err" ? <Empty icon="wifi-off" title={T.net}><Btn title={T.retry} kind="soft" onPress={() => setState("load")} /></Empty> : (
        <View style={{ flex: 1 }}>
          <WebView key={state === "load" ? "a" : "b"} source={{ uri: url }} style={{ flex: 1, backgroundColor: c.bg }} onLoadEnd={() => setState(s => s === "err" ? s : "ok")} onError={() => setState("err")}
            setSupportMultipleWindows={false} originWhitelist={["https://*"]}
            onShouldStartLoadWithRequest={r => { if (/^https:/.test(r.url)) return true; openOut(r.url, { toast, T }); return false; }} />
          {state === "load" ? <View style={{ position: "absolute", top: 40, left: 0, right: 0, alignItems: "center" }}><ActivityIndicator color={c.orT} /></View> : null}
        </View>
      )}
    </View>
  );
}
