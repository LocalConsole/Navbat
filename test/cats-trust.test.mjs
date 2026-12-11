// node --test test/cats-trust.test.mjs — 1.0.2: categories → subcategories, client reliability rules (pure logic)
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATS, SUBS, guessCat, catTree, fullTree, parseSubs, joinSubs, OLD, subName } from "../src/cats.js";
import { calc, rules, DELTA } from "../src/trust.js";

test("10 categories, every one has subcategories, keys are unique", () => {
  assert.equal(CATS.length, 10);
  const keys = Object.values(SUBS).flat().map(x => x.k);
  assert.equal(new Set(keys).size, keys.length);
  for (const c of CATS) assert.ok(SUBS[c].length >= 3, c);
  assert.ok(!CATS.includes("other"));
});

test("guessCat: subcategory wins, nothing → null", () => {
  assert.deepEqual(guessCat("маникюр и педикюр"), { category: "beauty", subs: ["nails"] });
  assert.equal(guessCat("Стоматология Улыбка").category, "health");
  assert.equal(guessCat("автомойка 24/7").subs[0], "wash");
  assert.equal(guessCat("ertaga manikyur").subs[0], "nails");
  assert.equal(guessCat("спасибо").category, null);
  assert.equal(guessCat("привет").category, null);
});

test("filter tree hides empty categories and subcategories", () => {
  const tree = catTree([{ category: "beauty", subs: "barber,nails" }, { category: "beauty", subs: "barber" }, { category: "food", subs: null }, { category: null, subs: "x" }]);
  assert.deepEqual(tree.map(c => c.k), ["beauty", "food"]);
  assert.deepEqual(tree[0].subs.map(s => [s.k, s.n]), [["barber", 2], ["nails", 1]]);
  assert.equal(tree[0].n, 2);
  assert.deepEqual(tree[1].subs, []);
  assert.equal(fullTree().length, 10);
});

test("admin-added subcategories join the tree", () => {
  const extra = [{ key: "x7", cat: "fun", ru: "Кальян", uz: "Qalyon" }];
  const tree = catTree([{ category: "fun", subs: "x7" }], extra);
  assert.equal(tree[0].subs[0].ru, "Кальян");
  assert.equal(subName("uz", "fun", "x7", extra), "Qalyon");
  assert.equal(subName("ru", "fun", "x8", extra), null);
});

test("subs string helpers and old categories", () => {
  assert.deepEqual(parseSubs("a, b,,c"), ["a", "b", "c"]);
  assert.equal(joinSubs(["a", "b", "a"]), "a,b");
  assert.deepEqual(OLD.barber, ["beauty", "barber"]);
  assert.deepEqual(OLD.other, [null, null]);
});

const NOW = Date.UTC(2026, 11, 10, 12);
const H = 3600000, D = 24 * H;
const mk = (kind, ago, extra = {}) => ({ kind, delta: DELTA[kind], created: NOW - ago, removed: 0, ...extra });

test("score: 100 + marks of 90 days, 0..100", () => {
  assert.equal(calc([], NOW).score, 100);
  assert.equal(calc([mk("noshow", D)], NOW).score, 85);
  assert.equal(calc([mk("noshow", D), mk("late", D), mk("conflict", D)], NOW).score, 70);
  assert.equal(calc([mk("noshow", 100 * D)], NOW).score, 100, "older than 90 days burns out");
  assert.equal(calc([mk("noshow", D, { removed: 1 })], NOW).score, 100, "removed by the admin");
  assert.equal(calc([mk("visit", D), mk("visit", D)], NOW).score, 100, "never above 100");
  assert.equal(calc([mk("noshow", D), ...Array(5).fill(0).map(() => mk("visit", D))], NOW).score, 95, "visits bring it back");
  assert.equal(calc(Array(8).fill(0).map(() => mk("noshow", 40 * D)), NOW).score, 0, "never below 0");
});

test("block: 3 no-shows in 30 days → 7 days from the last one", () => {
  const tr = calc([mk("noshow", 20 * D), mk("noshow", 10 * D), mk("noshow", 2 * D)], NOW);
  assert.equal(tr.noshows30, 3);
  assert.equal(tr.blockedUntil, NOW - 2 * D + 7 * D);
  assert.equal(calc([mk("noshow", 20 * D), mk("noshow", 10 * D), mk("noshow", 8 * D)], NOW).blockedUntil, null, "7 days passed");
  assert.equal(calc([mk("noshow", 40 * D), mk("noshow", 10 * D), mk("noshow", 2 * D)], NOW).blockedUntil, null, "only 2 in 30 days");
});

test("rules at booking time", () => {
  assert.deepEqual(rules({ score: 100 }, 5), { ok: true, confirm: 1, score: 100 });
  assert.equal(rules({ score: 69 }, 0).ok, true);
  assert.equal(rules({ score: 69 }, 1).error, "low_limit");
  assert.equal(rules({ score: 49 }, 0).confirm, 0, "< 50% → the venue confirms");
  assert.equal(rules({ score: 50 }, 0).confirm, 1);
  assert.equal(rules({ score: 90, blockedUntil: NOW + D }, 0).error, "blocked");
});
