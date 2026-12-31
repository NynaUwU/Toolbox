// Navegadores antigos (TV, projetor, tablet): converte na hora o HTML/JS/CSS da Toolbox para o Chromium 66 em diante.
// Navegador atual não passa por aqui: recebe os arquivos como estão. A conversão usa o Babel numa thread à parte (não
// trava o rádio nem os downloads) e fica guardada em data/compat, então só a primeira abertura de cada página demora.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Worker } from "node:worker_threads";
import { ROOT, DATA } from "../paths.mjs";

const VERSION = "1";                                   // mude ao alterar a conversão: descarta o que está guardado
const CACHE = path.join(DATA, "compat");
const MOUNTS = [["/tools/", "tools"], ["/sites/", "sites"], ["/", "public"]];
const TYPES = { ".html": "html", ".js": "js", ".mjs": "js", ".css": "css" };
const MAX = 4e6;

/** Pelo nome do motor ou pelo cookie que public/assets/remote.js grava quando o motor não entende a sintaxe atual
    (muito navegador de TV se apresenta como mais novo do que é). */
export function isOld(req) {
  if (/(?:^|;\s*)compat=1/.test(req.headers.cookie || "")) return true;
  const ua = req.headers["user-agent"] || "", v = re => Number((ua.match(re) || [])[1]);
  const chrome = v(/Chrom(?:e|ium)\/(\d+)/);
  if (chrome) return chrome < 94;
  if (v(/Firefox\/(\d+)/)) return v(/Firefox\/(\d+)/) < 93;
  return /Safari\//.test(ua) && v(/Version\/(\d+)/) < 16;
}

let worker = null, seq = 0, idle = null; const waiting = new Map();
function convert(code, module) {
  if (!worker) {
    worker = new Worker(new URL("./worker.mjs", import.meta.url));
    worker.on("message", m => { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error)) : w.resolve(m.code); });
    const down = e => { worker = null; for (const w of waiting.values()) w.reject(e instanceof Error ? e : new Error("conversor encerrado")); waiting.clear(); };
    worker.on("error", down); worker.on("exit", down);
  }
  clearTimeout(idle); idle = setTimeout(() => { if (!waiting.size) worker?.terminate(); }, 120000); idle.unref(); // o Babel ocupa ~100 MB: não fica à toa
  worker.unref();
  return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage({ id, code, module }); });
}

/** "inset" (Chromium 87) vira top/right/bottom/left. */
const css = s => s.replace(/(^|[;{\s])inset:\s*([^;}"']+?)(\s*!important)?\s*(?=[;}])/g, (m, a, v, imp = "") => {
  const p = v.trim().split(/\s+(?![^(]*\))/), q = [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
  return a + ["top", "right", "bottom", "left"].map((k, i) => `${k}: ${q[i]}${imp}`).join("; ");
});

async function html(s) {
  const parts = []; let last = 0;
  for (const m of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const type = (m[1].match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1] || "";
    if (/\bsrc\s*=/i.test(m[1]) || !m[2].trim() || (type && type !== "module" && !/javascript/i.test(type))) continue;
    const at = m.index + m[0].indexOf(">") + 1;
    parts.push(s.slice(last, at), convert(m[2], type === "module").catch(() => m[2])); last = at + m[2].length;
  }
  parts.push(s.slice(last));
  s = (await Promise.all(parts)).map((p, i) => (i % 2 ? p.replace(/<\/script/gi, "<\\/script") : p)).join("");
  s = s.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, a, b, c) => a + css(b) + c);
  const tag = '<script src="/assets/compat.js"></script>';
  return /<head(?:\s[^>]*)?>/i.test(s) ? s.replace(/<head(?:\s[^>]*)?>/i, h => h + tag) : tag + s;
}

const running = new Map();
async function build(file, kind) {
  const src = await fs.promises.readFile(file, "utf8");
  const key = crypto.createHash("sha1").update(VERSION + kind + path.extname(file) + src).digest("hex"), saved = path.join(CACHE, key);
  try { return { key, body: await fs.promises.readFile(saved, "utf8") }; } catch {}
  if (!running.has(key)) running.set(key, (async () => {
    // .js pode ser módulo ou script comum: o worker decide pelo que está escrito
    const body = kind === "css" ? css(src) : kind === "html" ? await html(src) : await convert(src, path.extname(file) === ".mjs" ? true : null);
    try { await fs.promises.mkdir(CACHE, { recursive: true }); await fs.promises.writeFile(saved + ".tmp", body); await fs.promises.rename(saved + ".tmp", saved); } catch {}
    return body;
  })().finally(() => running.delete(key)));
  return { key, body: await running.get(key) };
}

export async function middleware(req, res, next) {
  if ((req.method !== "GET" && req.method !== "HEAD") || !isOld(req)) return next();
  try {
    let p = decodeURIComponent(req.path); if (p.endsWith("/")) p += "index.html";
    const kind = TYPES[path.extname(p).toLowerCase()];
    if (!kind || p === "/assets/compat.js" || p.startsWith("/vendor/98/")) return next();
    const [url, dir] = MOUNTS.find(([u]) => p.startsWith(u)), base = path.join(ROOT, dir), file = path.normalize(path.join(base, p.slice(url.length)));
    if (!file.startsWith(base + path.sep)) return next();
    const st = await fs.promises.stat(file).catch(() => null);
    if (!st?.isFile() || st.size > MAX) return next();
    const { key, body } = await build(file, kind);
    res.set({ "Cache-Control": "no-cache", Vary: "User-Agent, Cookie", ETag: `"c${key}"` });
    if (req.headers["if-none-match"] === `"c${key}"`) return res.status(304).end();
    res.type(kind).send(body);
  } catch (e) { console.error("compat:", req.path, e.message); next(); }
}

/** Apaga conversões que ninguém usa há 30 dias (arquivos que mudaram numa atualização). */
export function clean() {
  try { for (const f of fs.readdirSync(CACHE)) { const p = path.join(CACHE, f); if (Date.now() - fs.statSync(p).atimeMs > 30 * 864e5) fs.rmSync(p, { force: true }); } } catch {}
}
