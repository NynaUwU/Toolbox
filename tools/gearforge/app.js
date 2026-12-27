// GearForge — tela: controles, animação 2D/3D, avisos e exportação. A geometria fica em gear.js.
import * as G from "./gear.js";
const $ = id => document.getElementById(id), num = (x, d = 2) => Number.isFinite(x) ? x.toLocaleString("pt-BR", { maximumFractionDigits: d }) : "—";
const C1 = "#9db4d6", C2 = "#e3c08a";

// ---------- valores ----------
const body = (o = {}) => ({ kind: "round", d: 5, fit: 0.2, flat: 4.5, keyW: 2, keyH: 1, hubD: 0, hubH: 0, cut: "none", cutN: 6, ...o });
const DEF = { type: "ext", z1: 16, z2: 40, zr: 16, m: 1.5, h: 8, teeth: "straight", beta: 20, alpha: 20, backlash: 0.15, shift: true, rim: 6, bolts: 6, boltD: 3.2, rackBase: 6, kerf: 0, rpm: 100, tq: 0.4, b1: body({ kind: "d" }), b2: body({ d: 8, hubD: 18, hubH: 5, cut: "holes" }) };
const PRE = {
  "Redução para motor de passo (eixo em D 5 mm)": {},
  "Espinha de peixe para impressora 3D": { z1: 13, z2: 47, m: 1.25, h: 14, teeth: "herring", beta: 30, b1: body({ kind: "d" }), b2: body({ d: 8, cut: "spokes", cutN: 5 }) },
  "Coroa interna (redução compacta)": { type: "int", z1: 14, z2: 56, m: 1.25, h: 8, b1: body({ kind: "d" }) },
  "Cremalheira (giro vira movimento reto)": { type: "rack", z1: 18, zr: 24, m: 2, h: 10, b1: body({ d: 6, hubD: 16, hubH: 6 }) },
  "Portão deslizante: pinhão módulo 4": { type: "rack", z1: 17, zr: 12, m: 4, h: 20, rackBase: 10, backlash: 0.3, b1: body({ kind: "key", d: 20, keyW: 6, keyH: 2.8 }) },
  "Madeira no laser (MDF 6 mm)": { z1: 15, z2: 45, m: 4, h: 6, backlash: 0.1, kerf: 0.2, b1: body({ d: 6, fit: 0 }), b2: body({ d: 6, fit: 0, cut: "spokes", cutN: 6 }) },
};
let S = structuredClone(DEF);
try { const s = JSON.parse(localStorage.getItem("gearforge")); if (s) S = { ...S, ...s, b1: body(s.b1), b2: body(s.b2) }; } catch {}

const BODY = [["kind", "Furo do eixo", `<select><option value="round">Redondo</option><option value="d">Em D (chato)</option><option value="key">Com chaveta</option><option value="hex">Sextavado</option></select>`],
  ["d", "Diâmetro do eixo", 0, 100, 0.1], ["flat", "Medida no chato", 0, 100, 0.1, "d"], ["keyW", "Largura da chaveta", 0, 30, 0.1, "key"], ["keyH", "Rasgo além do eixo", 0, 20, 0.1, "key"], ["fit", "Folga no furo", 0, 2, 0.05],
  ["hubD", "Cubo: diâmetro", 0, 200, 0.5], ["hubH", "Cubo: altura", 0, 100, 0.5], ["cut", "Aliviar peso", `<select><option value="none">Não</option><option value="holes">Furos redondos</option><option value="spokes">Raios</option></select>`], ["cutN", "Quantidade", 3, 24, 1, "cut"]];
