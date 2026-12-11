// Address of a map point (reverse geocoding) through OpenStreetMap Nominatim, cached for 30 days.
// Only the owner's venue point is sent here, never a client's position.
const UA = "navbat-bot/1.0 (venue address lookup)";

export async function revGeo(lat, lng, lang = "ru", ctx) {
  lat = +lat; lng = +lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { address: null };
  lang = lang === "uz" ? "uz" : "ru";
  const key = `https://navbat.geo/v3/${lang}/${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const hit = cache && await cache.match(key).catch(() => null);
  if (hit) return hit.json();
  let out = { address: null, city: null };
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}&accept-language=${lang},ru,en`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
    if (r.ok) {
      const d = await r.json(), a = d.address || {};
      const mah = /махалл|mahall/i.test(a.city || "") ? a.city : null;   // OSM sometimes tags a mahalla as a city
      const street = a.road || a.pedestrian || a.footway || a.neighbourhood || a.quarter || mah || a.suburb || null;
      out = {
        address: street ? [street, a.house_number].filter(Boolean).join(", ") : null,
        city: (mah ? null : a.city) || a.town || a.state || (a["ISO3166-2-lvl4"] === "UZ-TK" ? (lang === "uz" ? "Toshkent" : "Ташкент") : null),
        place: d.name && d.name !== street ? d.name : null,
      };
      if (cache) ctx?.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=2592000" } })).catch(() => {}));
    }
  } catch {}
  return out;
}
