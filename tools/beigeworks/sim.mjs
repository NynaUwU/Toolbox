// BeigeWorks — simulação da fábrica, compartilhada pelo servidor (lib/beigeworks.mjs) e pelo navegador.
// Todos rodam o MESMO passo a passo a partir dos mesmos comandos, então só os comandos passam pela rede.
// Regra de ouro: só inteiros e sorteio próprio (nada de Math.random, Math.sin ou relógio), senão os aparelhos divergem.

export const VER = 1; // aumente ao mudar qualquer regra: páginas abertas com a versão antiga recarregam sozinhas
export const W = 128, H = 128, TPS = 10, GAP = 64, FULL = 256;
export const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // direções: 0 direita, 1 baixo, 2 esquerda, 3 cima

// ---------- itens ----------
export const ITEMS = [
  ["Minério de ferro", 1], ["Minério de cobre", 1], ["Areia de quartzo", 1], ["Carvão", 1], ["Petróleo", 2],
  ["Chapa de ferro", 2], ["Barra de cobre", 2], ["Vidro", 3], ["Silício", 5], ["Plástico", 3],
  ["Fio de cobre", 1], ["Placa virgem", 8], ["Chip", 12], ["Motor", 9], ["Disquete", 4],
  ["Teclado", 22], ["Mouse de bolinha", 25], ["Memória RAM", 48], ["Fonte", 26], ["Disco rígido", 38],
  ["Gabinete bege", 21], ["Placa-mãe", 82], ["Monitor de tubo", 45], ["PC 98", 340], ["PC completo", 680],
].map(([name, price], id) => ({ id, name, price }));
export const I = { ironOre: 0, copperOre: 1, sand: 2, coal: 3, oil: 4, iron: 5, copper: 6, glass: 7, silicon: 8, plastic: 9, wire: 10, pcb: 11, chip: 12, motor: 13, floppy: 14, keyboard: 15, mouse: 16, ram: 17, psu: 18, hdd: 19, case: 20, board: 21, monitor: 22, pc: 23, kit: 24 };

// ---------- construções ----------
export const T = { belt: 1, fast: 2, split: 3, sort: 4, cross: 5, drill: 6, furnace: 7, asm: 8, refinery: 9, gen: 10, pole: 11, solar: 12, silo: 13, dock: 14 };
// s = lado, kw = consumo, opt = funciona sem energia (na metade da velocidade), ms = contrato que libera
export const B = [];
const b = (t, name, s, cost, ms, o = {}) => { B[t] = { t, name, w: s, h: o.h || s, cost, ms, kw: 0, ...o }; };
b(T.belt, "Esteira", 1, 1, 0, { move: 32, tip: "Leva 5 itens por segundo. Clique e arraste para traçar o caminho." });
b(T.fast, "Esteira rápida", 1, 6, 8, { move: 64, tip: "Leva 10 itens por segundo. Pode ser colocada por cima da comum." });
b(T.split, "Divisor", 1, 12, 1, { tip: "Recebe de qualquer lado e reparte igualmente entre as saídas." });
b(T.sort, "Separador", 1, 20, 4, { tip: "O item escolhido segue reto; os outros saem pelos lados." });
b(T.cross, "Cruzamento", 1, 10, 1, { tip: "Deixa duas esteiras se cruzarem sem misturar." });
b(T.drill, "Extrator", 2, 60, 0, { kw: 10, opt: 1, tip: "Coloque sobre um depósito. Quanto mais quadrados de minério embaixo, mais rápido. Com energia, dobra." });
b(T.furnace, "Forno", 2, 90, 1, { kw: 20, opt: 1, tip: "Derrete minério. Com energia, dobra a velocidade." });
b(T.asm, "Montadora", 3, 320, 2, { kw: 30, tip: "Escolha uma receita. Só funciona com energia." });
b(T.refinery, "Refinaria", 3, 500, 4, { kw: 40, tip: "Transforma petróleo em plástico. Só funciona com energia." });
b(T.gen, "Gerador a carvão", 2, 160, 2, { cap: 120, tip: "Queima carvão e alimenta os postes perto dele. Só gasta o que for usado." });
b(T.pole, "Poste", 1, 8, 2, { tip: "Liga tudo num raio de 3 quadrados e se conecta sozinho a outros postes a até 7." });
b(T.solar, "Painel solar", 2, 800, 7, { sun: 25, tip: "Energia de graça, sem combustível." });
b(T.silo, "Depósito", 2, 120, 3, { tip: "Guarda até 300 de um só item e solta pela saída." });
b(T.dock, "Doca de entrega", 4, 3000, 5, { h: 3, tip: "Tudo o que chega aqui é vendido e conta para contratos e pedidos." });
export const REACH = 3, LINK2 = 56, SILO = 300, FUEL = 4800, GENMAX = 10;

