// Categories → subcategories (same keys as the server, src/cats.js). The server sends:
//   tree    – only categories/subcategories that have open venues (filters on "Find"),
//   allCats – the full list (owner registration / settings, incl. admin-added "x<id>" subs).
// Offline / old installs fall back to the built-in names below; unknown keys show as a generic one.

export const CATS = ["beauty", "spa", "health", "food", "auto", "sport", "edu", "fun", "home", "pets"];
export const CAT_MCI = { beauty: "content-cut", spa: "spa-outline", health: "stethoscope", food: "silverware-fork-knife", auto: "car-outline",
  sport: "dumbbell", edu: "school-outline", fun: "gamepad-variant-outline", home: "hammer-wrench", pets: "paw" };
export const CAT_NAMES = {
  ru: { beauty: "Красота", spa: "Массаж и SPA", health: "Здоровье", food: "Еда", auto: "Авто", sport: "Спорт", edu: "Обучение", fun: "Досуг", home: "Дом и техника", pets: "Питомцы и прочее" },
  uz: { beauty: "Go'zallik", spa: "Massaj va SPA", health: "Salomatlik", food: "Ovqatlanish", auto: "Avto", sport: "Sport", edu: "Ta'lim", fun: "Dam olish", home: "Uy va texnika", pets: "Uy hayvonlari va boshqa" },
};
// old 1.0.1 keys that may still sit in the phone's copy until the next sync
const OLD = { barber: "beauty", nails: "beauty" };
export const normCat = k => OLD[k] || k;

export const catName = (lang, k, all) => {
  k = normCat(k);
  const x = all?.find(c => c.k === k);
  return (x && x[lang]) || CAT_NAMES[lang]?.[k] || (lang === "uz" ? "Boshqa" : "Другое");
};
// names of a venue's subcategories ("barber,nails" or array)
export function subNames(lang, cat, subs, all) {
  const list = Array.isArray(subs) ? subs : String(subs || "").split(",").filter(Boolean);
  const src = all?.find(c => c.k === normCat(cat))?.subs || [];
  return list.map(k => src.find(s => s.k === k)?.[lang]).filter(Boolean);
}
export const subsList = v => Array.isArray(v?.subs) ? v.subs : String(v?.subs || "").split(",").filter(Boolean);

// tree for the "Find" filters: from the server, or built from the phone's catalog (non-empty only)
export function filterTree(tree, catalog, all) {
  if (tree?.length) return tree;
  const n = {};
  for (const v of Object.values(catalog || {})) if (v.active) { const k = normCat(v.category); if (CATS.includes(k)) n[k] = (n[k] || 0) + 1; }
  return CATS.filter(k => n[k]).map(k => ({ k, ru: CAT_NAMES.ru[k], uz: CAT_NAMES.uz[k], n: n[k], subs: [] }));
}
