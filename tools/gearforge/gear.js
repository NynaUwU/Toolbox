// GearForge — geometria das engrenagens (sem interface; também roda no Node para testes).
// O perfil é o que uma cremalheira de corte produziria: flanco em evolvente + arredondamento do pé
// (trocoide), inclusive o "afinamento" da base quando há poucos dentes. Medidas em mm, ângulos em rad.

export const RAD = Math.PI / 180;
export const inv = a => Math.tan(a) - a;
/** Ângulo cuja evolvente vale y (Newton). */
export function invInv(y) { let a = Math.cbrt(3 * y); for (let i = 0; i < 30; i++) { const t = Math.tan(a), d = (t - a - y) / (t * t || 1e-9); a -= d; if (Math.abs(d) < 1e-13) break; } return a; }
const lerpTable = (xs, ys, x) => { let l = 0, h = xs.length - 1; if (x <= xs[0]) return ys[0]; if (x >= xs[h]) return ys[h]; while (h - l > 1) { const m = (l + h) >> 1; xs[m] <= x ? l = m : h = m; } return ys[l] + (ys[h] - ys[l]) * (x - xs[l]) / (xs[h] - xs[l]); };
const HA = 1, HC = 0.25; // altura de cabeça e folga no fundo, em módulos

/** Correção mínima para o dente não ser afinado na base. */
export const minShift = (z, alpha) => Math.max(0, HA - z * Math.sin(alpha) ** 2 / 2);

/**
 * Perfil de engrenagem externa. half(R) = meio-ângulo do dente no raio R.
 * thin = quanto o dente fica mais fino (folga); grow = quanto o contorno cresce (compensa o corte a laser).
 */
export function external({ z, m, alpha, x = 0, ha = HA, hc = HC, shorten = 0, thin = 0, grow = 0 }) {
  const r = m * z / 2, rb = r * Math.cos(alpha), ta = Math.tan(alpha), ca = Math.cos(alpha), sa = Math.sin(alpha);
  const s = m * (Math.PI / 2 + 2 * x * ta) - thin + 2 * grow / ca;
  const invHalf = R => s / (2 * r) + inv(alpha) - inv(Math.acos(Math.min(1, rb / R)));
  let ra = r + m * (ha + x - shorten) + grow, pointed = false;
  if (invHalf(ra) * ra < 0.08 * m) { // dente pontudo: abaixa a cabeça até sobrar um topo
    pointed = true; let lo = Math.max(rb, r * 0.9), hi = ra; for (let i = 0; i < 50; i++) { const c = (lo + hi) / 2; invHalf(c) * c < 0.08 * m ? hi = c : lo = c; } ra = lo;
  }
  // ponta da ferramenta: canto arredondado de raio rho, centro a hC da linha de referência
  const w0 = Math.PI * m / 4 + thin / 2 - grow / ca, ht = m * (ha + hc) - grow;
  const rho = Math.max(0.02 * m, Math.min(0.38 * m, (w0 - ht * ta) / (1 / ca - ta)) - grow), hC = ht - rho, yC = Math.max(0, w0 - hC * ta - rho / ca);
  const H = Math.max(0.02 * m, hC - x * m), rf = r - H - rho;
  const undercut = hC + rho * sa - x * m > r * sa * sa + 1e-6 * m;
  const p0 = -yC / r, p1 = (H / ta - yC) / r, tr = [], th = [];
  for (let i = 0, n = 60; i <= n; i++) {
    const p = p0 + (p1 - p0) * (i / n) ** 1.6, cy = r * p + yC, d = Math.hypot(H, cy), kx = r - H - rho * H / d, ky = r * p + rhoY(cy, d);
    const R = Math.hypot(kx, ky), a = Math.PI / z - (Math.atan2(ky, kx) - p);
    if (!tr.length || R > tr[tr.length - 1] + 1e-9) { tr.push(R); th.push(a); }
  }
  function rhoY(cy, d) { return yC + rho * cy / d; }
  const rEnd = tr[tr.length - 1]; let rForm = Math.min(rEnd, ra);
  if (undercut) { // onde a trocoide cruza a evolvente
    let lo = rb, hi = Math.min(rEnd, ra); const f = R => lerpTable(tr, th, R) - invHalf(R);
    if (f(lo) < 0 && f(hi) > 0) { for (let i = 0; i < 60; i++) { const c = (lo + hi) / 2; f(c) < 0 ? lo = c : hi = c; } rForm = hi; } else rForm = f(lo) >= 0 ? rb : hi;
  }
  const half = R => R < rForm ? lerpTable(tr, th, R) : invHalf(R);
  return { kind: "ext", z, m, alpha, x, r, rb, ra, rf, rForm, s, half, undercut, pointed, tip: 2 * ra * invHalf(ra), fillet: tr.filter(R => R < rForm - 1e-6 * m) };
}

