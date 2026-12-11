// Server access. Two addresses: the Render relay (works where *.workers.dev is blocked) and the Worker itself.
// The first one that answers is remembered for the session.
import * as SecureStore from "expo-secure-store";
import * as Application from "expo-application";

// EXPO_PUBLIC_API (test builds only) points the app at a local `wrangler dev`
export const BASES = process.env.EXPO_PUBLIC_API ? [process.env.EXPO_PUBLIC_API] : ["https://navbat-relay.onrender.com", "https://navbat-bot.navbat-bot.workers.dev"];
export const VERSION = Application.nativeApplicationVersion || "1.0.4";
let base = null, token = null;

export async function loadToken() { token = await SecureStore.getItemAsync("token"); return token; }
export async function saveToken(t) { token = t; if (t) await SecureStore.setItemAsync("token", t); else await SecureStore.deleteItemAsync("token"); }
export const hasToken = () => !!token;
export const siteUrl = p => (base || BASES[BASES.length - 1]) + p;

export class ApiError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }

async function raw(b, path, opts, ms) {
  const isBlob = opts.body && typeof opts.body === "object" && opts.body._blob;
  const r = await fetch(b + "/api" + path, {
    method: opts.method || "GET",
    headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "X-App-Version": VERSION,
      ...(opts.body ? { "Content-Type": isBlob ? opts.body.type : "application/json" } : {}) },
    body: isBlob ? opts.body._blob : opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(ms),
  });
  const d = await r.json().catch(() => ({ ok: false, error: "bad_json" }));
  return { r, d };
}

// pick a working address: whichever answers /app/config first
async function pickBase() {
  if (base) return base;
  base = await new Promise((resolve, reject) => {
    let left = BASES.length;
    for (const b of BASES) fetch(b + "/api/app/config", { signal: AbortSignal.timeout(15000) })
      .then(r => r.ok ? resolve(b) : Promise.reject())
      .catch(() => { if (--left === 0) reject(new ApiError("net", 0)); });
  });
  return base;
}

export async function api(path, opts = {}) {
  let b;
  try { b = await pickBase(); } catch { throw new ApiError("net", 0); }
  let res;
  try { res = await raw(b, path, opts, opts.timeout || 20000); }
  catch { base = null; throw new ApiError("net", 0); }   // try the other address next time
  if (res.r.status >= 500 && res.d.error === "relay") { base = null; throw new ApiError("net", 0); }
  if (!res.d.ok) { const e = new ApiError(res.d.error || "err", res.r.status); e.data = res.d; throw e; }
  return res.d;
}
export const isNet = e => e && e.code === "net";