for (const el of document.querySelectorAll("[data-body]")) {
  const b = el.dataset.body;
  el.innerHTML = BODY.map(([k, l, a, z, st]) => `<div class="f" data-k="${k}"><label for="${b}_${k}">${l}:</label>${typeof a === "string" ? a.replace("<select", `<select id="${b}_${k}"`) : `<span class="u"><input type="number" id="${b}_${k}" min="${a}" max="${z}" step="${st}">${k === "cutN" ? "" : " mm"}</span>`}</div>`).join("");
}
const TOP = ["type", "z1", "z2", "zr", "m", "h", "teeth", "beta", "alpha", "backlash", "rim", "bolts", "boltD", "rackBase", "kerf", "rpm", "tq"], INT = new Set(["z1", "z2", "zr", "bolts", "cutN"]);
function toForm() {
  for (const k of TOP) $(k).value = S[k]; $("shift").checked = S.shift;
  for (const b of ["b1", "b2"]) for (const [k] of BODY) $(`${b}_${k}`).value = S[b][k];
}
function read(el, old) { // número fora do limite volta para o limite; campo vazio mantém o valor anterior
  if (el.tagName === "SELECT") return el.id === "alpha" ? +el.value : el.value;
  const v = parseFloat(el.value); if (!Number.isFinite(v)) return old; const c = Math.min(+(el.max || Infinity), Math.max(+(el.min || -Infinity), v)); return INT.has(el.id.replace(/^b\d_/, "")) ? Math.round(c) : c;
}
function fromForm() { for (const k of TOP) S[k] = read($(k), S[k]); S.shift = $("shift").checked; for (const b of ["b1", "b2"]) for (const [k] of BODY) S[b][k] = read($(`${b}_${k}`), S[b][k]); }