/** Perfil de engrenagem interna (coroa). half(R) = meio-ângulo do VÃO no raio R. */
export function internal({ z, m, alpha, x = 0, ha = HA, hc = HC, thin = 0, grow = 0, tipMin = 0 }) {
  const r = m * z / 2, rb = r * Math.cos(alpha), s = m * (Math.PI / 2 + 2 * x * Math.tan(alpha)) + thin - 2 * grow / Math.cos(alpha);
  const half = R => s / (2 * r) + inv(alpha) - inv(Math.acos(Math.min(1, rb / R)));
  const want = r - m * (ha - x) - grow, ra = Math.max(want, tipMin - grow, rb * 1.0005); let rf = r + m * (ha + hc + x) - grow;
  if (half(rf) * rf < 0.05 * m) { let lo = r, hi = rf; for (let i = 0; i < 50; i++) { const c = (lo + hi) / 2; half(c) * c < 0.05 * m ? hi = c : lo = c; } rf = lo; }
  return { kind: "int", z, m, alpha, x, r, rb, ra, rf, half, trimmed: ra > want + 0.02 * m };
}

/** Contorno (anti-horário) dos dentes. */
export function outline(g, q = 1) {
  const pts = [], add = (R, a) => pts.push([R * Math.cos(a), R * Math.sin(a)]), n = Math.max(5, Math.round(11 * q));
  const flank = [];
  if (g.kind === "ext") {
    const f = g.fillet, st = Math.max(1, Math.round(f.length / (9 * q))); for (let i = 0; i < f.length; i += st) flank.push(f[i]);
    const u0 = Math.sqrt(Math.max(0, g.rForm ** 2 - g.rb ** 2)), u1 = Math.sqrt(g.ra ** 2 - g.rb ** 2);
    for (let i = 0; i <= n; i++) flank.push(Math.hypot(g.rb, u0 + (u1 - u0) * i / n));
    const tip = g.half(g.ra), root = Math.PI / g.z - g.half(flank[0]);
    for (let k = 0; k < g.z; k++) {
      const A = 2 * Math.PI * k / g.z;
      if (root * g.rf > 1e-4) { add(flank[0], A - Math.PI / g.z); if (root * g.rf > 0.02 * g.m) add(flank[0], A - Math.PI / g.z + root / 2); }
      for (const R of flank) add(R, A - g.half(R));
      for (let i = 1; i < 4; i++) add(g.ra, A - tip + 2 * tip * i / 4);
      for (let i = flank.length - 1; i >= 0; i--) add(flank[i], A + g.half(flank[i]));
      if (root * g.rf > 0.02 * g.m) add(flank[0], A + Math.PI / g.z - root / 2);
    }
  } else {
    const u0 = Math.sqrt(g.ra ** 2 - g.rb ** 2), u1 = Math.sqrt(g.rf ** 2 - g.rb ** 2);
    for (let i = 0; i <= n; i++) flank.push(Math.hypot(g.rb, u0 + (u1 - u0) * i / n));
    const tip = g.half(g.rf), land = Math.PI / g.z - g.half(g.ra);
    for (let k = 0; k < g.z; k++) {
      const A = 2 * Math.PI * k / g.z;
      for (let i = 0; i < 4; i++) add(g.ra, A - Math.PI / g.z + land * i / 4);
      for (const R of flank) add(R, A - g.half(R));
      for (let i = 1; i < 4; i++) add(g.rf, A - tip + 2 * tip * i / 4);
      for (let i = flank.length - 1; i >= 0; i--) add(flank[i], A + g.half(flank[i]));
      for (let i = 1; i < 4; i++) add(g.ra, A + g.half(g.ra) + land * i / 4);
    }
  }
  return pts;
}

