// Toolbox — servidor local. Acessível apenas em http://localhost:3098
import express from "express";
import multer from "multer";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { ROOT, OUTPUT, TMP, DATA, IS_WIN, findTool, insideDir, safeName, uniquePath, outDir, readConfig, writeConfig } from "./lib/paths.mjs";
import { createJob, getJob, listJobs, finishJob, hasRunning } from "./lib/jobs.mjs";
import { GROUPS, groupFor, convert } from "./lib/convert.mjs";
import { download, FORMATS, listPlaylist } from "./lib/youtube.mjs";
import * as updater from "./lib/updater.mjs";
import { detectOffice } from "./lib/office.mjs";
import { installLibreOfficePortable } from "./lib/installer.mjs";
import * as sys from "./lib/system.mjs";
import * as net from "./lib/network.mjs";
import * as video from "./lib/video.mjs";
import * as wintools from "./lib/wintools.mjs";
import * as access from "./lib/access.mjs";
import { WebSocketServer } from "ws";
import { hub } from "./lib/sdr/hub.mjs";
import * as sdrInstall from "./lib/sdr/install.mjs";
import * as sats from "./lib/sdr/sat.mjs";
import * as clock from "./lib/clock.mjs";
import { attachChat, verifyUser, knownUser, pushEach, postFile, setFilesProvider } from "./lib/chat.mjs";
import * as share from "./lib/fileshare.mjs";
import { attachBlockverse } from "./lib/blockverse.mjs";
import { attachBeigeworks } from "./lib/beigeworks.mjs";
import * as cities from "./lib/cities.mjs";
import * as orbits from "./lib/orbits.mjs";
import * as mdns from "./lib/mdns.mjs";
import * as compat from "./lib/compat/index.mjs";

const PORT = Number(process.env.TOOLBOX_PORT) || 3098;
const HOST = "0.0.0.0"; // aceita conexões da rede local (ver lib/access.mjs)
const RESTART_CODE = 42; // o Toolbox.bat reinicia o servidor quando recebe este código
const AUTO_UPDATE_MIN = 30;

const app = express();
app.use(express.json());

// Bloqueia requisições disparadas por OUTROS sites (CSRF): a origem precisa ser a própria Toolbox
app.use("/api", (req, res, next) => {
  const origin = req.get("origin");
  if (req.method !== "GET" && origin) {
    let host = ""; try { host = new URL(origin).host; } catch {}
    if (host !== req.get("host")) return res.status(403).json({ error: "Origem não permitida" });
  }
  next();
});

// Acesso pela rede: o próprio PC entra direto; outros PCs precisam do acesso ligado (e da senha, se houver)
app.use(access.guard);
app.post("/api/login", (req, res) => {
  if (!access.checkPassword(req.body?.password)) return res.status(401).json({ error: "Senha incorreta." });
  res.setHeader("Set-Cookie", access.sessionCookie());
  res.json({ ok: true });
});
app.get("/api/whoami", (req, res) => res.json({
  local: access.isLocal(req), ip: access.clientIp(req), urls: access.lanUrls(PORT), ...access.settings(), nameUrl: nameUrl(),
}));
// Nome na rede (http://toolbox.local): respondedor mDNS + porta 80 (se estiver livre) para dispensar o ":3098"
let port80 = false;
const nameUrl = () => `http://${mdns.state.name}.local${port80 ? "" : `:${PORT}`}`;
const nameInfo = () => ({ url: nameUrl(), ok: mdns.state.ok, error: mdns.state.error, port80 });
app.get("/api/settings/lan", access.localOnly, (req, res) => res.json({ ...access.settings(), urls: access.lanUrls(PORT), name: nameInfo() }));
app.post("/api/settings/lan", access.localOnly, (req, res) => {
  try { const r = access.save(req.body || {}); mdns.setName(r.lanName, true); res.json({ ...r, name: nameInfo() }); }
  catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// ---------- Arquivos estáticos ----------
app.use(compat.middleware); // navegador antigo (TV, projetor): recebe tudo convertido; os atuais passam direto
setTimeout(compat.clean, 60000).unref();
app.use("/vendor/98", express.static(path.join(ROOT, "node_modules", "98.css", "dist")));
app.get("/vendor/satellite.js", (req, res) => res.sendFile(path.join(ROOT, "node_modules", "satellite.js", "dist", "satellite.min.js")));
app.get("/vendor/topojson.js", (req, res) => res.sendFile(path.join(ROOT, "node_modules", "topojson-client", "dist", "topojson-client.min.js")));
app.use("/tools", express.static(path.join(ROOT, "tools")));
app.use("/sites", express.static(path.join(ROOT, "sites")));
app.use("/", express.static(path.join(ROOT, "public")));

// ---------- Catálogo (desktop) ----------
function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; }
}

