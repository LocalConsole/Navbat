// Table booking (cafes) end-to-end against `wrangler dev` (any DB state: it makes its own accounts and venue).
//   WORKER=http://127.0.0.1:8787 node test/tables-e2e.mjs
import assert from "node:assert/strict";

const WORKER = process.env.WORKER || "http://127.0.0.1:8787";
async function api(token, method, path, body) {
  const r = await fetch(WORKER + "/api" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
}
const reg = async () => (await api(null, "POST", "/app/register", { lang: "ru", age16: true, consent: "2026-12" })).token;
const O = await reg(), C1 = await reg(), C2 = await reg(), C3 = await reg();
const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [0, 1440]]));

// a cafe: no services from the owner → one "Столик, 2 ч" service; the default hall
let r = await api(O, "POST", "/owner/venues", { name: "Cafe Test " + Date.now(), category: "food", phone: "+998901112233", lat: 41.31, lng: 69.27, week, tables: [2, 4] });
assert.equal(r.ok, true, JSON.stringify(r)); const VID = r.id;
await api(O, "PUT", `/owner/v/${VID}`, { lead: 0 });
r = await api(C1, "GET", `/venues/${VID}`);
const v = r.venue, svc = v.services[0];
assert.deepEqual(v.tables, [2, 4]); assert.equal(v.category, "food"); assert.equal(svc.duration, 120); assert.equal(svc.name, "Столик");
console.log("✔ cafe created: tables [2, 4], service «Столик» 2 h");

const day = v.days[1];   // tomorrow: every slot is in the future
r = await api(C1, "GET", `/slots?service=${svc.id}&date=${day}&guests=5`); assert.deepEqual(r.slots, [], "no table for 5");
r = await api(C1, "GET", `/slots?service=${svc.id}&date=${day}&guests=2`); assert.ok(r.slots.includes(1140), "19:00 free");
console.log("✔ slots by guests (none for 5)");

const book = (tok, guests) => api(tok, "POST", "/book", { service: svc.id, date: day, start: 1140, name: "Гость", phone: "+998901234567", guests });
r = await book(C1, 2); assert.equal(r.ok, true); assert.equal(r.booking.guests, 2); assert.equal(r.booking.table, 1, "a couple gets the 2-seat table");
r = await book(C2, 2); assert.equal(r.ok, true); assert.equal(r.booking.table, 2, "next couple gets the 4-seat table");
r = await book(C3, 2); assert.equal(r.status, 409); assert.equal(r.error, "taken", "both tables busy at 19:00");
r = await api(C3, "GET", `/slots?service=${svc.id}&date=${day}&guests=1`);
assert.ok(!r.slots.includes(1080) && !r.slots.includes(1140) && !r.slots.includes(1230), "18:00–20:30 starts overlap both tables");
assert.ok(r.slots.includes(1260), "21:00 is free again");
console.log("✔ booking picks the smallest free table, then «taken»");

// the owner sees guests + table; can change the tables
r = await api(O, "GET", `/owner/v/${VID}/day?date=${day}`);
assert.deepEqual(r.bookings.map(b => [b.guests, b.table]).sort(), [[2, 1], [2, 2]]);
r = await api(O, "PUT", `/owner/v/${VID}`, { tables: [2, 4, 8] }); assert.equal(r.ok, true); assert.deepEqual(r.venue.tables, [2, 4, 8]);
r = await book(C3, 7); assert.equal(r.ok, true); assert.equal(r.booking.table, 3);
r = await api(O, "PUT", `/owner/v/${VID}`, { tables: [0] }); assert.equal(r.status, 400);
r = await api(O, "GET", "/app/sync?since=0"); const mine = r.owner.find(o => o.venue.id === VID);
assert.ok(mine.bookings.every(b => b.guests && b.table), "sync carries guests + table");
console.log("✔ owner: day list, tables edit, sync");

// a usual venue is unchanged
r = await api(O, "POST", "/owner/venues", { name: "Barber T " + Date.now(), category: "beauty", subs: ["barber"], phone: "+998901112233", lat: 41.31, lng: 69.27, week, services: [{ name: "Стрижка", duration: 30, price: 1 }] });
r = await api(C1, "GET", `/venues/${r.id}`); assert.deepEqual(r.venue.tables, []);
console.log("✔ other categories: no tables");
console.log("ALL OK");