/** Cremalheira: vão centrado em x = 0, linha primitiva em y = 0, dentes para cima. */
export function rack({ n, m, alpha, base, ha = HA, hc = HC, thin = 0, grow = 0 }) {
  const p = Math.PI * m, ta = Math.tan(alpha), w = p / 4 - thin / 2 + grow / Math.cos(alpha), top = ha * m + grow, bot = -(ha + hc) * m + grow, L = n * p, x0 = -Math.floor(n / 2) * p;
  const pts = [[x0 - grow, bot - base - 2 * grow], [x0 + L + grow, bot - base - 2 * grow], [x0 + L + grow, bot]];
  for (let k = n - 1; k >= 0; k--) { const c = x0 + (k + 0.5) * p; pts.push([c + w - bot * ta, bot], [c + w - top * ta, top], [c - w + top * ta, top], [c - w + bot * ta, bot]); }
  pts.push([x0 - grow, bot]);
  // tira pontos repetidos (quando o pé do dente encosta na ponta da barra)
  return { kind: "rack", n, m, alpha, p, top, bot, half: y => w - y * ta, x0, L, height: top - bot + base, pts: pts.filter((q, i) => { const o = pts[(i + 1) % pts.length]; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 1e-6; }) };
}

/** Calcula o conjunto todo a partir das escolhas da tela. */
export function design(o, grow = 0) {
  const b = o.type === "rack" ? 0 : o.teeth === "straight" ? 0 : o.beta * RAD, cb = Math.cos(b), an = o.alpha * RAD;
  const mt = o.m / cb, at = Math.atan(Math.tan(an) / cb), ha = HA * cb, hc = HC * cb, thin = o.backlash / 2 / cb;
  const zv = z => z / cb ** 3, need = z => HA - zv(z) * Math.sin(an) ** 2 / 2;
  let x1 = 0, x2 = 0;
  if (o.shift) {
    x1 = Math.max(0, need(o.z1));
    if (o.type === "ext") { x2 = Math.max(0, need(o.z2)); if (x1 > 0 && need(o.z2) <= -x1) x2 = -x1; else if (x2 > 0 && need(o.z1) <= -x2) x1 = -x2; }
    else if (o.type === "int") x2 = x1;
  }
  x1 = Math.min(0.8, x1); x2 = Math.min(0.8, x2);
  const d = { type: o.type, b, mt, at, x1, x2, ratio: 0, warn: [] }, r1 = mt * o.z1 / 2, xt = q => q * cb;
  if (o.type === "ext") {
    const zs = o.z1 + o.z2, aw = invInv(inv(at) + 2 * (xt(x1) + xt(x2)) * Math.tan(at) / zs), a0 = mt * zs / 2;
    d.aw = aw; d.a = a0 * Math.cos(at) / Math.cos(aw); const short = xt(x1) + xt(x2) - (d.a - a0) / mt;
    d.g1 = external({ z: o.z1, m: mt, alpha: at, x: xt(x1), ha, hc, shorten: short, thin, grow }); d.g2 = external({ z: o.z2, m: mt, alpha: at, x: xt(x2), ha, hc, shorten: short, thin, grow });
    d.ratio = o.z2 / o.z1; const L = g => Math.sqrt(g.ra ** 2 - g.rb ** 2);
    d.contact = (L(d.g1) + L(d.g2) - d.a * Math.sin(aw)) / (Math.PI * mt * Math.cos(at));
  } else if (o.type === "int") {
    d.aw = at; d.a = mt * (o.z2 - o.z1) / 2; d.g1 = external({ z: o.z1, m: mt, alpha: at, x: xt(x1), ha, hc, thin, grow });
    const rb2 = mt * o.z2 / 2 * Math.cos(at), u = d.a * Math.sin(at) + Math.sqrt(Math.max(0, d.g1.rForm ** 2 - d.g1.rb ** 2));
    d.g2 = internal({ z: o.z2, m: mt, alpha: at, x: xt(x2), ha, hc, thin, grow, tipMin: Math.hypot(rb2, u) });
    d.ratio = o.z2 / o.z1; d.contact = (Math.sqrt(d.g1.ra ** 2 - d.g1.rb ** 2) - Math.sqrt(d.g2.ra ** 2 - d.g2.rb ** 2) + d.a * Math.sin(at)) / (Math.PI * mt * Math.cos(at));
  } else {
    d.aw = at; d.g1 = external({ z: o.z1, m: mt, alpha: at, x: x1, thin, grow }); d.g2 = rack({ n: o.zr, m: mt, alpha: at, base: o.rackBase, thin, grow });
    d.a = r1 + x1 * mt; d.contact = (Math.sqrt(d.g1.ra ** 2 - d.g1.rb ** 2) - r1 * Math.sin(at) + (HA - x1) * mt / Math.sin(at)) / (Math.PI * mt * Math.cos(at));
  }
  d.overlap = o.h * Math.sin(b) / (Math.PI * o.m);
  if (!b && o.type) { const k = Math.max(2, Math.round(o.z1 * o.alpha / 180 + 0.5)); const span = (z, x, kk) => o.m * Math.cos(an) * ((kk - 0.5) * Math.PI + z * inv(an)) + 2 * x * o.m * Math.sin(an) - o.backlash / 2 * Math.cos(an); d.span1 = [k, span(o.z1, x1, k)]; if (o.type === "ext") { const k2 = Math.max(2, Math.round(o.z2 * o.alpha / 180 + 0.5)); d.span2 = [k2, span(o.z2, x2, k2)]; } }
  return d;
}

