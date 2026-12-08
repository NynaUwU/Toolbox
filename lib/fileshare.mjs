// FileDrop: arquivos compartilhados entre os aparelhos da rede (aba "Arquivos" do chat).
// - Cada arquivo fica disponível por 5 min depois de enviado (o dono pode estender ou apagar).
// - Quem já começou a baixar ganha um "ticket": o arquivo continua no disco até esse download
//   terminar ou ficar parado por 15 min, mesmo depois de expirar. O link aceita Range, então
//   o "Retomar" do navegador continua de onde parou.
// - Os arquivos ficam em tmp/share (apagada ao iniciar a Toolbox); nada é executado ou aberto.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { TMP } from "./paths.mjs";

export const TTL = 5 * 60e3;               // disponível por 5 min
const MAX_LIFE = 60 * 60e3;                // "+5 min" até no máximo 1 h à frente
const GRACE = 15 * 60e3;                   // download interrompido: dá para retomar até 15 min depois
const DONE_KEEP = 60e3;                    // download concluído: o link ainda vale por 1 min
const MAX_FILE = 8 * 1024 ** 3;            // 8 GB por arquivo
const MAX_TOTAL = 20 * 1024 ** 3;          // 20 GB somando tudo
const MIN_FREE = 2 * 1024 ** 3;            // deixa pelo menos 2 GB livres no disco
const DIR = path.join(TMP, "share");

const files = new Map();   // id -> arquivo
const tickets = new Map(); // token -> { file, user, last, active, got, done }
let notify = () => {}, notifyTimer = null;
export const setNotifier = fn => { notify = fn; };
const changed = () => { if (!notifyTimer) notifyTimer = setTimeout(() => { notifyTimer = null; notify(); }, 250); };

const err = (status, message) => Object.assign(new Error(message), { status });
const gb = n => `${(n / 1024 ** 3).toFixed(n < 10 * 1024 ** 3 ? 1 : 0)} GB`;

/** Nome seguro para mostrar e para o download (sem pastas nem caracteres proibidos no Windows). */
function cleanName(s) {
  let n = String(s ?? "").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_").replace(/^[\s.]+|[\s.]+$/g, "");
  if (n.length > 180) { const ext = path.extname(n).slice(0, 20); n = n.slice(0, 180 - ext.length) + ext; }
  return n || "arquivo";
}

const visible = (f, user) => f.to === "*" || f.to === user || f.from === user;
const alive = (t, now) => t.active > 0 || (t.done ? now - t.done < DONE_KEEP : now - t.last < GRACE);
const ticketOf = (f, user, now) => { for (const t of f.tickets) if (t.user === user && alive(t, now)) return t; return null; };
const dlUrl = t => `/api/share/dl/${t.token}/${encodeURIComponent(t.file.name)}`;
const pct = (t, f) => (f.size ? Math.min(100, Math.floor((t.got / f.size) * 100)) : 100);

/** Lista do que este usuário pode ver agora. `left` = ms até expirar (evita depender do relógio de cada aparelho). */
export function listFor(user) {
  const now = Date.now(), out = [];
  for (const f of files.values()) {
    if (f.uploading || !visible(f, user)) continue;
    const expired = now >= f.expires, mine = f.from === user, t = ticketOf(f, user, now);
    const live = [...f.tickets].filter(x => alive(x, now));
    if (expired && !t && !(mine && live.length)) continue;
    out.push({
      id: f.id, name: f.name, size: f.size, from: f.from, to: f.to, mine, expired, left: Math.max(0, f.expires - now),
      my: t && { url: dlUrl(t), pct: pct(t, f), active: t.active > 0, done: Boolean(t.done) },
      // o dono vê quem está baixando (os outros só veem quantos)
      downloads: mine ? live.filter(x => x.user !== user).map(x => ({ user: x.user, pct: pct(x, f), active: x.active > 0, done: Boolean(x.done) })) : undefined,
      downloading: live.filter(x => x.active > 0).length,
    });
  }
  return out.sort((a, b) => b.left - a.left);
}

export function limits() { return { ttl: TTL, maxFile: MAX_FILE, maxTotal: MAX_TOTAL }; }

function freeSpace() {
  try { const s = fs.statfsSync(DIR); return s.bavail * s.bsize; } catch { return Infinity; }
}

/** Recebe o corpo da requisição (o arquivo cru) e grava em tmp/share. */
export function upload(req, user, { name, to }) {
  const size = Number(req.get("content-length"));
  if (!Number.isFinite(size) || size < 0) throw err(411, "Tamanho do arquivo desconhecido.");
  if (size > MAX_FILE) throw err(413, `Arquivo grande demais (limite ${gb(MAX_FILE)}).`);
  let used = 0; for (const f of files.values()) used += f.size;
  if (used + size > MAX_TOTAL) throw err(507, `Espaço do FileDrop cheio (${gb(MAX_TOTAL)} no total). Espere alguns arquivos expirarem.`);
  fs.mkdirSync(DIR, { recursive: true });
  if (freeSpace() - size < MIN_FREE) throw err(507, "Pouco espaço livre no disco do PC da Toolbox.");

  const id = randomBytes(6).toString("hex");
  const f = { id, name: cleanName(name), size, from: user, to: to || "*", path: path.join(DIR, id), uploading: true, created: 0, expires: 0, tickets: new Set() };
  files.set(id, f);
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(f.path);
    let got = 0, failed = false;
    const fail = e => {
      if (failed) return; failed = true;
      req.unpipe(out); out.destroy(); files.delete(id); fs.rm(f.path, { force: true }, () => {});
      reject(e);
    };
    req.on("data", c => { got += c.length; if (got > size) fail(err(400, "Recebi mais dados do que o tamanho informado.")); });
    req.on("aborted", () => fail(err(499, "Envio cancelado.")));
    req.on("error", fail); out.on("error", e => fail(err(500, `Erro ao gravar: ${e.message}`)));
    out.on("finish", () => {
      if (failed) return;
      if (got !== size) return fail(err(400, "Envio incompleto."));
      f.uploading = false; f.created = Date.now(); f.expires = f.created + TTL;
      changed(); resolve(f);
    });
    req.pipe(out);
  });
}