// ---------- receitas (t = décimos de segundo com energia) ----------
export const R = [];
const r = (m, inn, out, t, ms) => R.push({ id: R.length, m, in: inn, out: out[0], n: out[1], t, ms });
r(T.furnace, [[0, 1]], [5, 1], 16, 1); r(T.furnace, [[1, 1]], [6, 1], 16, 1); r(T.furnace, [[2, 2]], [7, 1], 20, 6); r(T.furnace, [[2, 2], [3, 1]], [8, 1], 30, 8);
r(T.refinery, [[4, 1]], [9, 1], 10, 4);
r(T.asm, [[6, 1]], [10, 2], 10, 2); r(T.asm, [[5, 1], [10, 3]], [13, 1], 25, 3); r(T.asm, [[9, 1], [5, 1]], [14, 2], 20, 5); r(T.asm, [[5, 4], [9, 2]], [20, 1], 40, 5);
r(T.asm, [[9, 1], [10, 2]], [11, 1], 20, 6); r(T.asm, [[9, 2], [11, 1]], [15, 1], 30, 7); r(T.asm, [[5, 2], [10, 4], [11, 1]], [18, 1], 35, 7);
r(T.asm, [[8, 1], [10, 2]], [12, 1], 25, 8); r(T.asm, [[9, 1], [12, 1], [10, 1]], [16, 1], 30, 9); r(T.asm, [[11, 1], [12, 2]], [17, 1], 40, 9);
r(T.asm, [[7, 4], [11, 1], [9, 2], [10, 2]], [22, 1], 50, 10); r(T.asm, [[5, 2], [12, 1], [13, 1]], [19, 1], 45, 10); r(T.asm, [[11, 2], [12, 3], [6, 1]], [21, 1], 60, 11);
r(T.asm, [[20, 1], [21, 1], [17, 1], [19, 1], [18, 1]], [23, 1], 80, 12); r(T.asm, [[23, 1], [22, 1], [15, 1], [16, 1]], [24, 1], 60, 13);
export const recipesOf = t => R.filter(x => x.m === t);
export const recipeFor = item => R.find(x => x.out === item);

// ---------- contratos (campanha) ----------
export const MS = [
  { name: "Primeira entrega", who: "Ferro-velho do Tião", need: [[0, 20]], pay: 200, how: "Coloque um Extrator sobre os quadrados de ferro (os alaranjados). Depois arraste uma Esteira da saída dele, a seta amarela, até a Doca." },
  { name: "Chapa na mão", who: "Serralheria União", need: [[5, 30]], pay: 300, how: "Coloque um Forno no meio do caminho: a esteira entra por um lado e a chapa sai pela seta." },
  { name: "Dois metais", who: "Oficina do Beto", need: [[5, 25], [6, 40]], pay: 700, how: "Ache o cobre (quadrados esverdeados) e monte outra linha com Extrator e Forno. As duas podem entrar na mesma Doca." },
  { name: "Luz, enfim", who: "Elétrica Faísca", need: [[10, 100]], pay: 700, how: "Leve carvão a um Gerador e ligue tudo com Postes. A Montadora transforma barra de cobre em fio." },
  { name: "Pequenos motores", who: "Brinquedos Pirueta", need: [[13, 30]], pay: 1200, how: "O motor usa chapa de ferro e fio. As duas coisas podem chegar em esteiras diferentes ou misturadas na mesma." },
  { name: "Era do plástico", who: "Potes & Cia", need: [[9, 80]], pay: 1500, how: "Coloque um Extrator com energia sobre o petróleo (manchas pretas) e leve até a Refinaria." },
  { name: "1,44 MB", who: "Papelaria Central", need: [[14, 120], [20, 15]], pay: 2200, how: "Disquetes e gabinetes usam plástico e ferro. O Divisor ajuda a repartir a mesma linha entre várias máquinas." },
  { name: "Trilhas verdes", who: "Eletrônica Trovão", need: [[11, 60]], pay: 2600, how: "A placa virgem leva plástico e fio. Ela entra em quase tudo daqui para a frente, então faça bastante." },
  { name: "Escritório novo", who: "Contábil Zero a Zero", need: [[15, 30], [18, 25]], pay: 4000, how: "Teclados e fontes. Se a energia cair, abra o Monitor de energia e construa mais geradores." },
  { name: "Vale do silício", who: "Laboratório Poli", need: [[12, 80]], pay: 6000, how: "No Forno, escolha a receita de silício: areia e carvão. Junto com fio, vira chip na Montadora." },
  { name: "Clique duplo", who: "Lan house Cometa", need: [[16, 40], [17, 25]], pay: 9000, how: "Mouses e memórias. O Separador tira um item específico de uma esteira misturada." },
  { name: "Tela grande", who: "Locadora Reprise", need: [[22, 30], [19, 25]], pay: 13000, how: "O monitor pede vidro, que sai do Forno com areia. O disco rígido usa os motores do começo." },
  { name: "O coração", who: "Assistência Bit a Bit", need: [[21, 25]], pay: 18000, how: "A placa-mãe leva placas virgens, chips e cobre." },
  { name: "PC 98", who: "Escola Municipal Aurora", need: [[23, 15]], pay: 30000, how: "Gabinete, placa-mãe, memória, disco e fonte: cinco entradas numa Montadora só. Use os três lados livres dela." },
  { name: "Tudo na caixa", who: "Magazine Pechincha", need: [[24, 15]], pay: 60000, how: "PC, monitor, teclado e mouse. É o produto final da fábrica." },
];
const WHO = ["Padaria Pão Quente", "Vídeo Locadora 2000", "Colégio São Bento", "Dona Neide", "Bazar do Ari", "Rádio Maré FM", "Banco Tostão", "Clínica Sorriso", "Fliperama Turbo", "Prefeitura", "Jornal da Vila", "Agência Cometa", "Hotel Miramar", "Autoescola Rumo", "Gráfica Veloz"];
/** Contrato número k; depois do último, encomendas cada vez maiores para sempre. */
export function contract(k) { if (k < MS.length) return MS[k]; const n = k - MS.length + 1; return { name: `Expansão ${n}`, who: WHO[n * 7 % WHO.length], need: [[24, 20 + 10 * n]], pay: 60000 + 25000 * n, how: "A fábrica já faz de tudo. Agora é escala: mais linhas, esteiras rápidas e melhorias." }; }