/** Ângulo/posição de cada peça para o pinhão girado de phi (dente do pinhão alinhado com o vão em phi = 0). */
export function place(d, phi) {
  if (d.type === "ext") return { p1: { x: 0, y: 0, a: phi }, p2: { x: d.a, y: 0, a: Math.PI - Math.PI / d.g2.z - phi * d.g1.z / d.g2.z } };
  if (d.type === "int") return { p1: { x: d.a, y: 0, a: phi }, p2: { x: 0, y: 0, a: phi * d.g1.z / d.g2.z } };
  return { p1: { x: 0, y: d.a, a: -Math.PI / 2 + phi }, p2: { x: d.g1.r * phi, y: 0, a: 0 } };
}

/** Quanto (mm) o pinhão invade a outra peça ao longo de um passo. Zero = engrena livre. */
export function clash(d, phases = 24) {
  const pts = outline(d.g1), g2 = d.g2; let worst = 0, gap = Infinity;
  for (let f = 0; f < phases; f++) {
    const { p1, p2 } = place(d, f / phases * 2 * Math.PI / d.g1.z), c = Math.cos(p1.a), s = Math.sin(p1.a), c2 = Math.cos(-p2.a), s2 = Math.sin(-p2.a);
    for (const [px, py] of pts) {
      const X = px * c - py * s + p1.x - p2.x, Y = px * s + py * c + p1.y - p2.y; let depth;
      if (g2.kind === "rack") { if (Y > g2.top) continue; const o = ((X % g2.p) + g2.p) % g2.p - g2.p / 2; depth = Y < g2.bot ? g2.bot - Y : Math.min((g2.half(Y) - Math.abs(o)) * Math.cos(g2.alpha), g2.top - Y); }
      else {
        const x = X * c2 - Y * s2, y = X * s2 + Y * c2, R = Math.hypot(x, y), P = 2 * Math.PI / g2.z; let a = Math.atan2(y, x) % P; if (a > P / 2) a -= P; if (a < -P / 2) a += P;
        if (g2.kind === "ext") { if (R > g2.ra) continue; depth = R < g2.rf ? g2.rf - R : Math.min((g2.half(R) - Math.abs(a)) * R * Math.cos(d.aw), g2.ra - R); }
        else { if (R < g2.ra) continue; depth = R > g2.rf ? R - g2.rf : Math.min((Math.abs(a) - g2.half(R)) * R * Math.cos(d.aw), R - g2.ra); }
      }
      if (depth > worst) worst = depth; if (-depth < gap) gap = -depth;
    }
  }
  return { worst, gap: worst > 0 ? 0 : gap };
}

