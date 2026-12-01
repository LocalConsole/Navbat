// QR codes for venue links: a PNG for Telegram and an SVG + printable card page (A6, minimal orange).
import qrcode from "qrcode-generator";
import { esc } from "./tg.js";
import { CAT_ICON } from "./texts.js";

const ORANGE = [234, 88, 12];   // #EA580C

function matrix(text) {
  const q = qrcode(0, "M");     // auto version, medium error correction (survives a small logo-free print)
  q.addData(text, "Byte");
  q.make();
  const n = q.getModuleCount();
  return { n, dark: (r, c) => q.isDark(r, c) };
}

// ---------- PNG (palette: 0 = white, 1 = orange), deflate via CompressionStream ("deflate" = zlib format)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
async function zlib(bytes) {
  const cs = new CompressionStream("deflate");
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function qrPng(text, scale = 24, margin = 4) {
  const { n, dark } = matrix(text);
  const size = (n + margin * 2) * scale;
  const raw = new Uint8Array((size + 1) * size);   // each row: filter byte 0 + one palette index per pixel
  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / scale) - margin;
    for (let x = 0; x < size; x++) {
      const c = Math.floor(x / scale) - margin;
      raw[y * (size + 1) + 1 + x] = r >= 0 && c >= 0 && r < n && c < n && dark(r, c) ? 1 : 0;
    }
  }
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, size); dv.setUint32(4, size); ihdr[8] = 8; ihdr[9] = 3;   // 8-bit, palette
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr),
    chunk("PLTE", new Uint8Array([255, 255, 255, ...ORANGE])), chunk("IDAT", await zlib(raw)), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ---------- SVG: rounded dots, with the three finder squares drawn as rounded frames
export function qrSvg(text, color = "#EA580C") {
  const { n, dark } = matrix(text);
  const finder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  let dots = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c) && !finder(r, c)) dots += `<rect x="${c + 0.08}" y="${r + 0.08}" width="0.84" height="0.84" rx="0.3"/>`;
  const eye = (x, y) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.6" fill="none" stroke="${color}" stroke-width="1"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.8"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="geometricPrecision"><g fill="${color}">${dots}${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}</g></svg>`;
}

// ---------- printable card: A6 portrait, white, one orange accent, the QR as the hero
export function cardHtml(v, link, lang, hasLogo) {
  const ru = lang !== "uz";
  const T = ru
    ? { title: "Запишитесь онлайн", sub: "Наведите камеру телефона на код", steps: ["Выберите услугу", "Выберите день и время", "Готово — напомним за час"], print: "Распечатать", tip: "Совет: печатайте в формате A6 или A5, без полей." }
    : { title: "Onlayn yoziling", sub: "Telefon kamerasini kodga qarating", steps: ["Xizmatni tanlang", "Kun va vaqtni tanlang", "Tayyor — bir soat oldin eslatamiz"], print: "Chop etish", tip: "Maslahat: A6 yoki A5 formatda, chegarasiz chop eting." };
  const mark = hasLogo ? `<img class="logo" src="/logo/${v.id}" alt="">` : `<div class="logo icon">${CAT_ICON[v.category] || "✨"}</div>`;
  return `<!doctype html><html lang="${ru ? "ru" : "uz"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(v.name)} — QR</title>
<style>
@page { size: A6 portrait; margin: 0 }
* { box-sizing: border-box; margin: 0 }
body { font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; background: #f4f1ee; color: #1c1917; display: grid; place-items: center; min-height: 100vh; gap: 16px; padding: 24px }
.card { width: 105mm; height: 148mm; background: #fff; border-radius: 6mm; padding: 9mm 8mm 7mm; display: flex; flex-direction: column; align-items: center; text-align: center; box-shadow: 0 10px 40px rgba(28,25,23,.08); position: relative; overflow: hidden }
.card::before { content: ""; position: absolute; inset: 0 0 auto 0; height: 2.2mm; background: #EA580C }
.logo { width: 15mm; height: 15mm; border-radius: 50%; object-fit: cover; margin-bottom: 3mm }
.icon { display: grid; place-items: center; font-size: 8mm; background: #FFF4EC }
h1 { font-size: 6.2mm; line-height: 1.15; font-weight: 700; letter-spacing: -.01em; max-width: 88mm; overflow-wrap: anywhere }
.title { margin-top: 2.2mm; font-size: 4.2mm; font-weight: 600; color: #EA580C }
.qr { width: 58mm; height: 58mm; margin: 5mm 0 3mm }
.sub { font-size: 3.1mm; color: #78716c }
ol { list-style: none; padding: 0; margin-top: auto; display: flex; gap: 2mm; width: 100% }
li { flex: 1; font-size: 2.6mm; line-height: 1.3; color: #44403c; background: #FFF7F0; border-radius: 2mm; padding: 2mm 1.5mm }
li b { display: block; color: #EA580C; font-size: 3.4mm }
.foot { margin-top: 3mm; font-size: 2.4mm; color: #a8a29e; letter-spacing: .02em }
.bar { display: flex; gap: 12px; align-items: center; font-size: 14px; color: #78716c }
button { font: inherit; font-weight: 600; background: #EA580C; color: #fff; border: 0; border-radius: 10px; padding: 12px 22px; cursor: pointer }
@media print { body { background: #fff; padding: 0; display: block; min-height: 0 } .bar { display: none } .card { box-shadow: none; border-radius: 0 } }
</style></head><body>
<div class="card">
  ${mark}
  <h1>${esc(v.name)}</h1>
  <div class="title">${T.title}</div>
  <div class="qr">${qrSvg(link)}</div>
  <div class="sub">${T.sub}</div>
  <ol>${T.steps.map((s, i) => `<li><b>${i + 1}</b>${s}</li>`).join("")}</ol>
  <div class="foot">Navbat · ${esc(link.replace(/^https:\/\//, ""))}</div>
</div>
<div class="bar"><button onclick="print()">🖨 ${T.print}</button><span>${T.tip}</span></div>
</body></html>`;
}