// ---------- melhorias ----------
export const UP = [
  { name: "Brocas de vídia", what: "Extratores 20% mais rápidos", cost: 600, max: 8 }, { name: "Fornalha turbinada", what: "Fornos e refinarias 20% mais rápidos", cost: 800, max: 8 },
  { name: "Linha de montagem", what: "Montadoras 20% mais rápidas", cost: 1200, max: 8 }, { name: "Turbina nova", what: "Geradores e painéis com 20% mais força", cost: 900, max: 8 }, { name: "Bom de conversa", what: "Pedidos pagam 20% a mais de bônus", cost: 1000, max: 8 },
];
export const upCost = (k, l) => { let c = UP[k].cost; for (let i = 0; i < l; i++) c = Math.floor(c * 9 / 5); return c; };

// ---------- terreno ----------
const hash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
export { hash };
export const DOCK0 = [62, 62];
export const ORE = ["", "Ferro", "Cobre", "Areia de quartzo", "Carvão", "Petróleo"]; // ore k dá o item k-1
export function terrain(seed) {
  const ore = new Uint8Array(W * H), wat = new Uint8Array(W * H), cx = 64, cy = 63;
  const blob = (a, x0, y0, rad, v, s, ok) => { for (let y = y0 - rad - 2; y <= y0 + rad + 2; y++) for (let x = x0 - rad - 2; x <= x0 + rad + 2; x++) { if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const d = (x - x0) ** 2 + (y - y0) ** 2, n = (hash(x >> 1, y >> 1, s) % 60 + hash(x, y, s + 1) % 25); if (d * 100 < rad * rad * (62 + n) && ok(x, y)) a[y * W + x] = v; } };
  const far = (x, y, d) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) > d, U = [[100, 0], [71, 71], [0, 100], [-71, 71], [-100, 0], [-71, -71], [0, -100], [71, -71]];
  // depósitos iniciais em volta da doca, cada um numa direção
  const turn = hash(1, 2, seed) % 8, near = [[1, 13, 4], [2, 16, 4], [4, 18, 4], [3, 22, 5], [5, 29, 3]], step = hash(3, 4, seed) % 2 ? 3 : 5, spots = [];
  near.forEach(([v, dist, rad], i) => { const u = U[(turn + i * step) % 8], x = cx + Math.floor(u[0] * dist / 100) + hash(i, 5, seed) % 5 - 2, y = cy + Math.floor(u[1] * dist / 100) + hash(i, 6, seed) % 5 - 2; spots.push([x, y, rad, v]); });
  for (let i = 0, n = 0; i < 400 && n < 26; i++) { const x = 6 + hash(i, 11, seed) % (W - 12), y = 6 + hash(i, 12, seed) % (H - 12), rad = 4 + hash(i, 13, seed) % 4, v = 1 + hash(i, 14, seed) % 5; if (!far(x, y, 24) || spots.some(q => (q[0] - x) ** 2 + (q[1] - y) ** 2 < (q[2] + rad + 6) ** 2)) continue; spots.push([x, y, v === 5 ? 3 + rad % 2 : rad, v]); n++; }
  spots.forEach(([x, y, rad, v], i) => blob(ore, x, y, rad, v, seed + 50 + i, (a, b2) => far(a, b2, 5)));
  for (let i = 0; i < 14; i++) blob(wat, hash(i, 21, seed) % W, hash(i, 22, seed) % H, 4 + hash(i, 23, seed) % 7, 1, seed + 200 + i, (x, y) => far(x, y, 12) && !spots.some(q => (q[0] - x) ** 2 + (q[1] - y) ** 2 < (q[2] + 4) ** 2));
  return { ore, wat };
}

