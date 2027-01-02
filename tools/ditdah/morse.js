// DitDah — núcleo do código Morse (sem interface; também roda no Node para testes).
// Tempos em segundos. Um ponto = 1,2 / ppm (palavras por minuto, padrão "PARIS").

export const LETTERS = { A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--.." };
export const DIGITS = { 0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----." };
export const PUNCT = { ".": ".-.-.-", ",": "--..--", "?": "..--..", "!": "-.-.--", "/": "-..-.", "-": "-....-", "(": "-.--.", ")": "-.--.-", ":": "---...", ";": "-.-.-.", "'": ".----.", '"': ".-..-.", "@": ".--.-.", "=": "-...-", "+": ".-.-.", "&": ".-...", _: "..--.-", $: "...-..-" };
/** Sinais de operação: letras batidas sem espaço entre elas. */
export const PROSIGNS = { SOS: ["...---...", "Pedido de socorro"], SK: ["...-.-", "Fim da conversa"], BK: ["-...-.-", "Interromper / passar a palavra"], KN: ["-.--.", "Só a estação chamada responde"], HH: ["........", "Errei, vou repetir"] };
/** Letras acentuadas que têm código próprio (só na leitura; para escrever, o costume é tirar o acento). */
export const ACCENTS = { Á: ".--.-", Ç: "-.-..", É: "..-..", Ñ: "--.--", Ó: "---.", Ü: "..--" };
const ENC = { ...LETTERS, ...DIGITS, ...PUNCT }, DEC = new Map();
for (const [k, v] of [...Object.entries(ACCENTS), ...Object.entries(PROSIGNS).map(([k, [v]]) => [`<${k}>`, v]), ...Object.entries(ENC)]) DEC.set(v, k); // em caso de empate vale a pontuação comum
export const codeOf = ch => ENC[ch.toUpperCase()] || (/^<\w+>$/.test(ch) ? PROSIGNS[ch.slice(1, -1).toUpperCase()]?.[0] : undefined);
export const charOf = code => DEC.get(code);

/** Texto → lista de { ch, code, at } (code "/" = espaço entre palavras; at = posição no texto original). */
export function encode(text) {
  const out = [], skip = new Set(), re = /<(\w{2,3})>|\s+|[\s\S]/gu; let m;
  while ((m = re.exec(text))) {
    if (/^\s+$/.test(m[0])) { if (out.length && out[out.length - 1].code !== "/") out.push({ ch: " ", code: "/", at: m.index, n: m[0].length }); continue; }
    if (m[1]) { const c = codeOf(m[0]); if (c) out.push({ ch: m[0].toUpperCase(), code: c, at: m.index, n: m[0].length }); else skip.add(m[0]); continue; }
    const plain = m[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[“”«»]/g, '"').replace(/[‘’`´]/g, "'").replace(/[–—−]/g, "-").replace(/…/g, "...").toUpperCase(); if (!plain) continue; // acento solto
    for (const c of plain) ENC[c] ? out.push({ ch: c, code: ENC[c], at: m.index, n: m[0].length }) : skip.add(m[0]);
  }
  while (out.length && out[out.length - 1].code === "/") out.pop(); return { list: out, skipped: [...skip] };
}
export const toMorse = text => encode(text).list.map(x => x.code).join(" ");

/** Morse escrito → texto. Aceita . · • para ponto, - _ – — para traço, e / | ou 3 espaços entre palavras. */
export function decode(s) {
  const t = s.replace(/[·•∙*]/g, ".").replace(/[–—−‑‒―_]/g, "-").replace(/\r?\n/g, " / ").replace(/\s*[/|]+[\s/|]*/g, " / ").replace(/ {3,}/g, " / ").trim(); let bad = 0;
  const text = t.split(/\s+/).filter(Boolean).map(c => c === "/" ? " " : /^[.-]+$/.test(c) ? charOf(c) ?? (bad++, `[${c}]`) : (bad++, "")).join("").replace(/ +/g, " ").trim(); return { text, bad };
}
/** Parece Morse escrito (e não um texto qualquer)? */
export const looksMorse = s => /[.\-·•–—−‑_]/.test(s) && /^[\s.\-·•∙*–—−‑_/|]+$/.test(s);
export const say = code => [...code].map((c, i) => c === "-" ? "dá" : i === code.length - 1 ? "dit" : "di").join("-");

/** Duração de cada coisa. `eff` < `wpm` = método Farnsworth: letras na velocidade cheia, com mais espaço entre elas. */
export function timing(wpm, eff = wpm) { const u = 1.2 / wpm; if (!(eff < wpm)) return { u, letter: 3 * u, word: 7 * u }; const ta = (60 * wpm - 37.2 * eff) / (eff * wpm); return { u, letter: 3 * ta / 19, word: 7 * ta / 19 }; }
/** Lista → momentos em que o som liga e desliga: { ev: [{a, b, i, k}], total }. */
export function schedule(list, tm) { const ev = []; let t = 0; list.forEach((x, i) => { if (x.code === "/") { t += tm.word - tm.letter; return; } [...x.code].forEach((c, k) => { const d = c === "-" ? 3 * tm.u : tm.u; ev.push({ a: t, b: t + d, i, k }); t += d + tm.u; }); t += tm.letter - tm.u; }); return { ev, total: ev.length ? ev[ev.length - 1].b : 0 }; }

/** Som pronto em amostras, com subida e descida suaves (sem estalo). */
export function synth({ ev, total }, freq, rate = 16000, vol = 0.6) {
  const out = new Float32Array(Math.ceil((total + 0.1) * rate)), w = 2 * Math.PI * freq / rate, r = Math.round(0.005 * rate);
  for (const { a, b } of ev) { const i0 = Math.round(a * rate), n = Math.round((b - a) * rate); for (let i = 0; i < n + r; i++) { const g = i < r ? 0.5 - 0.5 * Math.cos(Math.PI * i / r) : i > n ? 0.5 + 0.5 * Math.cos(Math.PI * (i - n) / r) : 1; if (i0 + i < out.length) out[i0 + i] = vol * g * Math.sin(w * (i0 + i)); } } return out;
}
export function wav(x, rate) { const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); s(0, "RIFF"); v.setUint32(4, 36 + x.length * 2, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, x.length * 2, true); for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true); return b; }

/* ============================== BATENDO NA CHAVE ============================== */
/** Interpreta a chave em tempo real, acompanhando a velocidade de quem bate. */
export class Keyer {
  constructor(wpm = 12, fixed = false) { this.set(wpm, fixed); this.code = ""; this.text = ""; this.up = null; this.down = null; this.spaced = true; }
  set(wpm, fixed) { this.u = 1.2 / wpm; this.fixed = fixed; }
  press(t) { this.poll(t); this.down = t; this.up = null; }
  release(t) { if (this.down == null) return ""; const d = t - this.down; this.down = null; this.up = t; if (d < 0.012) return ""; const dah = d > 2 * this.u, c = dah ? "-" : "."; this.code += c; this.spaced = false; if (!this.fixed) { const q = Math.min(2.2, Math.max(0.45, (dah ? d / 3 : d) / this.u)); this.u = Math.min(0.6, Math.max(0.02, this.u * (1 + (q - 1) * 0.28))); } return c; }
  /** Fecha letras e palavras pelo silêncio. Devolve a letra que acabou de fechar, " " para palavra, ou "". */
  poll(t) { if (this.up == null || this.down != null) return ""; const g = t - this.up; if (this.code && g > 2.3 * this.u) { const c = charOf(this.code) ?? `[${this.code}]`; this.last = this.code; this.code = ""; this.text += c; return c; } if (!this.code && !this.spaced && g > 5.2 * this.u) { this.spaced = true; this.text += " "; return " "; } return ""; }
  get wpm() { return 1.2 / this.u; }
  clear() { this.code = ""; this.text = ""; this.up = null; this.spaced = true; }
}

/* ============================== OUVINDO UM ÁUDIO ============================== */
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
const pct = (a, p) => { const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };
/** Reduz a taxa para perto de 8 kHz (média dos vizinhos). */
export function toLow(x, rate) { const k = Math.max(1, Math.floor(rate / 8000)); if (k === 1) return { x, rate }; const out = new Float32Array(Math.floor(x.length / k)); for (let i = 0; i < out.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; out[i] = s / k; } return { x: out, rate: rate / k }; }
/** Frequência do apito: a faixa que mais liga e desliga (um zumbido constante não engana). */
export function findTone(x, rate, lo = 250, hi = 2500) {
  const N = 512, hop = Math.max(256, Math.floor(x.length / 1500)), a = Math.ceil(lo * N / rate), b = Math.min(N / 2 - 2, Math.floor(hi * N / rate)), rows = []; if (x.length < N) return null; const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)), re = new Float32Array(N), im = new Float32Array(N);
  for (let o = 0; o + N <= x.length; o += hop) { for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; } fft(re, im); rows.push(Float32Array.from({ length: b - a + 1 }, (_, k) => Math.hypot(re[a + k], im[a + k]))); }
  let best = null; const noise = pct(rows.flatMap(r => [...r].filter((_, i) => i % 4 === 0)), 0.5) || 1e-9; for (let k = 1; k < b - a; k++) { const c = rows.map(r => r[k]), top = pct(c, 0.88), low = pct(c, 0.12), q = (top - low) / noise; if (!best || q > best.q) best = { k, q, top, c }; } if (!best || best.q < 3) return null;
  const at = d => { let s = 0; rows.forEach(r => { if (r[best.k] > best.top * 0.6) s += r[best.k + d]; }); return s; }, l = at(-1), m = at(0), r = at(1), off = (l - r) / (2 * (l - 2 * m + r) || 1); return { freq: (a + best.k + Math.max(-0.5, Math.min(0.5, off))) * rate / N, quality: best.q };
}
/** Força do apito ao longo do tempo (1000 pontos por segundo). `ms` = largura do filtro: maior tira mais chiado, mas borra pontos rápidos. */
export function envelope(x, rate, freq, ms = 11) {
  const step = rate / 1000, n = Math.floor(x.length / step), w = -2 * Math.PI * freq / rate, L = Math.round(ms / 1000 * rate), I = new Float32Array(x.length + 1), Q = new Float32Array(x.length + 1); let ci = 1, cq = 0; const wr = Math.cos(w), wi = Math.sin(w); let si = 0, sq = 0;
  const bi = new Float32Array(x.length), bq = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const a = x[i] * ci, b = x[i] * cq; si += a; sq += b; if (i >= L) { si -= I[i - L]; sq -= Q[i - L]; } I[i] = a; Q[i] = b; bi[i] = si / L; bq[i] = sq / L; const t = ci * wr - cq * wi; cq = ci * wi + cq * wr; ci = t; if (!(i & 1023)) { const m = Math.hypot(ci, cq); ci /= m; cq /= m; } }
  const env = new Float32Array(n), M = Math.round(ms * 0.00055 * rate), hop = M > 120 ? 4 : 2; for (let k = 0; k < n; k++) { const e = Math.min(x.length - 1, Math.round(k * step) + ((L + M) >> 1)); let a = 0, b = 0, c = 0; for (let j = Math.max(0, e - M); j <= e; j += hop) { a += bi[j]; b += bq[j]; c++; } env[k] = Math.hypot(a / c, b / c); } return env;
}
/** Força → trechos ligados [[início, fim], …] em ms. O limiar acompanha o volume, que em ondas curtas sobe e desce sem parar. */
export function marks(env) {
  const B = 50, n = Math.ceil(env.length / B), top = new Float32Array(n), lo = new Float32Array(n), wide = new Float32Array(n), loc = new Float32Array(n), all = pct(env.filter((_, i) => i % 7 === 0), 0.97), out = []; if (!n) return out;
  for (let b = 0; b < n; b++) { let m = 0; for (let i = b * B; i < Math.min(env.length, (b + 1) * B); i++) if (env[i] > m) m = env[i]; top[b] = m; }
  for (let b = 0; b < n; b++) { let m = 0; for (let k = Math.max(0, b - 6); k <= Math.min(n - 1, b + 6); k++) if (top[k] > m) m = top[k]; loc[b] = m; if (b % 5 === 0) { const w = env.subarray(Math.max(0, (b - 30) * B), Math.min(env.length, (b + 31) * B)).filter((_, i) => i % 5 === 0), l = pct(w, 0.15), h = pct(w, 0.93); for (let k = b; k < Math.min(n, b + 5); k++) { lo[k] = l; wide[k] = h; } } }
  const thr = new Float32Array(n), gate = new Uint8Array(n); for (let b = 0; b < n; b++) { const l = lo[b], h = wide[b], half = l + (h - l) * 0.5; thr[b] = Math.max(l + (Math.max(Math.min(loc[b], h * 1.15), h * 0.25) - l) * 0.5, Math.min(l * 6.5, half)); gate[b] = h > 2.2 * l && h > all * 0.06 ? 1 : 0; } // 6,5 x o piso = onde o chiado quase nunca chega
  let on = -1; for (let i = 0; i < env.length; i++) { const p = i / B - 0.5, b = Math.max(0, Math.floor(p)), c = Math.min(n - 1, b + 1), f = Math.max(0, Math.min(1, p - b)), t = thr[b] * (1 - f) + thr[c] * f; if (on < 0 && gate[b] && env[i] > t * 1.08) on = i; else if (on >= 0 && (!gate[b] || env[i] < t * 0.88)) { out.push([on, i]); on = -1; } } if (on >= 0) out.push([on, env.length]); return out;
}
/** Separa números em dois grupos (curto/longo), em escala de proporção. */
function split2(a) { if (!a.length) return null; const l = a.map(Math.log); let x = Math.min(...l), y = Math.max(...l); for (let k = 0; k < 25; k++) { let sx = 0, nx = 0, sy = 0, ny = 0; for (const v of l) Math.abs(v - x) <= Math.abs(v - y) ? (sx += v, nx++) : (sy += v, ny++); if (nx) x = sx / nx; if (ny) y = sy / ny; } return { a: Math.exp(x), b: Math.exp(y), cut: Math.exp((x + y) / 2), ratio: Math.exp(y - x) }; }
/** Trechos ligados → letras com o tempo de cada uma. */
export function read(mk) {
  let m = mk; for (let pass = 0; pass < 2; pass++) { // tira estalos e emenda falhas bem mais curtas que um ponto
    if (m.length < 2) break; const d = m.map(([a, b]) => b - a), ref = pct(d, 0.5), g = split2(d.filter(v => v > ref * 0.2)), dit = g.ratio > 1.8 ? g.a : Math.min(ref, pct(m.slice(1).map(([a], i) => a - m[i][1]), 0.3) * 1.3); const j = []; for (const [a, b] of m) { const p = j[j.length - 1]; if (p && a - p[1] < dit * 0.33) p[1] = b; else j.push([a, b]); } m = j.filter(([a, b]) => b - a > dit * 0.35);
  }
  if (!m.length) return { letters: [], text: "", wpm: 0, marks: [], score: 9 };
  const on = m.map(([a, b]) => b - a), gap = m.slice(1).map(([a], i) => a - m[i][1]), g = split2(on), small = gap.length ? pct(gap, 0.25) : on[0]; let cut, u;
  if (g.ratio > 1.8) { cut = g.cut; u = (g.a + g.b / 3) / 2; } else { u = Math.min(small, g.cut); const mean = on.reduce((a, b) => a + b, 0) / on.length; cut = mean > 2 * u ? 0 : Infinity; u = cut ? mean : mean / 3; } // só pontos ou só traços: compara com o silêncio
  const inner = gap.filter(v => v < 2 * u), base = inner.length ? (pct(inner, 0.5) + u) / 2 : u, out = gap.filter(v => v >= 2 * base), s = split2(out), word = s && s.ratio > 1.65 && out.length > 2 ? s.cut : s && out.length > 2 && s.a < 4.6 * base ? Infinity : Math.max(5 * base, 0); // letras bem espaçadas (Farnsworth) não viram palavras
  const letters = []; let code = "", st = m[0][0]; m.forEach(([a, b], i) => { if (!code) st = a; code += b - a > cut ? "-" : "."; const q = i < gap.length ? gap[i] : Infinity; if (q >= 2 * base) { letters.push({ ch: charOf(code) ?? `[${code}]`, code, a: st, b, space: q >= word && i < gap.length }); code = ""; } });
  // nota de regularidade: o quanto pontos, traços e pausas fogem das medidas de um Morse de verdade (0 = perfeito)
  let dev = 0, n = 0; for (const d of on) { dev += Math.min(1, Math.abs(Math.log(d / (d > cut ? 3 * u : u)))); n++; } for (const d of gap) if (d < 2 * base) { dev += Math.min(1, Math.abs(Math.log(d / base))); n++; } const odd = letters.filter(l => l.ch[0] === "[").length / letters.length;
  return { score: dev / n + odd * 0.8 + 0.25 / on.length, letters, text: letters.map(l => l.ch + (l.space ? " " : "")).join("").trim(), wpm: 1200 / u, marks: m };
}
/** Áudio inteiro → texto. Testa filtros de várias larguras e fica com o que dá o Morse mais regular. */
export function listen(x, rate, tone) {
  const q = toLow(x, rate), t = tone ? { freq: tone } : findTone(q.x, q.rate), none = { text: "", letters: [], wpm: 0, freq: t?.freq || 0, marks: [], env: new Float32Array(0), score: 9 }; if (!t) return none;
  const long = q.x.length > q.rate * 150, a = long ? Math.floor(q.x.length / 2 - q.rate * 45) : 0, part = long ? q.x.subarray(a, a + Math.floor(q.rate * 90)) : q.x; let best = null; // áudio comprido: escolhe o filtro num trecho do meio
  for (const ms of [11, 24, 42, 72]) { const env = envelope(part, q.rate, t.freq, ms), r = { ...read(marks(env)), env, ms }; if (!best || r.score < best.score - 0.01) best = r; } if (long) { const env = envelope(q.x, q.rate, t.freq, best.ms); best = { ...read(marks(env)), env, ms: best.ms }; }
  return best.score > 0.5 ? { ...none, env: best.env } : { ...best, freq: t.freq }; // irregular demais: é chiado, não mensagem
}
