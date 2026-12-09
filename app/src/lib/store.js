// App state for the screens: the phone's copy + online status + actions.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import * as db from "./db";
import { snapshot, syncAll, enqueue } from "./sync";
import { api, isNet, saveToken, loadToken } from "./api";
import { TX } from "./i18n";

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [s, setS] = useState(() => ({ ...snapshot(), online: true, syncing: false, ready: false, authed: false }));
  const [toastMsg, setToast] = useState(null);
  const busy = useRef(false);
  const reload = useCallback(extra => setS(p => ({ ...p, ...snapshot(), ...extra })), []);
  const toast = useCallback(msg => { setToast({ msg, k: Date.now() }); }, []);
  const lang = s.prefs.lang || "ru";
  const T = TX[lang];

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true; setS(p => ({ ...p, syncing: true }));
    const r = await syncAll();
    busy.current = false;
    reload({ syncing: false, online: r.ok || !r.offline });
    if (r.failed?.length) {
      const b = r.failed.find(o => o.path === "/book");
      toast(b ? (TX[db.get("prefs", {}).lang || "ru"].eTaken) : TX[db.get("prefs", {}).lang || "ru"].err);
    }
    return r;
  }, [reload, toast]);

  // first load: the token decides whether onboarding is shown
  useEffect(() => { loadToken().then(t => { reload({ ready: true, authed: !!t }); if (t) refresh(); }); }, []);
  // back to the app → sync; every minute while open
  useEffect(() => {
    const sub = AppState.addEventListener("change", st => { if (st === "active" && s.authed) refresh(); });
    const iv = setInterval(() => { if (s.authed && AppState.currentState === "active") refresh(); }, 60000);
    return () => { sub.remove(); clearInterval(iv); };
  }, [s.authed, refresh]);

  const setPrefs = useCallback(p => { const n = { ...db.get("prefs", { theme: "system" }), ...p }; db.set("prefs", n); reload(); if (p.lang && s.authed) api("/lang", { method: "POST", body: { lang: p.lang } }).catch(() => {}); }, [reload, s.authed]);

  // an action that also works offline: sent now, or queued and sent later (idempotent on the server)
  const act = useCallback(async (method, path, body, meta) => {
    try { const r = await api(path, { method, body }); setS(p => ({ ...p, online: true })); return { ok: true, r }; }
    catch (e) {
      if (!isNet(e)) throw e;
      enqueue(method, path, body, meta);
      reload({ online: false });
      return { ok: true, queued: true };
    }
  }, [reload]);

  // local change of a booking before the server confirms it
  const patchMy = useCallback((id, patch) => { const my = db.get("my", {}); if (my[id]) { my[id] = { ...my[id], ...patch }; db.set("my", my); reload(); } }, [reload]);

  const login = useCallback(async (token, user) => {
    await saveToken(token);
    db.set("user", user); db.set("since", 0);
    reload({ authed: true });
    await refresh();
  }, [reload, refresh]);
  const wipeAll = useCallback(async () => { await saveToken(null); db.wipe(); setS({ ...snapshot(), online: true, syncing: false, ready: true, authed: false }); }, []);

  const value = useMemo(() => ({ ...s, T, lang, refresh, setPrefs, act, patchMy, login, wipeAll, toast, toastMsg, reload }),
    [s, T, lang, refresh, setPrefs, act, patchMy, login, wipeAll, toast, toastMsg, reload]);
  return React.createElement(Ctx.Provider, { value }, children);
}