// ---------- geometria ----------
/** Quadrado de onde sai a produção (dentro da máquina) e o vizinho que a recebe. */
export function port(t, x, y, d) { const { w: s, h } = B[t], k = (s - 1) >> 1; const [px, py] = d === 0 ? [s - 1, k] : d === 1 ? [s - 1 - k, h - 1] : d === 2 ? [0, h - 1 - k] : [k, 0]; return [x + px, y + py, x + px + DX[d], y + py + DY[d]]; }
const isMove = t => t >= 1 && t <= 5, isBelt = t => t === 1 || t === 2;
export { isMove, isBelt };

const err = { cost: "Dinheiro insuficiente.", busy: "Já tem algo construído aqui.", out: "Fora do terreno.", water: "Não dá para construir na água.", ore: "O extrator precisa ficar sobre um depósito.", lock: "Ainda não foi liberado: cumpra o contrato atual.", dock: "A fábrica precisa de pelo menos uma doca." };

export class Sim {
  constructor(o) {
    this.seed = o.seed | 0; const t = terrain(this.seed); this.ore = t.ore; this.wat = t.wat; this.grid = new Int32Array(W * H); this.ents = new Map(); this.ev = []; this.dirty = true; this.nets = []; this.order = [];
    this.tick = 0; this.rng = this.seed ^ 0x5bd1e995; this.money = 350; this.ms = 0; this.mp = []; this.up = UP.map(() => 0); this.orders = [null, null, null]; this.wait = [300, 600, 900]; this.nextId = 1; this.made = ITEMS.map(() => 0); this.sold = ITEMS.map(() => 0); this.earned = 0; this.done = 0;
    if (o.ents) { for (const k of ["tick", "rng", "money", "ms", "mp", "up", "orders", "wait", "nextId", "made", "sold", "earned", "done"]) this[k] = structuredClone(o[k]); for (const e of o.ents) this.link(structuredClone(e)); } else this.link(this.make(T.dock, ...DOCK0, 0, -1));
  }
  rand(n) { let a = (this.rng = (this.rng + 0x6D2B79F5) | 0); a = Math.imul(a ^ (a >>> 15), 1 | a); a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a; return ((a ^ (a >>> 14)) >>> 0) % n; }
  dump() { const o = { v: 1, seed: this.seed }; for (const k of ["tick", "rng", "money", "ms", "mp", "up", "orders", "wait", "nextId", "made", "sold", "earned", "done"]) o[k] = this[k]; o.ents = [...this.ents.values()].map(({ mv, net, act, sat, ...e }) => e); return o; }