app.get("/api/catalog", (req, res) => {
  const items = [];
  for (const [dir, kind] of [["tools", "tool"], ["sites", "site"]]) {
    const base = path.join(ROOT, dir);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base).sort()) {
      const meta = readJson(path.join(base, slug, "meta.json"), null);
      if (!meta || meta.hidden) continue;
      items.push({
        slug, kind,
        title: meta.title || slug,
        description: meta.description || "",
        icon: meta.icon || (kind === "tool" ? "🛠️" : "🌐"),
        width: meta.width, height: meta.height,
        window: Boolean(meta.window), // abre em janela separada do navegador
        category: meta.category || (kind === "site" ? "Meus sites" : "Outras ferramentas"),
        order: meta.order ?? 100,
        url: `/${dir}/${slug}/`,
      });
    }
  }
  for (const l of readJson(path.join(ROOT, "links.json"), [])) {
    items.push({ kind: "link", slug: l.slug || l.url, title: l.title, description: l.description || "",
      icon: l.icon || "🔗", url: l.url, order: l.order ?? 100, external: /^https?:/.test(l.url), category: l.category || "Atalhos" });
  }
  items.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "pt-BR"));
  res.json({ items });
});

// ---------- Status / ferramentas externas ----------
const versionOf = (cmd, args) => new Promise(resolve => {
  if (!cmd) return resolve(null);
  execFile(cmd, args, { timeout: 15000, windowsHide: true }, (err, out) =>
    resolve(err ? null : String(out).split(/\r?\n/)[0].trim().slice(0, 80)));
});

let toolsCache = null;
async function toolStatus(force) {
  if (toolsCache && !force) return toolsCache;
  const [ytdlp, ffmpeg, soffice] = [findTool("yt-dlp"), findTool("ffmpeg"), findTool("soffice")];
  const [v1, v2, office] = await Promise.all([versionOf(ytdlp, ["--version"]), versionOf(ffmpeg, ["-version"]), detectOffice()]);
  const officeApps = Object.keys(office).filter(k => office[k]);
  toolsCache = {
    "yt-dlp": { ok: Boolean(v1), version: v1 },
    ffmpeg: { ok: Boolean(v2), version: v2?.replace(/^ffmpeg version /, "").split(" ")[0] },
    // documentos: Office já existente OU LibreOffice portátil
    documentos: {
      ok: Boolean(soffice || officeApps.length),
      version: [officeApps.length && `Office (${officeApps.join(", ")})`, soffice && "LibreOffice"].filter(Boolean).join(" + ") || null,
      office, libreoffice: Boolean(soffice),
    },
  };
  return toolsCache;
}

app.get("/api/status", async (req, res) => {
  res.json({
    tools: await toolStatus(req.query.refresh === "1"),
    update: updater.state,
    output: OUTPUT,
    busy: hasRunning(),
  });
});

// ---------- Tarefas ----------
app.get("/api/jobs", (req, res) => res.json(listJobs()));
app.get("/api/jobs/:id", (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "Tarefa não encontrada" });
  res.json({ ...job, log: job.log.slice(-15) });
});

// ---------- YouTube ----------
app.get("/api/youtube/formats", (req, res) => res.json(FORMATS));
app.post("/api/youtube/playlist", async (req, res) => {
  try { res.json(await listPlaylist(String(req.body?.url || ""))); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/youtube", (req, res) => {
  const { url } = req.body || {};
  if (!url || !/^https?:\/\//i.test(url)) return res.status(400).json({ error: "Informe uma URL válida." });
  const job = createJob("youtube", url);
  download(job, req.body).then(() => finishJob(job), err => finishJob(job, err));
  res.json({ id: job.id });
});

// ---------- Conversor de arquivos ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: TMP,
    // mantém a extensão: Office/LibreOffice identificam o formato por ela
    filename: (req, file, cb) => cb(null, `up-${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "")}`),
  }),
  limits: { fileSize: 8 * 1024 ** 3 },
});

