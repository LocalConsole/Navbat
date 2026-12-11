// Offline-first data: everything is read from the phone's copy; the server is asked for changes ("sync")
// and the queue of actions made without internet is sent when it comes back ("flush").
// Plain functions (no React): also used by the background task.
import * as db from "./db";
import { api, isNet, loadToken, hasToken } from "./api";
import { syncReminders, showNow } from "./remind";
import { startsAt } from "./time";

export const snapshot = () => ({
  user: db.get("user"), catalog: db.get("catalog", {}), my: db.get("my", {}), owner: db.get("owner", []), inbox: db.get("inbox", []),
  tree: db.get("tree", []), allCats: db.get("allCats", []), trust: db.get("trust", null),
  ops: db.ops(), since: db.get("since", 0), lastOk: db.get("lastOk", 0), prefs: db.get("prefs", { lang: null, theme: "system" }),
});

const opId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
export function enqueue(method, path, body, meta) { const op = { id: opId(), method, path, body, meta }; db.addOp(op); return op; }

// send queued actions; returns the failed ones (e.g. a booking whose time was taken meanwhile)
export async function flush() {
  const list = db.ops();
  if (!list.length || !hasToken()) return [];
  const r = await api("/app/ops", { method: "POST", body: { ops: list.map(o => ({ id: o.id, method: o.method, path: o.path, body: o.body })) } });
  const failed = [];
  for (const x of r.results) {
    const o = list.find(o => o.id === x.id);
    if (!o) continue;
    if (x.status >= 500) continue;                // server trouble: keep, retry later
    db.delOp(o.id);
    if (x.status >= 400) failed.push({ ...o, error: x.body?.error || "err" });
  }
  return failed;
}

export async function pull() {
  const since = db.get("since", 0);
  const r = await api("/app/sync?since=" + since, { timeout: 30000 });
  const catalog = r.full ? {} : db.get("catalog", {});
  for (const v of r.catalog) { if (v.removed) delete catalog[v.id]; else catalog[v.id] = v; }
  const my = r.full ? {} : db.get("my", {});
  for (const b of r.my) my[b.id] = b;
  // owner: venues come whole, bookings only the changed ones
  const old = r.full ? [] : db.get("owner", []);
  const owner = r.owner.filter(o => !o.venue.deleted).map(o => {
    const prev = old.find(x => x.venue.id === o.venue.id);
    const bk = {}; for (const b of prev?.bookings || []) bk[b.id] = b; for (const b of o.bookings) bk[b.id] = b;
    return { venue: o.venue, bookings: Object.values(bk) };
  });
  const inbox = r.full ? [] : db.get("inbox", []);
  const seen = new Set(inbox.map(x => x.id));
  const fresh = r.inbox.filter(x => !seen.has(x.id));
  const allInbox = [...fresh.reverse(), ...inbox].sort((a, b) => b.ts - a.ts).slice(0, 200);
  db.set("catalog", catalog); db.set("my", my); db.set("owner", owner); db.set("inbox", allInbox);
  if (r.tree) db.set("tree", r.tree); if (r.allCats) db.set("allCats", r.allCats); if (r.trust) db.set("trust", r.trust);
  db.set("user", r.user); db.set("since", r.now); db.set("lastOk", Date.now());
  return { fresh: since ? fresh : [], full: r.full };
}

// bookings live on the phone, so it also cleans itself without internet:
// a booking that was never sent and whose time has come is dropped; visits that ended over 30 days ago are forgotten
export const endOf = b => (b.startsAt || 0) + Math.max(0, (b.end ?? b.start) - (b.start ?? 0)) * 60000;
export function prune(nowMs = Date.now()) {
  const catalog = db.get("catalog", {});
  for (const o of db.ops()) {
    const m = o.meta;
    if (m?.kind === "book" && m.date && m.start != null && startsAt(m.date, m.start, catalog[m.venueId]?.tz ?? 300) < nowMs) db.delOp(o.id);
  }
  const my = db.get("my", {});
  let gone = 0;
  for (const id in my) if (endOf(my[id]) < nowMs - 30 * 86400000) { delete my[id]; gone++; }
  if (gone) db.set("my", my);
}

// one round: queue → changes → reminders; notifications for new inbox items when push is not available
export async function syncAll({ background = false } = {}) {
  if (!hasToken()) await loadToken();
  if (!hasToken()) return { ok: false };
  prune();
  try {
    const failed = await flush();
    const { fresh } = await pull();
    const prefs = db.get("prefs", {});
    await syncReminders(Object.values(db.get("my", {})), prefs.lang || "ru");
    if (!db.get("pushOk", false)) for (const x of fresh.slice(0, 5)) await showNow(x.title || "Navbat", x.body || "", { url: "/inbox" });
    return { ok: true, failed, fresh };
  } catch (e) {
    return { ok: false, offline: isNet(e), error: e?.code };
  }
}