// ---------- furos e alívios ----------
export const circle = (r, n = 96, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(2 * Math.PI * i / n), cy + r * Math.sin(2 * Math.PI * i / n)]);
/** Furo do eixo: redondo, em D, com rasgo de chaveta ou sextavado. `grow` diminui o furo (laser). */
export function bore(b, grow = 0) {
  const d = b.d + b.fit - 2 * grow; if (!(b.d > 0) || d <= 0.2) return null; const r = d / 2;
  if (b.kind === "round") return { pts: circle(r), circle: { x: 0, y: 0, r }, max: r };
  if (b.kind === "hex") { const R = r / Math.cos(Math.PI / 6); return { pts: Array.from({ length: 6 }, (_, i) => [R * Math.cos(i * Math.PI / 3), R * Math.sin(i * Math.PI / 3)]), max: R }; }
  if (b.kind === "d") { // b.flat = medida do lado chato até o lado oposto
    const f = Math.min(r * 0.98, Math.max(-r * 0.5, b.flat + b.fit / 2 - grow - b.d / 2)), a = Math.acos(f / r), n = 80; return { pts: Array.from({ length: n + 1 }, (_, i) => { const t = a + (2 * Math.PI - 2 * a) * i / n; return [r * Math.cos(t), r * Math.sin(t)]; }), max: r };
  }
  const w = Math.min(r * 0.95, b.keyW / 2 + b.fit / 2 - grow), top = b.d / 2 + b.keyH + b.fit / 2 - grow, a = Math.asin(w / r), n = 80;
  const pts = Array.from({ length: n + 1 }, (_, i) => { const t = Math.PI / 2 + a + (2 * Math.PI - 2 * a) * i / n; return [r * Math.cos(t), r * Math.sin(t)]; });
  if (top > r * Math.cos(a) + 0.01) pts.push([w, top], [-w, top]); return { pts, max: Math.hypot(w, top) };
}
/** Aberturas entre o cubo e a coroa dentada: furos redondos ou janelas (raios). */
export function lighten(kind, n, inner, outer, spoke, grow = 0) {
  if (kind === "none" || outer - inner < 3) return [];
  if (kind === "holes") {
    const c = (inner + outer) / 2, r = Math.min((outer - inner) * 0.44, c * Math.sin(Math.PI / n) - 1.2) - grow; if (r < 1) return [];
    return Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * (i + 0.5) / n, x = c * Math.cos(a), y = c * Math.sin(a); return { pts: circle(r, 72, x, y), circle: { x, y, r } }; });
  }
  const R1 = inner + grow, R2 = outer - grow, w = spoke / 2 + grow, half = Math.PI / n; if (Math.asin(Math.min(1, w / R1)) > half * 0.8) return [];
  return Array.from({ length: n }, (_, i) => {
    const c = 2 * Math.PI * (i + 0.5) / n, a1 = half - Math.asin(w / R1), a2 = half - Math.asin(w / R2), pts = [], k = 20;
    for (let j = 0; j <= k; j++) { const t = c - a2 + 2 * a2 * j / k; pts.push([R2 * Math.cos(t), R2 * Math.sin(t)]); }
    for (let j = 0; j <= k; j++) { const t = c + a1 - 2 * a1 * j / k; pts.push([R1 * Math.cos(t), R1 * Math.sin(t)]); }
    return { pts };
  });
}

