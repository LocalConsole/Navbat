// Navbat — relay on Render.
// Some providers in Uzbekistan cut browser connections to *.workers.dev, so the Android app and the Mini App reach the Worker through
// onrender.com; every request is passed through, unchanged, to the Cloudflare Worker.
// No dependencies: Node 18+ (global fetch). Env: WORKER_URL (default below), PORT (Render sets it).
import http from "node:http";
import { Readable } from "node:stream";

const WORKER = (process.env.WORKER_URL || "https://navbat-bot.navbat-bot.workers.dev").replace(/\/$/, "");
const PORT = process.env.PORT || 10000;
const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "host", "content-length", "accept-encoding"]);

http.createServer(async (req, res) => {
  if (req.url === "/healthz") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("ok"); }
  try {
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
    headers["x-forwarded-for"] = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "";
    const hasBody = !["GET", "HEAD"].includes(req.method);
    const r = await fetch(WORKER + req.url, {
      method: req.method, headers, redirect: "manual",
      body: hasBody ? Readable.toWeb(req) : undefined, duplex: hasBody ? "half" : undefined,
      signal: AbortSignal.timeout(90000),
    });
    const out = {};
    r.headers.forEach((v, k) => { if (!HOP.has(k) && k !== "content-encoding") out[k] = v; });
    if (out.location) out.location = out.location.replace(WORKER, "");
    res.writeHead(r.status, out);
    if (r.body && req.method !== "HEAD") Readable.fromWeb(r.body).pipe(res); else res.end();
  } catch (e) {
    console.error(req.method, req.url, e?.message);
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "relay", detail: String(e?.message || e).slice(0, 200) }));
  }
}).listen(PORT, () => console.log("relay on", PORT, "→", WORKER));