// ---------- recalcular ----------
let D, P1, P2, path1, path2, ver = 0;
const toPath = p => { const q = new Path2D(), add = c => { c.forEach(([x, y], i) => i ? q.lineTo(x, y) : q.moveTo(x, y)); q.closePath(); }; add(p.outer); p.holes.forEach(h => add(h.pts)); return q; };
const straight = () => S.type === "rack" || S.teeth === "straight";
function update() {
  for (const el of document.querySelectorAll("[data-for]")) el.hidden = !el.dataset.for.split(" ").includes(S.type);
  $("betaRow").hidden = straight(); $("z2l").textContent = S.type === "int" ? "Dentes da coroa:" : "Dentes da maior:";
  for (const b of ["b1", "b2"]) for (const [k, , , , , only] of BODY) { const row = document.querySelector(`[data-body=${b}] [data-k=${k}]`); if (only) row.hidden = only === "cut" ? S[b].cut === "none" : S[b].kind !== only; }
  D = G.design(S); P1 = G.part(D, 1, S, 0, 1.8); P2 = G.part(D, 2, S, 0, 1.8); path1 = toPath(P1); path2 = toPath(P2); ver++;
  results(); try { localStorage.setItem("gearforge", JSON.stringify(S)); } catch {}
}
function results() {
  const g1 = D.g1, g2 = D.g2, rackT = S.type === "rack", r = (l, a, b, t = "") => `<tr${t ? ` title="${t}"` : ""}><td>${l}</td><td>${a}</td><td>${b ?? ""}</td></tr>`, mm = x => `${num(x)} mm`;
  const od2 = S.type === "int" ? 2 * (g2.rf + S.rim) : 2 * g2.ra;
  $("resbox").innerHTML = `<table><thead><tr><th></th><th>Pinhão</th><th>${rackT ? "Cremalheira" : S.type === "int" ? "Coroa" : "Maior"}</th></tr></thead><tbody>`
    + r(rackT ? "<b>Eixo até a linha primitiva</b>" : "<b>Distância entre os eixos</b>", rackT ? "" : mm(D.a), rackT ? `${mm(D.a)}` : "", rackT ? "Do eixo do pinhão até a linha primitiva da cremalheira" : "Faça os furos dos eixos exatamente a esta distância")
    + (rackT ? r("Eixo até as costas da barra", "", mm(D.a - g2.bot + S.rackBase)) + r("Avanço por volta", "", mm(2 * Math.PI * g1.r)) + r("Comprimento da barra", "", mm(g2.L)) : r("Relação", "1", num(D.ratio, 3), "A maior dá uma volta a cada tantas voltas do pinhão"))
    + r("Diâmetro de fora", mm(2 * g1.ra), rackT ? "" : mm(od2)) + r("Diâmetro primitivo", mm(2 * g1.r), rackT ? "" : mm(2 * g2.r), "Onde as duas peças rolam uma sobre a outra")
    + (S.type === "int" ? r("Diâmetro livre por dentro", "", mm(2 * g2.ra)) : "")
    + (D.span1 ? r("Paquímetro sobre os dentes", `${mm(D.span1[1])} em ${D.span1[0]}`, D.span2 ? `${mm(D.span2[1])} em ${D.span2[0]}` : "", "Abrace esta quantidade de dentes com o paquímetro: confere se a peça saiu na medida") : "")
    + r("Dentes em contato", num(D.contact + D.overlap, 2), "", "Média de pares de dentes encostados ao mesmo tempo. Acima de 1,2 gira suave.")
    + "</tbody></table>";
  const k = rackT ? 0 : 1 / D.ratio;
  $("out").innerHTML = rackT ? `→ <b>${num(S.rpm * 2 * Math.PI * g1.r / 1000, 2)} m/min</b> com <b>${num(S.tq / (g1.r / 1000), 0)} N</b>` : `→ <b>${num(S.rpm * k, 1)} rpm</b> com <b>${num(S.tq / k, 2)} N·m</b> (sem atrito), ${S.type === "int" ? "no mesmo sentido" : "no sentido contrário"}`;
  // avisos
  const W = [], c = G.clash(D, 24);
  if (S.type === "int" && S.z2 - S.z1 < 8) W.push(["bad", `A coroa precisa de pelo menos 8 dentes a mais que o pinhão (hoje a diferença é ${S.z2 - S.z1}).`]);
  else if (c.worst > 0.01) W.push(["bad", `<b>Os dentes se encostam onde não deviam</b> (${num(c.worst, 2)} mm). Aumente os dentes do pinhão ou ligue “Reforçar a base”.`]);
  if (D.contact + D.overlap < 1.05) W.push(["bad", "Um dente solta antes do próximo pegar: vai travar ou bater. Aumente o número de dentes."]);
  else if (D.contact + D.overlap < 1.2) W.push(["", "Pouco contato entre os dentes: gira, mas pode trepidar. Mais dentes no pinhão ajudam."]);
  const uc = [g1.undercut && "do pinhão", g2.undercut && "da maior"].filter(Boolean); if (uc.length) W.push(["", `Dente fino na base ${uc.join(" e ")}: engrena, mas quebra mais fácil. ${S.shift ? "Use mais dentes." : "Ligue “Reforçar a base”."}`]);
  if (g1.pointed || g2.pointed) W.push(["", "Os dentes ficariam pontudos: a ponta foi rebaixada."]);
  if (S.m < 1) W.push(["", "Módulo abaixo de 1: difícil para impressora 3D com bico de 0,4 mm."]);
  for (const w of [...P1.warn, ...P2.warn]) W.push(["", w]);
  if (!W.some(w => w[0] === "bad")) W.unshift(["good", `✔ Os dentes engrenam sem se invadir${c.gap < 5 ? ` (menor folga: ${num(c.gap, 2)} mm)` : ""}.`]);
  $("warn").innerHTML = W.map(([t, x]) => `<li class="${t}">${x}</li>`).join("");
  for (const id of ["svg", "dxf", "print", "kerf"]) $(id).disabled = !straight();
  const hub = (P1.hub || P2.hub) && straight(); $("msg").textContent = !straight() ? "Corte 2D só serve para dentes retos." : hub ? "No corte 2D o cubo (ressalto) não aparece: ele só existe no STL." : "";
  $("stl2").textContent = `STL da ${rackT ? "cremalheira" : S.type === "int" ? "coroa" : "maior"}`;
}