  // ----- construções -----
  make(t, x, y, d, rec) {
    const e = { id: this.nextId++, t, x, y, d };
    if (isBelt(t)) { e.it = []; e.ps = []; e.fr = []; e.ld = -1; e.wt = 0; } else if (t === T.split || t === T.sort) { e.q = []; e.rr = 0; if (t === T.sort) e.rec = rec ?? -1; } else if (t === T.cross) e.q = [[], [], [], []];
    else if (t === T.gen) { e.n = 0; e.fu = 0; } else if (t === T.silo) { e.it = -1; e.n = 0; }
    else if (t === T.drill) { const c = [0, 0, 0, 0, 0, 0]; this.cells(t, x, y, i => c[this.ore[i]]++); c[0] = 0; e.ore = c.indexOf(Math.max(...c)); e.c = c[e.ore]; e.out = 0; e.pr = 0; e.on = 0; }
    else if (B[t].kw) { e.rec = rec ?? -1; e.inv = []; e.out = 0; e.pr = 0; e.on = 0; if (t === T.refinery) e.rec = 4; e.auto = t === T.furnace && e.rec < 0 ? 1 : 0; this.clearInv(e); }
    return e;
  }
  clearInv(e) { e.inv = e.rec >= 0 ? R[e.rec].in.map(() => 0) : []; e.out = 0; e.pr = 0; e.on = 0; }
  cells(t, x, y, fn) { const { w, h } = B[t]; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) fn((y + j) * W + x + i, x + i, y + j); }
  link(e) { this.ents.set(e.id, e); this.cells(e.t, e.x, e.y, i => { this.grid[i] = e.id; }); if (isBelt(e.t)) e.mv = e.it.map(() => 0); this.dirty = true; return e; }
  unlink(e) { this.ents.delete(e.id); this.cells(e.t, e.x, e.y, i => { this.grid[i] = 0; }); this.dirty = true; }
  at(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? undefined : this.ents.get(this.grid[y * W + x]); }
  unlocked(o) { return this.ms >= o.ms; }
  /** Motivo de não poder construir, ou "" se pode. */
  why(t, x, y) {
    const def = B[t], { w, h } = def; if (!this.unlocked(def)) return err.lock; if (x < 0 || y < 0 || x + w > W || y + h > H) return err.out;
    let bad = "", ore = 0; this.cells(t, x, y, i => { if (this.wat[i]) bad = err.water; const e = this.ents.get(this.grid[i]); if (e && !(isMove(t) && isMove(e.t))) bad ||= err.busy; ore += this.ore[i] > 0; });
    if (!bad && t === T.drill && !ore) bad = err.ore; if (!bad) { const old = isMove(t) && this.at(x, y); if (this.money < def.cost - (old ? B[old.t].cost : 0)) bad = err.cost; } return bad;
  }
  build(t, x, y, d, rec) {
    if (!B[t]) return err.lock; const old = isMove(t) && this.at(x, y); if (old && old.t === t && old.d === d && (t !== T.sort || old.rec === rec)) return "";
    const bad = this.why(t, x, y); if (bad) return bad; this.money -= B[t].cost; if (old) { this.money += B[old.t].cost; this.unlink(old); }
    if (rec >= 0 && t !== T.sort && !(R[rec]?.m === t && this.unlocked(R[rec]))) rec = -1; const e = this.make(t, x, y, d, rec); if (old && isBelt(t) && isBelt(old.t)) { e.it = old.it; e.ps = old.ps; e.fr = old.fr; } this.link(e); this.ev.push(["build", e.id]); return "";
  }
  remove(e) { if (e.t === T.dock && [...this.ents.values()].filter(q => q.t === T.dock).length < 2) return err.dock; this.unlink(e); this.money += B[e.t].cost; this.ev.push(["gone", e.t, e.x, e.y]); return ""; }

  /** Executa um comando já conferido pelo servidor. Devolve o motivo se falhou. */
  run(c) {
    switch (c[0]) {
      case "b": return this.build(c[1], c[2], c[3], c[4], c[5]);
      case "p": { let bad = "", ok = 0; for (let i = 1; i + 4 < c.length; i += 5) { const w = this.build(c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4]); if (w) bad = w; else ok++; if (w === err.cost) break; } return ok && bad !== err.cost ? "" : bad; } // várias de uma vez (traçar esteira, colar)
      case "x": { let bad = ""; const s = new Set(); for (let y = c[2]; y <= c[4]; y++) for (let x = c[1]; x <= c[3]; x++) { const e = this.at(x, y); if (e) s.add(e); } for (const e of s) bad = this.remove(e) || bad; return bad; }
      case "r": { const e = this.ents.get(c[1]), k = c[2]; if (!e) return ""; if (e.t === T.sort) { e.rec = k >= 0 && ITEMS[k] ? k : -1; return ""; } if (e.t === T.furnace && k < 0) { e.rec = -1; e.auto = 1; this.clearInv(e); return ""; } if (R[k]?.m !== e.t || !this.unlocked(R[k])) return err.lock; if (e.rec !== k || e.auto) { e.rec = k; if (e.t === T.furnace) e.auto = 0; this.clearInv(e); } return ""; }
      case "t": { const e = this.ents.get(c[1]); if (e && e.t !== T.dock) { e.d = (e.d + 1) & 3; this.dirty = true; } return ""; }
      case "u": { const k = c[1], l = this.up[k]; if (l == null || l >= UP[k].max) return ""; const p = upCost(k, l); if (this.money < p) return err.cost; this.money -= p; this.up[k]++; this.ev.push(["up", k]); return ""; }
      case "o": { if (this.orders[c[1]]) { this.orders[c[1]] = null; this.wait[c[1]] = this.tick + 300; } return ""; }
    }
    return "";
  }

  // ----- ligações: ordem das esteiras (de quem recebe para quem manda) e redes de energia -----
  relink() {
    this.dirty = false; this.ver = (this.ver || 0) + 1; const seen = new Set(), out = [];
    for (const s of this.ents.values()) { // busca em profundidade sem recursão: a fábrica pode ter milhares de esteiras em fila
      if (!isMove(s.t) || seen.has(s.id)) continue; const st = [[s, 0]]; seen.add(s.id);
      while (st.length) { const top = st[st.length - 1], [e, k] = top; if (k >= (isBelt(e.t) ? 1 : 4)) { out.push(e); st.pop(); continue; } top[1]++; const d = isBelt(e.t) ? e.d : k, n = this.at(e.x + DX[d], e.y + DY[d]); if (n && isMove(n.t) && !seen.has(n.id)) { seen.add(n.id); st.push([n, 0]); } }
    }
    this.order = out; this.mach = [...this.ents.values()].filter(e => !isMove(e.t) && e.t !== T.pole && e.t !== T.dock && e.t !== T.solar);
    // energia
    const poles = [...this.ents.values()].filter(e => e.t === T.pole), up = new Map(poles.map(p => [p.id, p.id])), find = a => { while (up.get(a) !== a) a = up.get(a); return a; }; this.wires = [];
    for (const p of poles) for (let y = p.y - 7; y <= p.y + 7; y++) for (let x = p.x - 7; x <= p.x + 7; x++) { const q = this.at(x, y); if (!q || q.t !== T.pole || q.id <= p.id || (q.x - p.x) ** 2 + (q.y - p.y) ** 2 > LINK2) continue; const a = find(p.id), c = find(q.id); this.wires.push([p, q, a !== c]); if (a !== c) up.set(Math.max(a, c), Math.min(a, c)); }
    const nets = new Map(); this.nets = []; for (const p of poles) { const k = find(p.id); if (!nets.has(k)) { const n = { id: k, use: [], gen: [], sun: 0, dem: 0, cap: 0, sat: 0, poles: 0 }; nets.set(k, n); this.nets.push(n); } nets.get(k).poles++; p.net = nets.get(k); }
    for (const e of this.ents.values()) { const def = B[e.t]; if (!def.kw && !def.cap && !def.sun) continue; e.net = null; let best = null; for (let y = e.y - REACH; y < e.y + def.h + REACH; y++) for (let x = e.x - REACH; x < e.x + def.w + REACH; x++) { const q = this.at(x, y); if (q && q.t === T.pole && (!best || q.id < best.id)) best = q; } if (!best) continue; e.net = best.net; if (def.kw) e.net.use.push(e); else if (def.cap) e.net.gen.push(e); else e.net.sun++; }
  }

  // ----- transporte -----
  /** Tenta entregar `it` andando na direção d; `over` = quanto já passou da borda. */
  offer(e, it, d, over) {
    if (!e) return false;
    switch (e.t) {
      case T.belt: case T.fast: {
        if (((d + 2) & 3) === e.d) return false; const n = e.ps.length, bit = 1 << d; if (n >= 4 || (n && e.ps[n - 1] < GAP)) { e.wt |= bit; return false; }
        if (e.ld === d && (e.wt & ~bit)) { e.wt = bit; return false; } // reveza com quem está esperando do outro lado
        e.ld = d; e.wt &= ~bit; const p = n ? Math.min(over, e.ps[n - 1] - GAP) : over; e.it.push(it); e.ps.push(p); e.fr.push(d); e.mv.push(B[e.t].move); return true;
      }
      case T.split: case T.sort: { const n = e.q.length; if (n >= 4 || (n && e.q[n - 1][1] < 1)) return false; e.q.push([it, 0, d]); return true; }
      case T.cross: { const q = e.q[d], n = q.length; if (n >= 4 || (n && q[n - 1][1] < 1)) return false; q.push([it, 0]); return true; }
      case T.furnace: case T.asm: case T.refinery: {
        if (e.auto && it !== (R[e.rec]?.in[0][0] ?? -1)) { if (e.on || e.out || e.inv.some(v => v)) return false; const k = R.find(q => q.m === T.furnace && q.in.length === 1 && q.in[0][0] === it && this.unlocked(q)); if (!k) return false; e.rec = k.id; e.inv = [0]; e.pr = 0; }
        if (e.rec < 0) return false; const rin = R[e.rec].in; for (let i = 0; i < rin.length; i++) if (rin[i][0] === it) { if (e.inv[i] >= rin[i][1] * 3) return false; e.inv[i]++; return true; } return false;
      }
      case T.gen: if (it !== I.coal || e.n >= GENMAX) return false; e.n++; return true;
      case T.silo: if (e.n >= SILO || (e.n && e.it !== it)) return false; e.it = it; e.n++; return true;
      case T.dock: this.sell(e, it); return true;
    }
    return false;
  }
  sell(e, it) {
    const p = ITEMS[it].price; this.money += p; this.earned += p; this.sold[it]++; this.ev.push(["sell", e.id, it, p]);
    const need = contract(this.ms).need, k = need.findIndex((q, i) => q[0] === it && (this.mp[i] || 0) < q[1]);
    if (k >= 0) { while (this.mp.length < need.length) this.mp.push(0); this.mp[k]++; if (need.every((q, i) => this.mp[i] >= q[1])) { const c = contract(this.ms); this.money += c.pay; this.earned += c.pay; this.ev.push(["contract", this.ms]); this.ms++; this.mp = []; } return; }
    for (let i = 0; i < 3; i++) { const o = this.orders[i]; if (!o || o.item !== it) continue; if (++o.got >= o.n) { this.money += o.pay; this.earned += o.pay; this.done++; this.ev.push(["order", i, o.pay]); this.orders[i] = null; this.wait[i] = this.tick + 150; } return; }
  }
  stepBelt(e) {
    const v = B[e.t].move, ps = e.ps, mv = e.mv; let lim = FULL + v;
    for (let i = 0; i < ps.length; i++) {
      let p = Math.min(ps[i] + v, lim); if (p < ps[i]) p = ps[i];
      if (p >= FULL) { if (this.offer(this.at(e.x + DX[e.d], e.y + DY[e.d]), e.it[i], e.d, p - FULL)) { e.it.shift(); ps.shift(); e.fr.shift(); mv.shift(); i--; continue; } p = FULL - 1; }
      mv[i] = p - ps[i]; ps[i] = p; lim = p - GAP;
    }
  }
  stepSplit(e) {
    const q = e.q; for (const a of q) a[1]++; if (!q.length || q[0][1] < 5) return; const [it, , from] = q[0], tries = [];
    if (e.t === T.sort) { if (e.rec < 0 || it === e.rec) tries.push(from); else { const s = e.rr & 1; tries.push((from + (s ? 1 : 3)) & 3, (from + (s ? 3 : 1)) & 3); } } else for (let k = 1; k <= 4; k++) { const d = (e.rr + k) & 3; if (d !== ((from + 2) & 3)) tries.push(d); }
    for (const d of tries) if (this.offer(this.at(e.x + DX[d], e.y + DY[d]), it, d, 0)) { e.rr = e.t === T.sort ? e.rr + 1 & 1 : d; q.shift(); return; }
  }
  stepCross(e) { for (let d = 0; d < 4; d++) { const q = e.q[d]; for (const a of q) a[1]++; if (q.length && q[0][1] >= 5 && this.offer(this.at(e.x + DX[d], e.y + DY[d]), q[0][0], d, 0)) q.shift(); } }

  // ----- máquinas -----
  speed(e) { // avanço por passo: 1000 = velocidade cheia
    const def = B[e.t], s = e.net ? e.net.sat : 0, base = def.opt && !(e.t === T.drill && e.ore === 5) ? Math.max(500, s) : s, l = this.up[e.t === T.drill ? 0 : e.t === T.asm ? 2 : 1]; return Math.floor(base * (100 + 20 * l) / 100);
  }
  eject(e, it) { const [, , x, y] = port(e.t, e.x, e.y, e.d); return this.offer(this.at(x, y), it, e.d, 0); }
  stepMach(e) {
    if (e.t === T.silo) { if (e.n && this.eject(e, e.it)) e.n--; return; } if (e.t === T.gen) return;
    if (e.t === T.drill) { if (e.out && this.eject(e, e.ore - 1)) e.out--; e.on = e.out < 5 ? 1 : 0; if (e.on) { e.pr += e.c * this.speed(e); if (e.pr >= 40000) { e.pr -= 40000; e.out++; this.made[e.ore - 1]++; } } return; }
    if (e.rec < 0) return; const c = R[e.rec]; if (e.out && this.eject(e, c.out)) e.out--;
    if (!e.on) this.start(e, c); if (!e.on) { e.pr = 0; return; }
    e.pr += this.speed(e); if (e.pr >= c.t * 1000) { e.pr -= c.t * 1000; e.out += c.n; this.made[c.out] += c.n; e.on = 0; this.start(e, c); }
  }
  start(e, c) { if (e.out > c.n * 2) return; for (let i = 0; i < c.in.length; i++) if (e.inv[i] < c.in[i][1]) return; for (let i = 0; i < c.in.length; i++) e.inv[i] -= c.in[i][1]; e.on = 1; }

  step() {
    this.tick++; if (this.dirty) this.relink();
    const boost = 100 + 20 * this.up[3];
    for (const n of this.nets) {
      let dem = 0, g = 0; for (const e of n.use) if (e.on) dem += B[e.t].kw; const sun = Math.floor(n.sun * B[T.solar].sun * boost / 100), one = Math.floor(B[T.gen].cap * boost / 100);
      for (const e of n.gen) { e.act = 0; if (e.fu > 0 || e.n > 0) g++; } n.dem = dem; n.sun2 = sun; n.cap = sun + g * one; n.sat = !n.cap ? 0 : dem <= n.cap ? 1000 : Math.floor(n.cap * 1000 / dem);
      const need = Math.min(dem, n.cap) - sun; if (need > 0) { const share = Math.ceil(need / g); for (const e of n.gen) { if (e.fu <= 0 && e.n > 0) { e.n--; e.fu += FUEL; } if (e.fu > 0) { e.fu -= Math.ceil(share * 100 / boost); e.act = share; } } }
    }
    for (const e of this.order) isBelt(e.t) ? this.stepBelt(e) : e.t === T.cross ? this.stepCross(e) : this.stepSplit(e);
    for (const e of this.mach) this.stepMach(e);
    for (let i = 0; i < 3; i++) if (!this.orders[i] && this.ms >= 2 && this.tick >= this.wait[i]) this.newOrder(i);
  }
  newOrder(i) {
    let v = 45; for (let k = 0; k < Math.min(this.ms, 16); k++) v = Math.floor(v * 8 / 5); const can = R.filter(q => this.unlocked(q) && !this.orders.some(o => o && o.item === q.out)), late = can.slice(-7); if (!late.length) return;
    const it = late[this.rand(late.length)].out, p = ITEMS[it].price, n = Math.max(4, Math.min(150, Math.floor(v * (70 + this.rand(80)) / 100 / p))), round = n > 20 ? n - n % 5 : n;
    this.orders[i] = { who: WHO[this.rand(WHO.length)], item: it, n: round, got: 0, pay: Math.max(20, Math.floor(p * round * 14 * (100 + 20 * this.up[4]) / 1000)) }; this.ev.push(["new", i]);
  }

  /** Situação de uma máquina, para a tela: [código, texto]. */
  status(e) {
    const def = B[e.t], s = e.net?.sat ?? 0;
    if (e.t === T.gen) return e.n || e.fu > 0 ? e.net ? ["ok", e.act ? "Gerando" : "Pronto (ninguém está usando)"] : ["warn", "Longe de um poste"] : ["bad", "Sem carvão"]; if (e.t === T.solar) return e.net ? ["ok", "Gerando"] : ["warn", "Longe de um poste"]; if (e.t === T.silo) return e.n >= SILO ? ["warn", "Cheio"] : ["ok", e.n ? "Guardando" : "Vazio"]; if (!def.kw) return ["ok", ""];
    if (e.rec === -1 && !e.auto && e.t !== T.drill) return ["bad", "Escolha uma receita"];
    const slow = def.opt && s < 1000 ? (e.net ? " (energia fraca)" : " (sem energia: metade da velocidade)") : "", oil = e.t === T.drill && e.ore === 5;
    if ((!def.opt || oil) && !s) return ["bad", e.net ? "Rede sem energia" : "Sem energia: precisa de um poste perto"]; if (e.on) return s < 1000 && !def.opt ? ["warn", `Energia fraca (${Math.floor(s / 10)}%)`] : ["ok", "Funcionando" + slow];
    if (e.out > 0) return ["warn", "Saída parada: nada está levando a produção"]; if (e.rec >= 0) { const miss = R[e.rec].in.filter((q, i) => e.inv[i] < q[1]).map(q => ITEMS[q[0]].name.toLowerCase()); if (miss.length) return ["idle", `Esperando ${miss.join(", ")}`]; } return ["idle", "Esperando minério"];
  }
  /** Impressão digital do estado: se a do navegador for diferente da do servidor, ele pede uma cópia nova. */
  hash() {
    let h = this.tick | 0; const m = v => { h = Math.imul(h ^ (v | 0), 16777619); h ^= h >>> 15; }; m(this.money); m(this.nextId); m(this.rng); m(this.ms); m(this.earned); for (const q of this.mp) m(q);
    for (const e of this.ents.values()) { m(e.id * 16 + e.d); if (e.ps) for (let i = 0; i < e.ps.length; i++) m(e.ps[i] * 32 + e.it[i]); else if (e.inv) { m(e.pr); m(e.out); for (const v of e.inv) m(v); } else if (e.t === T.drill) { m(e.pr); m(e.out); } else if (e.t === T.gen) { m(e.fu); m(e.n); } else if (e.q) m(e.t === T.cross ? e.q[0].length + e.q[1].length * 5 + e.q[2].length * 25 + e.q[3].length * 125 : e.q.length); else if (e.n != null) m(e.n); }
    return h >>> 0;
  }
}

/** Confere o formato de um comando vindo da rede. Devolve uma cópia limpa ou null. */
export function clean(c) {
  if (!Array.isArray(c) || c.length > 3001 || !["b", "p", "x", "r", "t", "u", "o"].includes(c[0])) return null; const n = c.slice(1); if (n.some(v => !Number.isInteger(v) || v < -1 || v > 1e9)) return null;
  const ok = (t, x, y, d, rec) => B[t] && x >= 0 && y >= 0 && x < W && y < H && d >= 0 && d < 4 && rec < 64;
  switch (c[0]) {
    case "b": return n.length === 5 && ok(...n) ? [c[0], ...n] : null;
    case "p": if (!n.length || n.length % 5) return null; for (let i = 0; i < n.length; i += 5) if (!ok(...n.slice(i, i + 5))) return null; return [c[0], ...n];
    case "x": return n.length === 4 && n.every(v => v >= 0 && v < W) && n[2] - n[0] < 64 && n[3] - n[1] < 64 ? [c[0], ...n] : null;
    case "r": return n.length === 2 ? [c[0], ...n] : null; default: return n.length === 1 ? [c[0], ...n] : null;
  }
}
