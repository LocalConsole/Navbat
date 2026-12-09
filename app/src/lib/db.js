// The phone's own copy of everything (works without internet): key → JSON, plus the queue of actions to send.
import * as SQLite from "expo-sqlite";

let db = null;
function open() {
  if (db) return db;
  db = SQLite.openDatabaseSync("navbat.db");
  db.execSync(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS ops (id TEXT PRIMARY KEY, method TEXT, path TEXT, body TEXT, meta TEXT, created INTEGER);`);
  return db;
}
export function get(k, def = null) {
  const r = open().getFirstSync("SELECT v FROM kv WHERE k = ?", [k]);
  if (!r) return def;
  try { return JSON.parse(r.v); } catch { return def; }
}
export function set(k, v) { open().runSync("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", [k, JSON.stringify(v)]); }
export function ops() { return open().getAllSync("SELECT * FROM ops ORDER BY created").map(o => ({ ...o, body: o.body ? JSON.parse(o.body) : null, meta: o.meta ? JSON.parse(o.meta) : null })); }
export function addOp(op) { open().runSync("INSERT OR REPLACE INTO ops (id, method, path, body, meta, created) VALUES (?, ?, ?, ?, ?, ?)", [op.id, op.method, op.path, JSON.stringify(op.body ?? null), JSON.stringify(op.meta ?? null), Date.now()]); }
export function delOp(id) { open().runSync("DELETE FROM ops WHERE id = ?", [id]); }
export function wipe() { open().execSync("DELETE FROM kv; DELETE FROM ops;"); }