// ---------- 2D ----------
const c2 = $("c2"), g = c2.getContext("2d"); let view = null, phi = 0, playing = !matchMedia("(prefers-reduced-motion: reduce)").matches, mode = "2d", last = performance.now();
function bounds() {
  if (S.type === "ext") return [-D.g1.ra, -Math.max(D.g1.ra, D.g2.ra), D.a + D.g2.ra, Math.max(D.g1.ra, D.g2.ra)];
  if (S.type === "int") { const R = D.g2.rf + S.rim; return [-R, -R, R, R]; }
  const L = Math.max(D.g2.L * 0.78, D.g1.ra); return [-L, D.g2.bot - S.rackBase, L, D.a + D.g1.ra];
}
function fit(close = false) {
  const W = c2.clientWidth || 600, H = c2.clientHeight || 400; let [a, b, c, d] = bounds();
  if (close) { const x = S.type === "ext" ? D.g1.r : S.type === "int" ? D.g2.r : 0, w = 4.2 * D.mt; [a, b, c, d] = [x - w, -w, x + w, w]; }
  const k = Math.min(W / (c - a), H / (d - b)) * 0.92; view = { k, x: W / 2 - (a + c) / 2 * k, y: H / 2 + (b + d) / 2 * k };
}
function rackPhase(p) { // a cremalheira tem fim: o pinhão vai e volta
  if (S.type !== "rack") return p; const m = Math.max(0.1, D.g2.L * 0.27 / D.g1.r); return m * (2 / Math.PI) * Math.asin(Math.sin(p / m));
}
function draw2() {
  const dpr = devicePixelRatio || 1, W = c2.clientWidth, H = c2.clientHeight; if (!W) return;
  if (c2.width !== Math.round(W * dpr) || c2.height !== Math.round(H * dpr)) { c2.width = Math.round(W * dpr); c2.height = Math.round(H * dpr); if (!view?.user) fit(); }
  if (!view) fit();
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  const f = rackPhase(phi), { p1, p2 } = G.place(D, f), px = 1 / view.k;
  const world = () => g.setTransform(dpr * view.k, 0, 0, -dpr * view.k, dpr * view.x, dpr * view.y);
  const piece = (path, p, col, dark) => { world(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = col; g.fill(path, "evenodd"); g.lineWidth = 1.2 * px; g.strokeStyle = dark; g.stroke(path); };
  piece(path2, p2, C2, "#6b4a14"); piece(path1, p1, C1, "#1f3a66"); world();
  g.lineWidth = px; g.strokeStyle = "#0008"; g.setLineDash([3 * px, 3 * px]); for (const [P, p] of [[P1, p1], [P2, p2]]) if (P.hub) { g.beginPath(); g.arc(p.x, p.y, P.hub.r, 0, 7); g.stroke(); } g.setLineDash([]); // cubo (ressalto)
  if ($("guides").checked) {
    g.lineWidth = px; g.setLineDash([6 * px, 4 * px]); g.strokeStyle = "#7a7a7a"; const ring = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };
    // círculos de rolamento (com correção de perfil, um pouco maiores que os primitivos)
    const rw1 = D.g1.rb / Math.cos(D.aw); ring(p1.x, p1.y, rw1); if (D.g2.kind === "rack") { const y = D.a - rw1; g.beginPath(); g.moveTo(p2.x + D.g2.x0, y); g.lineTo(p2.x + D.g2.x0 + D.g2.L, y); g.stroke(); } else ring(p2.x, p2.y, D.g2.rb / Math.cos(D.aw));
    g.setLineDash([]);
    // linha de ação e pontos de contato (o flanco que empurra)
    const g1 = D.g1, turn = S.type === "rack" ? -Math.PI / 2 : 0, L = q => Math.sqrt(Math.max(0, q.ra ** 2 - q.rb ** 2)), as = D.a * Math.sin(D.aw);
    const u1 = L(g1), u0 = Math.max(0, S.type === "ext" ? as - L(D.g2) : S.type === "int" ? L(D.g2) - as : g1.r * Math.sin(D.at) - (D.g2.top - (D.a - g1.r)) / Math.sin(D.at));
    const Q = u => { const x = g1.rb * Math.cos(D.aw) + u * Math.sin(D.aw), y = -g1.rb * Math.sin(D.aw) + u * Math.cos(D.aw), c = Math.cos(turn), s = Math.sin(turn); return [p1.x + x * c - y * s, p1.y + x * s + y * c]; };
    g.strokeStyle = "#c00000"; g.lineWidth = 1.6 * px; g.beginPath(); g.moveTo(...Q(u0)); g.lineTo(...Q(u1)); g.stroke();
    const half0 = g1.s / (2 * g1.r) + G.inv(D.at), pb = 2 * Math.PI * g1.rb / g1.z; let u = (g1.rb * (f + half0 + D.aw)) % pb; if (u < 0) u += pb;
    g.fillStyle = "#c00000"; for (u += Math.ceil((u0 - u) / pb) * pb; u <= u1; u += pb) { g.beginPath(); g.arc(...Q(u), 4 * px, 0, 7); g.fill(); }
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); // régua
  const nice = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => v * view.k > 50) || 500, w = nice * view.k; g.strokeStyle = "#000"; g.lineWidth = 1; g.beginPath(); g.moveTo(12.5, H - 18); g.lineTo(12.5, H - 11.5); g.lineTo(12.5 + w, H - 11.5); g.lineTo(12.5 + w, H - 18); g.stroke(); g.fillStyle = "#000"; g.font = "11px Arial, sans-serif"; g.fillText(`${num(nice)} mm`, 16, H - 17);
}
function pointer(el, move, zoom) {
  const P = new Map(); let pinch = 0;
  el.addEventListener("pointerdown", e => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]); if (P.size === 2) { const [a, b] = [...P.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  el.addEventListener("pointermove", e => { const p = P.get(e.pointerId); if (!p) return; const dx = e.offsetX - p[0], dy = e.offsetY - p[1]; P.set(e.pointerId, [e.offsetX, e.offsetY]); if (P.size === 1) move(dx, dy); else { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(d / (pinch || d), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; } });
  for (const t of ["pointerup", "pointercancel"]) el.addEventListener(t, e => P.delete(e.pointerId));
  el.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0014), e.offsetX, e.offsetY); }, { passive: false });
}
pointer(c2, (dx, dy) => { view.x += dx; view.y += dy; view.user = true; }, (k, x, y) => { k = Math.min(400, Math.max(0.2, view.k * k)) / view.k; view.x = x - (x - view.x) * k; view.y = y - (y - view.y) * k; view.k *= k; view.user = true; });