/** Peça pronta: contorno de fora, furos, e o que gira na hélice. body = furo, cubo e alívio. */
export function part(d, which, o, grow = 0, q = 1) {
  const g = which === 1 ? d.g1 : d.g2, body = which === 1 ? o.b1 : o.b2, warn = [];
  if (g.kind === "rack") return { g, outer: g.pts, holes: [], teeth: "none", warn, w: g.L, hub: null };
  if (g.kind === "int") {
    const R = g.rf + o.rim + 2 * grow, holes = [{ pts: outline(g, q), teeth: true }];
    if (o.bolts > 0) { const r = o.boltD / 2 - grow, c = (g.rf + R) / 2; if (o.boltD + 2 > o.rim) warn.push("Os furos de fixação não cabem na borda da coroa: aumente a borda ou diminua o furo."); else for (let i = 0; i < o.bolts; i++) { const a = 2 * Math.PI * i / o.bolts, x = c * Math.cos(a), y = c * Math.sin(a); holes.push({ pts: circle(r, 40, x, y), circle: { x, y, r } }); } }
    return { g, outer: circle(R, 240), outerCircle: { x: 0, y: 0, r: R }, holes, teeth: "hole", warn, hub: null };
  }
  let bo = bore(body, grow); const hubR = body.hubD / 2, wall = Math.max(1.2, 0.8 * g.m);
  if (bo && bo.max > g.rf - wall) { warn.push("O furo do eixo é grande demais para esta engrenagem: ele foi retirado. Aumente os dentes ou o módulo."); bo = null; }
  let hub = body.hubH > 0 && hubR > 0 ? { r: hubR, h: body.hubH } : null;
  if (hub && (hubR > g.rf - 0.3 || (bo && hubR < bo.max + 0.8))) { warn.push(hubR > g.rf - 0.3 ? "O cubo é maior que o fundo dos dentes: ele foi retirado." : "O cubo precisa ser maior que o furo do eixo: ele foi retirado."); hub = null; }
  const inner = Math.max(hub ? hub.r + 0.8 : 0, (bo?.max ?? 0) + Math.max(2.5, 1.5 * g.m), 2), cut = lighten(body.cut, body.cutN, inner, g.rf - Math.max(2, 1.8 * g.m), Math.max(3, 1.8 * g.m), grow);
  if (body.cut !== "none" && !cut.length) warn.push("Não há espaço para o alívio de peso nesta engrenagem.");
  return { g, outer: outline(g, q), holes: [...(bo ? [{ ...bo, bore: true }] : []), ...cut], teeth: "outer", warn, hub, w: 2 * g.ra };
}