app.get("/api/convert/formats", (req, res) => res.json(GROUPS));
app.post("/api/convert", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Nenhum arquivo enviado." });
  // multer entrega o nome em latin1; converte para UTF-8 (acentos)
  const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  const target = String(req.body.target || "").toLowerCase();
  if (!groupFor(path.extname(name).slice(1))) {
    fs.rm(req.file.path, () => {});
    return res.status(400).json({ error: "Formato não suportado." });
  }
  const job = createJob("convert", `${name} → .${target}`);
  convert(job, req.file.path, name, target, req.body)
    .then(out => { job.files.push(path.relative(OUTPUT, out)); finishJob(job); }, err => finishJob(job, err))
    .finally(() => fs.rm(req.file.path, () => {}));
  res.json({ id: job.id });
});

// ---------- Ferramentas do Windows (só comandos para copiar e arquivos para baixar) ----------
// irm <url> | iex  — versão servida pela própria Toolbox (só funciona no PC onde ela roda)
app.get("/win/update.ps1", (req, res) => {
  // usa o endereço pelo qual o PC chegou aqui (ex.: http://192.168.0.10:3098) — tudo pela rede local
  res.type("text/plain; charset=utf-8").send(wintools.bootstrap(`http://${req.get("host")}/tools/windows/scripts`));
});