// ---------- 3D ----------
let T3 = null, r3 = null; const orb = { az: -0.5, pol: 0.75, d: 1 };
const tri = T => { const V = p => p.map(q => new T.Vector2(q[0], q[1])); return (c, hs) => T.ShapeUtils.triangulateShape(V(c), hs.map(V)); };
const solid = (w, q = 1) => G.mesh(G.part(D, w, S, 0, q), { h: S.h, b: D.b, herring: S.teeth === "herring", hand: w === 1 || S.type === "int" ? 1 : -1 }, tri(T3));
async function load3() { T3 ||= await import("/vendor/three.module.min.js"); return T3; }
async function init3() {
  const T = await load3(); if (r3) return;
  const R = new T.WebGLRenderer({ canvas: $("c3"), antialias: true }); R.setPixelRatio(Math.min(2, devicePixelRatio || 1)); const sc = new T.Scene(); sc.background = new T.Color("#e9edf2");
  sc.add(new T.HemisphereLight(0xffffff, 0x8a8f9a, 1.6)); const l = new T.DirectionalLight(0xffffff, 2.4); l.position.set(-1, 1.6, 2.4); sc.add(l); const l2 = new T.DirectionalLight(0xffffff, 0.7); l2.position.set(2, -1, 0.5); sc.add(l2);
  const mk = c => { const m = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.15 })); sc.add(m); return m; };
  r3 = { R, sc, cam: new T.PerspectiveCamera(32, 1, 0.1, 5000), m1: mk(C1), m2: mk(C2), ver: -1 };
}
function draw3() {
  if (!r3) return; const { R, cam, m1, m2 } = r3, W = $("c3").clientWidth, H = $("c3").clientHeight; if (!W) return;
  if (r3.W !== W || r3.H !== H) { R.setSize(W, H, false); r3.W = W; r3.H = H; cam.aspect = W / H; cam.updateProjectionMatrix(); }
  if (r3.ver !== ver) { r3.ver = ver; for (const [m, w] of [[m1, 1], [m2, 2]]) { m.geometry.dispose(); const b = new T3.BufferGeometry(); b.setAttribute("position", new T3.BufferAttribute(solid(w), 3)); b.computeVertexNormals(); m.geometry = b; } }
  const { p1, p2 } = G.place(D, rackPhase(phi)); for (const [m, p] of [[m1, p1], [m2, p2]]) { m.position.set(p.x, p.y, 0); m.rotation.z = p.a; }
  const [a, b, c, d] = bounds(), cx = (a + c) / 2, cy = (b + d) / 2, dist = Math.max((d - b), (c - a) / cam.aspect) * 1.95 * orb.d + S.h;
  cam.position.set(cx + dist * Math.sin(orb.pol) * Math.sin(orb.az), cy - dist * Math.sin(orb.pol) * Math.cos(orb.az), S.h / 2 + dist * Math.cos(orb.pol)); cam.up.set(0, 0, 1); cam.lookAt(cx, cy, S.h / 2); cam.near = dist / 100; cam.far = dist * 10; cam.updateProjectionMatrix(); R.render(r3.sc, cam);
}
pointer($("c3"), (dx, dy) => { orb.az -= dx * 0.008; orb.pol = Math.min(3.1, Math.max(0.04, orb.pol - dy * 0.008)); }, k => { orb.d = Math.min(5, Math.max(0.12, orb.d / k)); });
async function setMode(m) {
  mode = m; for (const b of document.querySelectorAll("[data-v]")) { b.classList.toggle("on", b.dataset.v === m); b.setAttribute("aria-pressed", b.dataset.v === m); }
  $("c2").hidden = m !== "2d"; $("c3").hidden = m !== "3d"; $("msg3d").hidden = true; $("guides").disabled = $("zoomT").disabled = m === "3d";
  if (m === "3d") try { await init3(); } catch (e) { $("msg3d").hidden = false; $("msg3d").textContent = `Este navegador não conseguiu abrir o 3D (${e.message}). O 2D e a exportação funcionam normalmente.`; }
}