// ---------- 3D ----------
const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
const ccw = p => area(p) > 0 ? p : [...p].reverse(), cw = p => area(p) < 0 ? p : [...p].reverse();
/** Malha fechada (triângulos soltos, Float32Array xyz). tri(contorno, furos) devolve índices de triângulos. */
export function mesh(p, { h, b = 0, herring = false, hand = 1 }, tri) {
  const out = [], T = (a, b, c) => out.push(...a, ...b, ...c), k = p.teeth === "none" ? 0 : hand * Math.tan(b) / p.g.r;
  const twist = z => k * (herring ? h / 2 - Math.abs(z - h / 2) : z), rot = (pts, a) => { if (!a) return pts; const c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
  const outer = ccw(p.outer), holes = p.holes.map(H => ({ ...H, pts: cw(H.pts) })), H2 = h + (p.hub?.h ?? 0);
  const at = (c, z) => c.teeth ? rot(c.pts, twist(z)) : c.pts, O = { pts: outer, teeth: p.teeth === "outer" };
  const cap = (c, hs, z, up) => { const all = [...c, ...hs.flat()]; for (const [a, b2, d] of tri(c, hs)) { const A = [...all[a], z], B = [...all[b2], z], C = [...all[d], z], pos = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0; pos === up ? T(A, B, C) : T(A, C, B); } };
  const wall = (c, z0, z1, n) => { for (let L = 0; L < n; L++) { const za = z0 + (z1 - z0) * L / n, zb = z0 + (z1 - z0) * (L + 1) / n, P = at(c, za), Q = at(c, zb); for (let i = 0, N = P.length; i < N; i++) { const j = (i + 1) % N, a = [...P[i], za], b2 = [...P[j], za], c2 = [...Q[j], zb], e = [...Q[i], zb]; T(a, b2, c2); T(a, c2, e); } } };
  let layers = k ? Math.min(240, Math.max(2, Math.ceil(Math.abs(k) * h / (3 * RAD)))) : 1; if (herring && layers % 2) layers++;
  const bo = holes.find(x => x.bore), others = holes.filter(x => x !== bo), hub = p.hub && { pts: circle(p.hub.r, 96).reverse() };
  cap(at(O, 0), holes.map(c => at(c, 0)), 0, false);
  cap(at(O, h), [...(hub ? [hub.pts] : bo ? [bo.pts] : []), ...others.map(c => at(c, h))], h, true);
  wall(O, 0, h, O.teeth ? layers : 1); for (const c of others) wall(c, 0, h, c.teeth ? layers : 1);
  if (bo) wall(bo, 0, H2, 1);
  if (hub) { wall({ pts: ccw(hub.pts) }, h, H2, 1); cap(ccw(hub.pts), bo ? [bo.pts] : [], H2, true); }
  return new Float32Array(out);
}
export function stl(v, name = "GearForge") {
  const n = v.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf); for (let i = 0; i < Math.min(79, name.length); i++) dv.setUint8(i, name.charCodeAt(i) & 127); dv.setUint32(80, n, true);
  for (let t = 0, o = 84; t < n; t++, o += 50) {
    const a = v.subarray(t * 9, t * 9 + 9), ux = a[3] - a[0], uy = a[4] - a[1], uz = a[5] - a[2], wx = a[6] - a[0], wy = a[7] - a[1], wz = a[8] - a[2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1;
    [nx / l, ny / l, nz / l, ...a].forEach((x, i) => dv.setFloat32(o + i * 4, x, true));
  }
  return buf;
}

// ---------- 2D (corte) ----------
const f3 = x => (Math.round(x * 1000) / 1000 || 0).toString();
/** parts = [{part, x, y, a}] já posicionados em mm (y para cima). */
export function svg(items, { W, H, extra = "", stroke = 0.1, foot = 0 }) {
  const T = (it, [x, y]) => { const c = Math.cos(it.a || 0), s = Math.sin(it.a || 0); return [it.x + x * c - y * s, H - (it.y + x * s + y * c)]; };
  const path = (it, pts) => `M${pts.map(p => T(it, p).map(f3).join(" ")).join("L")}Z`;
  const shape = (it, c) => { if (!c.circle) return `<path d="${path(it, c.pts)}"/>`; const [x, y] = T(it, [c.circle.x, c.circle.y]); return `<circle cx="${f3(x)}" cy="${f3(y)}" r="${f3(c.circle.r)}"/>`; };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f3(W)}mm" height="${f3(H + foot)}mm" viewBox="0 0 ${f3(W)} ${f3(H + foot)}"><g fill="none" stroke="#000" stroke-width="${stroke}" stroke-linejoin="round">`
    + items.map(it => `<g>${shape(it, { pts: it.part.outer, circle: it.part.outerCircle })}${it.part.holes.map(h => shape(it, h)).join("")}</g>`).join("") + `</g>${extra}</svg>`;
}
/** DXF R12 (o que toda cortadora entende): polilinhas fechadas e círculos, em mm. */
export function dxf(items) {
  const o = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  const T = (it, [x, y]) => { const c = Math.cos(it.a || 0), s = Math.sin(it.a || 0); return [it.x + x * c - y * s, it.y + x * s + y * c]; }, n = v => v.toFixed(4);
  const poly = (it, pts, layer) => { o.push("0", "POLYLINE", "8", layer, "66", "1", "70", "1", "10", "0.0", "20", "0.0", "30", "0.0"); for (const p of pts) { const [x, y] = T(it, p); o.push("0", "VERTEX", "8", layer, "10", n(x), "20", n(y), "30", "0.0"); } o.push("0", "SEQEND", "8", layer); };
  const circ = (it, c, layer) => { const [x, y] = T(it, [c.x, c.y]); o.push("0", "CIRCLE", "8", layer, "10", n(x), "20", n(y), "30", "0.0", "40", n(c.r)); };
  for (const it of items) { it.part.outerCircle ? circ(it, it.part.outerCircle, "CONTORNO") : poly(it, it.part.outer, "CONTORNO"); for (const h of it.part.holes) h.circle ? circ(it, h.circle, "FUROS") : poly(it, h.pts, h.teeth ? "CONTORNO" : "FUROS"); }
  o.push("0", "ENDSEC", "0", "EOF"); return o.join("\r\n") + "\r\n";
}
