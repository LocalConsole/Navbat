// Push to Android through Firebase Cloud Messaging HTTP v1, signed by the Worker itself (no Expo cloud).
// Secret FCM_SA = the Firebase service-account JSON ({project_id, client_email, private_key}). Without it push is skipped.
import { log } from "./log.js";

let TOKEN = null;   // {value, exp} cached in the isolate

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlStr = s => b64url(new TextEncoder().encode(s));

function sa(env) {
  if (!env.FCM_SA) return null;
  try { const j = JSON.parse(env.FCM_SA); return j.private_key && j.client_email && j.project_id ? j : null; } catch { return null; }
}

async function accessToken(env, acc) {
  if (TOKEN && TOKEN.exp > Date.now() + 60000) return TOKEN.value;
  const now = Math.floor(Date.now() / 1000);
  const head = b64urlStr(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64urlStr(JSON.stringify({ iss: acc.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = acc.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error("fcm token: " + r.status + " " + JSON.stringify(j).slice(0, 200));
  TOKEN = { value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return TOKEN.value;
}

// → list of tokens that FCM says are dead (the caller deletes them)
export async function pushTo(env, tokens, { title, body, data = {} }) {
  const acc = sa(env);
  if (!acc || !tokens.length) return [];
  const dead = [];
  try {
    const bearer = await accessToken(env, acc);
    const strData = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)]));
    for (const token of tokens.slice(0, 10)) {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${acc.project_id}/messages:send`, {
        method: "POST", headers: { Authorization: "Bearer " + bearer, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { token, notification: { title: title.slice(0, 120), body: body.slice(0, 400) }, data: strData,
          android: { priority: "high", ttl: "2419200s", notification: { channel_id: "default" } } } }),
      });
      if (r.ok) continue;
      const e = await r.text();
      if (r.status === 404 || /UNREGISTERED|registration-token-not-registered|not a valid FCM registration token/.test(e)) dead.push(token);
      else await log(env, "warn", "fcm", `${r.status} ${e.slice(0, 300)}`);
    }
  } catch (e) { await log(env, "error", "fcm", String(e)); }
  return dead;
}