// ---------- exportar ----------
const base = () => `gearforge_m${String(S.m).replace(".", "-")}_z${S.z1}${S.type === "rack" ? "_cremalheira" : `-${S.z2}`}`;
function save(name, data, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); $("msg").textContent = `Baixado: ${name}`; }
for (const w of [1, 2]) $(`stl${w}`).onclick = async () => { try { await load3(); save(`${base()}_${w === 1 ? "pinhao" : S.type === "rack" ? "cremalheira" : S.type === "int" ? "coroa" : "maior"}.stl`, G.stl(solid(w, 1.8)), "model/stl"); } catch (e) { $("msg").textContent = `Não consegui gerar o STL: ${e.message}`; } };
/** Peças lado a lado, com a largura do corte compensada. */
function sheet() {
  const k = S.kerf / 2, d = k ? G.design(S, k) : D, a = G.part(d, 1, S, k, 2), b = G.part(d, 2, S, k, 2), M = 5, R1 = a.g.ra;
  if (S.type === "rack") { const H = 2 * R1 + b.g.height + 4 * k + 3 * M, W = Math.max(b.g.L + 2 * k, 2 * R1) + 2 * M; return { W, H, items: [{ part: b, x: M + k - b.g.x0, y: M - b.g.bot + S.rackBase + 2 * k }, { part: a, x: M + R1, y: H - M - R1 }] }; }
  const R2 = S.type === "int" ? b.outerCircle.r : b.g.ra, H = 2 * Math.max(R1, R2) + 2 * M; return { W: 2 * (R1 + R2) + 3 * M, H, items: [{ part: a, x: M + R1, y: H / 2 }, { part: b, x: 2 * M + 2 * R1 + R2, y: H / 2 }] };
}
$("svg").onclick = () => { const s = sheet(); save(`${base()}.svg`, G.svg(s.items, s), "image/svg+xml"); };
$("dxf").onclick = () => save(`${base()}.dxf`, G.dxf(sheet().items), "image/vnd.dxf");
$("print").onclick = () => {
  const s = sheet(), land = s.W > s.H, [pw, ph] = land ? [297, 210] : [210, 297], big = s.W > pw - 20 || s.H + 14 > ph - 20, cross = s.items.filter(i => i.part.g.kind === "ext").map(i => `<path d="M${i.x - 3} ${s.H - i.y}h6M${i.x} ${s.H - i.y - 3}v6" stroke="#000" stroke-width=".1"/>`).join("");
  const ruler = `<g stroke="#000" stroke-width=".2" fill="none"><path d="M5 ${s.H + 8}v-3h50v3"/></g><text x="5" y="${s.H + 12}" font-size="3.2" font-family="Arial">Confira com a régua: esta linha deve medir 50 mm. Se não medir, imprima em “Tamanho real / 100%”.</text>`;
  const f = document.createElement("iframe"); f.style.cssText = "position:fixed;width:0;height:0;border:0"; document.body.append(f);
  f.contentDocument.write(`<!doctype html><title>${base()}</title><style>@page{size:A4 ${land ? "landscape" : "portrait"};margin:10mm}body{margin:0}</style>${G.svg(s.items, { W: Math.max(s.W, 150), H: s.H, stroke: 0.2, extra: cross + ruler, foot: 14 })}`); f.contentDocument.close();
  $("msg").textContent = big ? "Atenção: as peças não cabem numa folha A4. Escolha um papel maior na janela de impressão." : "Na janela de impressão, escolha Escala 100% (Tamanho real).";
  f.contentWindow.onafterprint = () => f.remove(); setTimeout(() => f.contentWindow.print(), 100);
};

