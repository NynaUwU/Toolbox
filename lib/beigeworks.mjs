// BeigeWorks — servidor das fábricas (WebSocket /ws/beigeworks).
// O servidor é o relógio: junta os comandos de todos, carimba com o número do passo e repassa. Cada navegador
// roda a mesma simulação (tools/beigeworks/sim.mjs). A fábrica para quando não há ninguém nela.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DATA } from "./paths.mjs";
import { isLocal } from "./access.mjs";
import { Sim, TPS, VER, clean } from "../tools/beigeworks/sim.mjs";

const DIR = path.join(DATA, "beigeworks"), MAX_ROOMS = 12, MAX_CMDS = 30;
const file = id => path.join(DIR, `${id}.json`);
const text = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, n);
const rooms = new Map(); // id -> { id, name, sim (só quando alguém entra), info, players, queue }
let timer = null, nextPid = 1;

function load() { // lista as fábricas salvas (o estado completo só é lido quando alguém entra)
  if (rooms.size) return;
  try { for (const f of fs.readdirSync(DIR)) { const m = /^([a-z0-9]{4,16})\.json$/.exec(f); if (!m) continue; try { const s = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); rooms.set(m[1], { id: m[1], name: s.name, info: s.info, created: s.created || 0, players: new Set(), queue: [] }); } catch (e) { console.error(`BeigeWorks: não consegui ler ${f}: ${e.message}`); } } } catch {}
  if (!rooms.size) create("Fábrica principal", "principal");
}
function create(name, id = randomBytes(5).toString("hex")) {
  const r = { id, name, created: Date.now(), players: new Set(), queue: [], sim: new Sim({ seed: 1 + randomBytes(3).readUIntBE(0, 3) }) }; rooms.set(id, r); save(r); return r;
}
function wake(r) { if (!r.sim) { const s = JSON.parse(fs.readFileSync(file(r.id), "utf8")); r.sim = new Sim(s.state); r.created = s.created || 0; } }
function save(r) {
  if (!r.sim) return; r.info = { ms: r.sim.ms, money: r.sim.money, tick: r.sim.tick, at: Date.now() };
  try { fs.mkdirSync(DIR, { recursive: true }); const tmp = `${file(r.id)}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ name: r.name, created: r.created, info: r.info, state: r.sim.dump() })); fs.renameSync(tmp, file(r.id)); r.saved = r.sim.tick; } catch (e) { console.error(`BeigeWorks: não consegui salvar: ${e.message}`); }
}
process.on("exit", () => { for (const r of rooms.values()) if (r.players.size) save(r); });

const send = (ws, o) => { if (ws.readyState === 1) ws.send(typeof o === "string" ? o : JSON.stringify(o)); };
const all = (r, o, except) => { const s = JSON.stringify(o); for (const p of r.players) if (p !== except) send(p.ws, s); };
const list = local => ({ t: "rooms", v: VER, local, rooms: [...rooms.values()].sort((a, b) => a.created - b.created).map(r => ({ id: r.id, name: r.name, players: [...r.players].map(p => p.name), ...(r.sim ? { ms: r.sim.ms, tick: r.sim.tick } : r.info) })) });
const who = r => ({ t: "who", players: [...r.players].map(p => ({ id: p.id, name: p.name, c: p.c })) });
const state = (r, p) => ({ t: "init", you: p.id, room: r.id, name: r.name, state: r.sim.dump() });

function tick(r) {
  const s = r.sim, cmds = r.queue.splice(0, 400); for (const [, c] of cmds) s.run(c); s.step(); s.ev.length = 0; for (const p of r.players) p.n = 0;
  const m = [s.tick]; if (cmds.length) m.push(cmds); if (s.tick % (TPS * 4) === 0) { if (m.length < 2) m.push(0); m.push(s.hash()); } all(r, m);
  if (s.tick - (r.saved || 0) >= TPS * 30) save(r);
}
function clock() { // relógio único, que compensa atrasos sem disparar rajadas longas
  if (timer) return; let next = performance.now();
  timer = setInterval(() => { const live = [...rooms.values()].filter(r => r.players.size); if (!live.length) { clearInterval(timer); timer = null; return; } const now = performance.now(); if (now - next > 1000) next = now; for (let k = 0; k < 3 && now >= next; k++) { next += 1000 / TPS; for (const r of live) try { tick(r); } catch (e) { console.error("BeigeWorks:", e); } } }, 1000 / TPS / 2);
}
function leave(p) { const r = p.room; if (!r) return; p.room = null; r.players.delete(p); if (r.players.size) all(r, who(r)); else { save(r); r.sim = null; r.queue = []; } }

export function attachBeigeworks(ws, req) {
  load(); const p = { id: nextPid++, ws, name: "Visitante", c: 0, room: null, n: 0 }, local = isLocal(req); send(ws, list(local));
  ws.on("message", raw => {
    let m; try { m = JSON.parse(raw); } catch { return; } const r = p.room;
    if (Array.isArray(m)) { if (!r) return; const c = clean(m); if (c && ++p.n <= MAX_CMDS) r.queue.push([p.id, c]); return; }
    switch (m?.t) {
      case "list": return send(ws, list(local));
      case "name": p.name = text(m.name, 24) || "Visitante"; if (r) all(r, who(r)); return;
      case "new": case "join": {
        let q = m.t === "join" ? rooms.get(String(m.room)) : null; if (m.t === "new") { if (rooms.size >= MAX_ROOMS) return send(ws, { t: "err", text: `Já existem ${MAX_ROOMS} fábricas. Apague uma antes de criar outra.` }); q = create(text(m.name, 32) || "Fábrica nova"); }
        if (!q) return send(ws, { t: "err", text: "Essa fábrica não existe mais." }); p.name = text(m.who, 24) || p.name; leave(p);
        try { wake(q); } catch (e) { return send(ws, { t: "err", text: `Não consegui abrir a fábrica: ${e.message}` }); }
        const used = new Set([...q.players].map(x => x.c)); p.c = [0, 1, 2, 3, 4, 5, 6, 7].find(k => !used.has(k)) ?? p.id % 8; q.players.add(p); p.room = q; send(ws, state(q, p)); all(q, who(q)); return clock();
      }
      case "sync": if (r && Date.now() - (p.synced || 0) > 1500) { p.synced = Date.now(); send(ws, state(r, p)); } return;
      case "leave": leave(p); return send(ws, list(local));
      case "m": if (r && [m.x, m.y].every(Number.isFinite)) all(r, { t: "m", id: p.id, x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10, k: Number.isInteger(m.k) ? m.k : 0 }, p); return;
      case "del": { // só no PC da Toolbox; o arquivo é guardado como .apagada
        const q = rooms.get(String(m.room)); if (!local || !q) return; if (q.players.size) return send(ws, { t: "err", text: "Tem gente jogando nessa fábrica agora." }); rooms.delete(q.id); try { fs.renameSync(file(q.id), path.join(DIR, `${q.id}.apagada`)); } catch {} if (!rooms.size) create("Fábrica principal", "principal"); return send(ws, list(local));
      }
    }
  });
  ws.on("close", () => leave(p)); ws.on("error", () => {});
}
