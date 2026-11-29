// Órbitas de satélites por categoria (CelesTrak, formato TLE), com cache em data/orbits.
// O navegador recebe as linhas TLE e calcula as posições com o satellite.js.
import fs from "node:fs";
import path from "node:path";
import { DATA } from "./paths.mjs";

/** Categorias (grupos do CelesTrak). */
export const GROUPS = [
  { id: "stations", name: "Estações espaciais", color: "#ffff55", on: true },
  { id: "visual", name: "Mais brilhantes (vistos a olho nu)", color: "#ffffff", on: true },
  { id: "weather", name: "Meteorológicos", color: "#55ffff", on: true },
  { id: "amateur", name: "Radioamador", color: "#ff8855", on: false },
  { id: "gps-ops", name: "GPS (EUA)", color: "#55ff55", on: false },
  { id: "glo-ops", name: "GLONASS (Rússia)", color: "#ff5555", on: false },
  { id: "galileo", name: "Galileo (Europa)", color: "#5599ff", on: false },
  { id: "beidou", name: "BeiDou (China)", color: "#ffaa00", on: false },
  { id: "geo", name: "Geoestacionários", color: "#cc88ff", on: false },
  { id: "science", name: "Científicos", color: "#88ffcc", on: false },
  { id: "resource", name: "Observação da Terra", color: "#aaff55", on: false },
  { id: "iridium-NEXT", name: "Iridium (telefone)", color: "#ff55aa", on: false },
  { id: "oneweb", name: "OneWeb (internet)", color: "#55aaff", on: false },
  { id: "starlink", name: "Starlink (internet) — milhares", color: "#9aa6ff", on: false },
  { id: "last-30-days", name: "Lançados nos últimos 30 dias", color: "#ff3fd8", on: false },
];

const DIR = path.join(DATA, "orbits");
const MAX_AGE = 12 * 3600e3, MIN_REFRESH = 2 * 3600e3; // o CelesTrak pede no máximo 1 download a cada 2 h por grupo
const file = id => path.join(DIR, `${id.replace(/[^\w-]/g, "_")}.json`);
const read = id => { try { return JSON.parse(fs.readFileSync(file(id), "utf8")); } catch { return null; } };

function parseTle(text) {
  const lines = text.split(/\r?\n/).map(l => l.trimEnd()).filter(Boolean), out = [];
  for (let i = 0; i + 2 < lines.length + 1; i++) {
    if (lines[i + 1]?.startsWith("1 ") && lines[i + 2]?.startsWith("2 ")) { out.push([lines[i].trim(), lines[i + 1], lines[i + 2]]); i += 2; }
  }
  return out;
}

/** TLEs de uma categoria: usa o cache se for recente, senão baixa (e cai no cache antigo se falhar). */
export async function group(id, force = false) {
  if (!GROUPS.some(g => g.id === id)) throw new Error("Categoria desconhecida.");
  const cached = read(id), age = cached ? Date.now() - cached.fetched : Infinity;
  if (cached && (force ? age < MIN_REFRESH : age < MAX_AGE)) return cached;
  try {
    const r = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${encodeURIComponent(id)}&FORMAT=tle`, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "toolbox-local" } });
    if (!r.ok) throw new Error(`CelesTrak respondeu ${r.status}`);
    const sats = parseTle(await r.text());
    if (!sats.length) throw new Error("resposta vazia");
    const data = { fetched: Date.now(), sats };
    fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file(id), JSON.stringify(data));
    return data;
  } catch (e) {
    if (cached) return { ...cached, stale: true, error: e.message };
    throw new Error(`Sem internet para baixar as órbitas (${e.message}).`);
  }
}

export function list() {
  return GROUPS.map(g => { const c = read(g.id); return { ...g, count: c?.sats.length || 0, fetched: c?.fetched || 0 }; });
}