function own(id, user) {
  const f = files.get(id);
  if (!f || f.uploading) throw err(404, "Arquivo não encontrado (talvez já tenha expirado).");
  if (f.from !== user) throw err(403, "Só quem enviou pode fazer isso.");
  return f;
}

/** Apaga na hora (interrompe quem estiver baixando). */
export function remove(id, user) {
  const f = own(id, user);
  for (const t of f.tickets) { tickets.delete(t.token); for (const r of t.conns) r.destroy(); }
  files.delete(id); fs.rm(f.path, { force: true }, () => {}); changed();
}

/** +5 min (até 1 h à frente). */
export function extend(id, user) {
  const f = own(id, user), now = Date.now();
  f.expires = Math.min(Math.max(f.expires, now) + TTL, now + MAX_LIFE); changed();
}

/** Link de download para este usuário. Depois de expirar, só quem já tinha começado continua. */
export function ticket(id, user) {
  const f = files.get(id), now = Date.now();
  if (!f || f.uploading || !visible(f, user)) throw err(404, "Arquivo não encontrado.");
  let t = ticketOf(f, user, now);
  if (!t || (t.done && !t.active)) {
    if (now >= f.expires) { if (t) return { url: dlUrl(t) }; throw err(410, "Este arquivo expirou."); }
    if (t) { f.tickets.delete(t); tickets.delete(t.token); }
    t = { token: randomBytes(16).toString("hex"), file: f, user, last: now, active: 0, got: 0, done: 0, conns: new Set() };
    f.tickets.add(t); tickets.set(t.token, t); changed();
  }
  return { url: dlUrl(t) };
}

/** Entrega o arquivo (com suporte a Range para retomar). */
export function serve(req, res, token) {
  const t = tickets.get(token), now = Date.now();
  if (!t || !alive(t, now) || !files.has(t.file.id)) return res.status(410).type("text/plain; charset=utf-8").send("Este link de download expirou.");
  const f = t.file, etag = `"${f.id}-${f.size}"`;
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  res.set({
    "Accept-Ranges": "bytes", ETag: etag, "Last-Modified": new Date(f.created).toUTCString(),
    "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
  });
  let start = 0, end = f.size - 1, partial = false;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.get("range") || "");
  const ifRange = req.get("if-range");
  if (range && f.size && (!ifRange || ifRange === etag || ifRange === res.get("Last-Modified"))) {
    if (range[1]) { start = +range[1]; if (range[2]) end = Math.min(+range[2], f.size - 1); }
    else if (range[2]) start = Math.max(0, f.size - +range[2]);
    if (start > end || start >= f.size) { res.set("Content-Range", `bytes */${f.size}`); return res.status(416).end(); }
    partial = true;
  }
  res.status(partial ? 206 : 200).set("Content-Length", String(f.size ? end - start + 1 : 0));
  if (partial) res.set("Content-Range", `bytes ${start}-${end}/${f.size}`);
  t.last = now;
  if (req.method === "HEAD" || !f.size) { if (!f.size) { t.done = now; changed(); } return res.end(); }

  const stream = fs.createReadStream(f.path, { start, end });
  let sent = 0;
  t.active++; t.conns.add(res); changed();
  stream.on("data", c => { sent += c.length; t.got = Math.max(t.got, start + sent); t.last = Date.now(); });
  const finish = () => {
    if (!t.conns.delete(res)) return;
    t.active--; t.last = Date.now();
    if (end === f.size - 1 && sent === end - start + 1 && res.writableFinished) t.done = Date.now();
    changed();
  };
  res.on("close", () => { stream.destroy(); finish(); });
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

// Limpeza: apaga o que expirou e não tem download em andamento; enquanto há downloads, avisa o progresso.
setInterval(() => {
  const now = Date.now(); let dirty = false, active = false;
  for (const f of files.values()) {
    if (f.uploading) continue;
    for (const t of f.tickets) if (!alive(t, now)) { f.tickets.delete(t); tickets.delete(t.token); dirty = true; } else if (t.active) active = true;
    if (now >= f.expires && !f.tickets.size) { files.delete(f.id); fs.rm(f.path, { force: true }, () => {}); dirty = true; }
    else if (now >= f.expires && !f.announcedExpiry) { f.announcedExpiry = true; dirty = true; }
  }
  if (dirty || active) changed();
}, 1000).unref();