// ---------- Rádio SDR ----------
app.get("/api/sdr/tools", (req, res) => res.json({ tools: sdrInstall.status(), windows: process.platform === "win32", demo: Boolean(readConfig().sdrDemo), device: hub.device }));
app.post("/api/sdr/install", access.localOnly, (req, res) => {
  const name = String(req.body?.name || "");
  const job = createJob("sdr-install", `Baixar ${name}`);
  sdrInstall.install(name, { log: m => { job.stage = m; }, onProgress: p => { job.progress = p; } })
    .then(() => { finishJob(job); if (name === "rtl_tcp") hub.restartSource(); }, err => finishJob(job, err));
  res.json({ id: job.id });
});
app.post("/api/sdr/zadig", access.localOnly, (req, res) => {
  try { sdrInstall.openZadig(); res.json({ ok: true }); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/sdr/demo", access.localOnly, (req, res) => { writeConfig({ sdrDemo: !!req.body?.on }); hub.restartSource(); res.json({ demo: !!req.body?.on }); });

// ---------- Satélites ----------
// Órbitas de satélites por categoria (OrbitView)
// ---------- FileDrop: arquivos compartilhados pela rede (aba "Arquivos" do chat) ----------
setFilesProvider(share.listFor);
share.setNotifier(() => pushEach(id => ({ type: "files", files: share.listFor(id) })));
const chatUser = (req, res) => {
  const id = String(req.get("x-chat-id") || "");
  if (verifyUser(id, req.get("x-chat-secret"))) return id;
  res.status(401).json({ error: "Identidade do chat inválida: recarregue a página." }); return null;
};
const shareErr = (res, e) => res.status(e.status && e.status < 600 ? e.status : 500).set("Connection", "close").json({ error: e.message });
app.get("/api/share", (req, res) => { const u = chatUser(req, res); if (u) res.json({ files: share.listFor(u), limits: share.limits() }); });
app.put("/api/share/upload", async (req, res) => {
  const u = chatUser(req, res); if (!u) return;
  const to = String(req.query.to || "*");
  if (to !== "*" && !knownUser(to)) return shareErr(res, Object.assign(new Error("Destinatário desconhecido."), { status: 400 }));
  try {
    const f = await share.upload(req, u, { name: req.query.name, to });
    postFile(u, f.to, f);
    res.json({ ok: true, id: f.id });
  } catch (e) { if (!res.headersSent && !req.destroyed) shareErr(res, e); }
});
app.post("/api/share/:id/ticket", (req, res) => { const u = chatUser(req, res); if (!u) return; try { res.json(share.ticket(req.params.id, u)); } catch (e) { shareErr(res, e); } });
app.post("/api/share/:id/extend", (req, res) => { const u = chatUser(req, res); if (!u) return; try { share.extend(req.params.id, u); res.json({ ok: true }); } catch (e) { shareErr(res, e); } });
app.delete("/api/share/:id", (req, res) => { const u = chatUser(req, res); if (!u) return; try { share.remove(req.params.id, u); res.json({ ok: true }); } catch (e) { shareErr(res, e); } });
app.get("/api/share/dl/:token/:name", (req, res) => share.serve(req, res, req.params.token));

app.get("/api/orbits/groups", (req, res) => res.json({ groups: orbits.list() }));
app.get("/api/orbits/group/:id", async (req, res) => { try { res.json(await orbits.group(req.params.id, req.query.refresh === "1")); } catch (e) { res.status(503).json({ error: e.message }); } });
app.get("/api/sat/info", async (req, res) => { try { res.json(await sats.info()); } catch (e) { res.status(500).json({ error: e.message }); } });
app.post("/api/sat/tle", async (req, res) => { await sats.getTle(true); res.json(await sats.info()); });
app.post("/api/sat/observer", (req, res) => { try { res.json(sats.setObserver(req.body || {})); } catch (e) { res.status(400).json({ error: e.message }); } });
app.post("/api/sat/auto", (req, res) => res.json(sats.setAuto(req.body?.norad, req.body?.on)));
app.post("/api/sat/record", async (req, res) => {
  try { res.json(req.body?.on ? sats.startPass(req.body.norad) : await sats.stopPass()); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get("/api/sat/images", (req, res) => res.json(sats.listImages().slice(0, 80)));

// ---------- NetCyties (jogo: cada IP é dono de uma cidade) ----------
const myCity = req => cities.cityIdFor(access.clientIp(req), access.isLocal(req));
const cityOut = (c, mine) => ({ ...c, mine, N: cities.N });
// Saves de jogos (progresso permanente): um arquivo por jogo e por aparelho (IP), em data/saves
const SAVE_GAMES = new Set(["rogue-bastion"]);
const saveFile = (req, game) => path.join(DATA, "saves", game, `${String(myCity(req)).replace(/[^\w.-]/g, "_")}.json`);
app.get("/api/save/:game", (req, res) => {
  if (!SAVE_GAMES.has(req.params.game)) return res.status(404).json({ error: "Jogo desconhecido." });
  try { res.json({ save: JSON.parse(fs.readFileSync(saveFile(req, req.params.game), "utf8")) }); } catch { res.json({ save: null }); }
});
app.put("/api/save/:game", (req, res) => {
  if (!SAVE_GAMES.has(req.params.game)) return res.status(404).json({ error: "Jogo desconhecido." });
  const body = JSON.stringify(req.body?.save ?? null);
  if (body.length > 32768) return res.status(413).json({ error: "Save grande demais." });
  const f = saveFile(req, req.params.game);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
  res.json({ ok: true });
});
app.get("/api/city/me", (req, res) => res.json({ city: cityOut(cities.getCity(myCity(req), true), true), tools: cities.TOOLS }));
app.get("/api/city/world", (req, res) => res.json({ ...cities.world(), me: myCity(req) }));
app.get("/api/city/view/:id", (req, res) => {
  const c = cities.getCity(String(req.params.id));
  c ? res.json({ city: cityOut(c, c.id === myCity(req)) }) : res.status(404).json({ error: "Cidade não encontrada." });
});
// obras: o servidor sempre usa o IP de quem pediu — ninguém mexe na cidade dos outros
app.post("/api/city/edit", (req, res) => {
  try { const r = cities.edit(myCity(req), String(req.body?.tool || ""), req.body?.cells); res.json({ city: cityOut(r.city, true), done: r.done, spent: r.spent }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/city/expand", (req, res) => { try { res.json({ city: cityOut(cities.expand(myCity(req)), true) }); } catch (e) { res.status(400).json({ error: e.message }); } });
app.post("/api/city/settings", (req, res) => res.json({ city: cityOut(cities.settings(myCity(req), req.body || {}), true) }));

// ---------- Relógios ----------
app.get("/api/clock/ntp", async (req, res) => res.json(await clock.checkAll()));
app.get("/api/clock/now", (req, res) => res.json({ now: Date.now() }));

// ---------- Editor de vídeo ----------
app.post("/api/video/upload", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Nenhum arquivo enviado." });
  const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  try {
    const rec = await video.register(req.file.path, name);
    let previewJob = null;
    if (rec.needsPreview) {
      const job = createJob("preview", `Prévia de ${name}`);
      video.makePreview(job, rec).then(() => finishJob(job), err => finishJob(job, err));
      previewJob = job.id;
    }
    const { file, preview, ...info } = rec;
    res.json({ ...info, previewJob });
  } catch (e) {
    fs.rm(req.file.path, () => {});
    res.status(400).json({ error: e.message });
  }
});
app.get("/api/video/:id/media", (req, res) => {
  const rec = video.get(req.params.id);
  if (!rec) return res.status(404).send("Vídeo não encontrado (o servidor reiniciou? abra de novo).");
  res.sendFile(rec.preview || rec.file);
});
app.post("/api/video/:id/export", (req, res) => {
  const rec = video.get(req.params.id);
  if (!rec) return res.status(404).json({ error: "Vídeo não encontrado — abra o arquivo de novo." });
  const job = createJob("video", `${rec.name} → .${req.body?.format || "mp4"}`);
  video.exportVideo(job, rec, req.body || {})
    .then(out => { job.files.push(path.relative(OUTPUT, out)); finishJob(job); }, err => finishJob(job, err));
  res.json({ id: job.id });
});
setInterval(video.cleanup, 3600e3);

// ---------- Salvar imagem (editor de imagens / quadro de vídeo) ----------
app.post("/api/save-image", express.raw({ type: ["image/*", "video/webm"], limit: "500mb" }), (req, res) => {
  const type = String(req.get("content-type") || "").split(";")[0];
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/webm": "webm" }[type];
  if (!ext || !req.body?.length) return res.status(400).json({ error: "Imagem inválida." });
  const base = safeName(String(req.query.name || "imagem").replace(/\.[a-z0-9]+$/i, ""));
  const folder = ext === "webm" ? "Vídeos" : String(req.query.folder || "") === "sdr" ? path.join("SDR", "Capturas") : "Imagens";
  const out = uniquePath(outDir(folder), base, ext);
  fs.writeFileSync(out, req.body);
  res.json({ file: path.relative(OUTPUT, out) });
});

// ---------- Arquivos de saída ----------
app.get("/api/files", (req, res) => {
  const full = insideDir(OUTPUT, String(req.query.f || ""));
  if (!full || !fs.existsSync(full)) return res.status(404).send("Arquivo não encontrado");
  if (req.query.view === "1") return res.sendFile(full);
  res.download(full);
});


// ---------- Câmbio (com cache para funcionar offline) ----------
const FX_CACHE = path.join(DATA, "cambio.json");
app.get("/api/currency", async (req, res) => {
  const cache = readJson(FX_CACHE, null);
  const fresh = cache && Date.now() - cache.fetched < 60 * 60 * 1000;
  if (fresh && req.query.refresh !== "1") return res.json(cache);
  try {
    let data;
    try {
      const r = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(10000) });
      const j = await r.json();
      if (j.result !== "success") throw new Error("falha");
      data = { base: "USD", rates: j.rates, date: j.time_last_update_utc, source: "ExchangeRate-API (open.er-api.com)" };
    } catch {
      const r = await fetch("https://api.frankfurter.app/latest?from=USD", { signal: AbortSignal.timeout(10000) });
      const j = await r.json();
      data = { base: "USD", rates: { USD: 1, ...j.rates }, date: j.date, source: "Frankfurter (BCE)" };
    }
    data.fetched = Date.now();
    fs.writeFileSync(FX_CACHE, JSON.stringify(data));
    res.json(data);
  } catch {
    if (cache) return res.json({ ...cache, stale: true });
    res.status(503).json({ error: "Sem conexão e sem cotações salvas." });
  }
});

// ---------- Atualizações ----------
app.post("/api/update/check", async (req, res) => res.json(await updater.checkUpdates()));
app.post("/api/update/apply", access.localOnly, async (req, res) => {
  try {
    const changed = await updater.applyUpdate();
    res.json({ ok: true, restarting: changed });
    if (changed) setTimeout(() => process.exit(RESTART_CODE), 500);
  } catch (e) {
    res.status(500).json({ error: String(e.stderr || e.message).slice(0, 400) });
  }
});
app.post("/api/tools/update", access.localOnly, (req, res) => {
  const ytdlp = findTool("yt-dlp");
  if (!ytdlp) return res.status(400).json({ error: "yt-dlp não instalado." });
  execFile(ytdlp, ["-U"], { timeout: 120000, windowsHide: true }, (err, out, errOut) => {
    toolsCache = null;
    res.json({ ok: !err, output: String(out || errOut).trim().slice(-600) });
  });
});

// ---------- Monitor de desempenho (só leitura) ----------
app.get("/api/system/perf", async (req, res) => res.json(await sys.performance()));

// ---------- Dispositivos na rede ----------
let lastScan = null;
app.get("/api/network/interfaces", (req, res) => res.json(net.localNetworks()));
app.get("/api/network/last", (req, res) => res.json({ result: lastScan,
  running: listJobs().find(j => j.type === "netscan" && j.status === "running")?.id || null }));
app.post("/api/network/scan", (req, res) => {
  const running = listJobs().find(j => j.type === "netscan" && j.status === "running");
  if (running) return res.json({ id: running.id });
  const job = createJob("netscan", "Varredura da rede");
  job.stage = "Procurando aparelhos…";
  net.scan({ address: req.body?.address, bits: req.body?.bits || "auto", onProgress: (p, msg) => { job.progress = p; if (msg) job.stage = msg; } })
    .then(r => { job.result = r; lastScan = r; finishJob(job); }, err => finishJob(job, err));
  res.json({ id: job.id });
});

// LibreOffice portátil: baixado e extraído para runtime/ só quando o usuário pede
app.post("/api/tools/libreoffice", access.localOnly, (req, res) => {
  const running = listJobs().find(j => j.type === "libreoffice" && j.status === "running");
  if (running) return res.json({ id: running.id });
  const job = createJob("libreoffice", "LibreOffice portátil");
  installLibreOfficePortable({
    log: msg => { job.stage = msg; job.log.push(msg); },
    onProgress: pct => { job.progress = pct; },
  }).then(() => { toolsCache = null; finishJob(job); }, err => finishJob(job, err));
  res.json({ id: job.id });
});

// Verificação periódica: atualiza sozinho quando não há tarefas rodando
async function autoUpdate() {
  await updater.checkUpdates();
  if (updater.state.behind > 0 && !hasRunning()) {
    try {
      if (await updater.applyUpdate()) {
        console.log("Atualização aplicada — reiniciando…");
        process.exit(RESTART_CODE);
      }
    } catch (e) {
      updater.state.error = `Falha ao aplicar atualização: ${e.message}`;
    }
  }
}

// ---------- Início ----------
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
await updater.currentVersion();

const httpServer = app.listen(PORT, HOST, () => {
  httpServer.requestTimeout = 0; // envios grandes do FileDrop podem passar dos 5 min padrão do Node
  const url = `http://localhost:${PORT}`;
  const lan = access.lanUrls(PORT).filter(u => !u.virtual).map(u => `    ${u.url}`).join("\n");
  console.log(`\n  Toolbox rodando em ${url}`);
  if (lan) console.log(`  Na rede (outros PCs): \n${lan}${access.settings().hasPassword ? "\n  (protegido por senha)" : ""}`);
  if (access.settings().lanAccess) setTimeout(() => console.log(mdns.state.ok ? `  Pelo nome: ${nameUrl()}\n` : `  (nome ${mdns.state.name}.local indisponível: ${mdns.state.error})\n`), 1500);
  console.log(`  Arquivos salvos em: ${OUTPUT}\n  (feche esta janela para encerrar)\n`);
  if (process.argv.includes("--open")) {
    const [cmd, args] = IS_WIN ? ["cmd", ["/c", "start", "", url]] : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
    spawn(cmd, args, { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  }
  if (updater.state.available) {
    setTimeout(autoUpdate, 5000);
    setInterval(autoUpdate, AUTO_UPDATE_MIN * 60 * 1000);
  }
});

// WebSocket do rádio SDR (espectro, áudio, eventos). Mesma regra de acesso das páginas.
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
// WebSocket do chat entre os aparelhos conectados
const chatWss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
function onUpgrade(req, socket, head) {
  if (!access.allowUpgrade(req)) { socket.destroy(); return; }
  if (req.url.startsWith("/ws/sdr")) wss.handleUpgrade(req, socket, head, ws => hub.attach(ws, req));
  else if (req.url.startsWith("/ws/chat")) chatWss.handleUpgrade(req, socket, head, ws => attachChat(ws, req));
  else if (req.url.startsWith("/ws/blockverse")) chatWss.handleUpgrade(req, socket, head, ws => attachBlockverse(ws, req));
  else if (req.url.startsWith("/ws/beigeworks")) chatWss.handleUpgrade(req, socket, head, ws => attachBeigeworks(ws, req));
  else socket.destroy();
}
httpServer.on("upgrade", onUpgrade);

// Mesma Toolbox também na porta 80, para abrir só http://toolbox.local (se a porta estiver ocupada, fica só a 3098)
if (PORT !== 80 && !process.env.TOOLBOX_NO_PORT80) {
  const s80 = http.createServer(app);
  s80.requestTimeout = 0;
  s80.on("error", () => {});
  s80.on("upgrade", onUpgrade);
  s80.listen(80, HOST, () => { port80 = true; });
}
mdns.start(access.settings().lanName, () => access.settings().lanAccess);