// ---------- eventos ----------
$("preset").innerHTML = `<option value="">(escolha um exemplo)</option>` + Object.keys(PRE).map(k => `<option>${k}</option>`).join("");
$("preset").onchange = e => { const p = PRE[e.target.value]; if (!p) return; S = { ...structuredClone(DEF), ...structuredClone(p) }; toForm(); update(); fit(); e.target.value = ""; };
$("side").addEventListener("input", e => { if (e.target.id === "preset") return; const t = S.type; fromForm(); if (S.type !== t && S.type === "int" && S.z2 < S.z1 + 12) { S.z2 = S.z1 * 3; $("z2").value = S.z2; } update(); if (!view?.user || t !== S.type) fit(); });
$("side").addEventListener("change", e => { if (e.target.type === "number") toForm(); });
for (const id of ["rpm", "tq", "kerf"]) $(id).oninput = () => { fromForm(); results(); };
$("play").onclick = () => { playing = !playing; $("play").textContent = playing ? "Pausar" : "Girar"; }; $("play").textContent = playing ? "Pausar" : "Girar";
$("fit").onclick = () => { fit(); orb.d = 1; }; $("zoomT").onclick = () => { fit(true); view.user = true; };
for (const b of document.querySelectorAll("[data-v]")) b.onclick = () => setMode(b.dataset.v);
$("speed").value = 4; $("guides").checked = true;
const STD = [0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 5, 6, 8, 10]; let qm = 1;
function quiz() {
  const z = +$("qz").value, d = +$("qd").value; if (!(z >= 5 && d > 0)) { $("qout").textContent = "Preencha os dois campos."; $("quse").disabled = true; return; } $("quse").disabled = false;
  const raw = d / (z + 2), near = STD.reduce((a, b) => Math.abs(b - raw) < Math.abs(a - raw) ? b : a), off = Math.abs(near - raw) / raw; qm = off < 0.03 ? near : +raw.toFixed(3);
  $("qout").innerHTML = `Conta: ${num(d)} ÷ (${z} + 2) = <b>${num(raw, 3)}</b><br>` + (off < 0.03 ? `Módulo provável: <b class="big">${num(near)}</b>${off > 0.012 ? " (a medida não bate exatamente: meça de novo ou a peça tem perfil corrigido)" : ""}` : `Não é um módulo comum. Pode ser peça em polegadas (DP ${num(25.4 / raw, 1)}), helicoidal ou com perfil corrigido.`);
}
$("qz").oninput = $("qd").oninput = quiz; $("btnMeasure").onclick = () => { quiz(); $("dlg").showModal(); }; $("dClose").onclick = () => $("dlg").close();
$("quse").onclick = () => { S.z1 = +$("qz").value; S.m = qm; S.teeth = "straight"; toForm(); update(); fit(); $("dlg").close(); };
new ResizeObserver(() => { if (view && !view.user) view = null; }).observe($("stage"));
function frame(t) { const dt = Math.min(0.1, (t - last) / 1000); last = t; if (playing) phi += dt * +$("speed").value * 2 * Math.PI / 60; mode === "2d" ? draw2() : draw3(); requestAnimationFrame(frame); }
toForm(); update(); setMode("2d"); requestAnimationFrame(frame);
