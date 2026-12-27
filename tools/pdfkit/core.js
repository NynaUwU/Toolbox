// PDFKit — montagem dos PDFs (sem interface; recebe a biblioteca pdf-lib em `L`, também roda no Node para testes).

/** "1-3, 8, 10-" → [[1,2,3],[8],[10…total]]. Lança erro com a parte que não entendeu. */
export function parseRanges(text, total) {
  const out = [];
  for (const raw of text.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)) {
    const m = /^(\d*)\s*(?:(-|a|até)\s*(\d*))?$/i.exec(raw); if (!m || (!m[1] && !m[3])) throw new Error(`Não entendi “${raw}”. Use números e intervalos, como 1-3, 8.`);
    let a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : total) : a; if (a < 1 || b < 1 || a > total || b > total) throw new Error(`“${raw}” está fora do documento, que tem ${total} página${total === 1 ? "" : "s"}.`);
    const l = []; if (a <= b) for (let i = a; i <= b; i++) l.push(i); else for (let i = a; i >= b; i--) l.push(i); out.push(l);
  }
  if (!out.length) throw new Error("Escreva as páginas, por exemplo 1-3, 8.");
  return out;
}

/** Texto do rótulo de um grupo de páginas: [1,2,3,8] → "1-3_8". */
export function label(nums) { const p = []; for (let i = 0; i < nums.length;) { let j = i; while (nums[j + 1] === nums[j] + 1) j++; p.push(j > i ? `${nums[i]}-${nums[j]}` : `${nums[i]}`); i = j + 1; } return p.join("_").slice(0, 40); }

/** Posição na página como ela aparece (já girada) → posição e ângulo no sistema interno do PDF. */
function toPage(page, x, y) {
  const { x: x0, y: y0, width: W, height: H } = page.getCropBox(), r = ((page.getRotation().angle % 360) + 360) % 360;
  if (r === 90) return { x: x0 + W - y, y: y0 + x, r }; if (r === 180) return { x: x0 + W - x, y: y0 + H - y, r }; if (r === 270) return { x: x0 + y, y: y0 + H - x, r }; return { x: x0 + x, y: y0 + y, r };
}
const seen = page => { const { width: W, height: H } = page.getCropBox(), r = ((page.getRotation().angle % 360) + 360) % 360; return r % 180 ? [H, W] : [W, H]; };
/** Troca o que a fonte padrão do PDF não tem (emoji, por exemplo) por "?". */
const plain = (font, s) => [...s.normalize("NFC")].map(c => { try { font.encodeText(c); return c; } catch { return "?"; } }).join("");

/** Abre um PDF para edição, com os campos de formulário já "impressos" na página para não sumirem ao copiar. */
export async function openPdf(L, bytes) {
  const load = () => L.PDFDocument.load(bytes, { updateMetadata: false }); let doc = await load();
  if (doc.catalog.getAcroForm()) try { const f = doc.getForm(); if (f.getFields().length) f.flatten({ updateFieldAppearances: false }); } catch { doc = await load(); }
  return doc;
}

/**
 * Monta um PDF. pages = [{ doc, i, rot, w, h }] (doc = null: página em branco).
 * opt = { number: {from, pos, total}, mark: "texto", title }
 */
export async function build(L, pages, opt = {}, step = () => {}) {
  const out = await L.PDFDocument.create(), slot = new Array(pages.length);
  // copia tudo de um mesmo arquivo numa vez só (fontes e imagens repetidas entram uma vez); cópias da mesma página vão numa rodada à parte
  let left = pages.map((p, k) => ({ ...p, k })).filter(p => p.doc);
  while (left.length) {
    const doc = left[0].doc, used = new Set(), now = [], rest = []; for (const p of left) p.doc === doc && !used.has(p.i) ? (used.add(p.i), now.push(p)) : rest.push(p);
    const got = await out.copyPages(doc, now.map(p => p.i)); now.forEach((p, j) => { slot[p.k] = got[j]; }); left = rest; step((pages.length - left.length) / pages.length * 0.8); await new Promise(r => setTimeout(r));
  }
  pages.forEach((p, k) => { const q = p.doc ? out.addPage(slot[k]) : out.addPage([p.w, p.h]); if (p.rot) q.setRotation(L.degrees((((q.getRotation().angle + p.rot) % 360) + 360) % 360)); });
  if (opt.number || opt.mark) {
    const font = await out.embedFont(L.StandardFonts.Helvetica), bold = opt.mark && await out.embedFont(L.StandardFonts.HelveticaBold), all = out.getPages();
    all.forEach((q, k) => {
      const [W, H] = seen(q);
      if (opt.mark) {
        const t = plain(bold, opt.mark), diag = Math.atan2(H, W), size = Math.min(120, 0.72 * Math.hypot(W, H) / bold.widthOfTextAtSize(t, 1)), w = bold.widthOfTextAtSize(t, size), h = size * 0.7;
        const a = toPage(q, W / 2 - Math.cos(diag) * w / 2 + Math.sin(diag) * h / 2, H / 2 - Math.sin(diag) * w / 2 - Math.cos(diag) * h / 2);
        q.drawText(t, { x: a.x, y: a.y, size, font: bold, color: L.rgb(0.45, 0.45, 0.45), opacity: 0.22, rotate: L.degrees(a.r + diag * 180 / Math.PI) });
      }
      if (opt.number) {
        const n = opt.number.from + k, t = opt.number.total ? `${n} / ${opt.number.from + all.length - 1}` : String(n), size = Math.max(8, Math.min(14, Math.min(W, H) / 52)), w = font.widthOfTextAtSize(t, size), m = Math.min(W, H) * 0.04;
        const x = opt.number.pos.endsWith("r") ? W - m - w : opt.number.pos.endsWith("l") ? m : (W - w) / 2, y = opt.number.pos.startsWith("t") ? H - m - size * 0.7 : m, a = toPage(q, x, y);
        q.drawText(t, { x: a.x, y: a.y, size, font, color: L.rgb(0, 0, 0), rotate: L.degrees(a.r) });
      }
    });
  }
  if (opt.title) out.setTitle(opt.title);
  out.setProducer("Toolbox PDFKit (pdf-lib)"); const b = await out.save(); step(1); return b;
}

/** Foto → PDF de uma página. fit "a4": centralizada numa A4 com margem; "own": página do tamanho da foto. */
export async function photoPdf(L, bytes, kind, fit) {
  const d = await L.PDFDocument.create(), im = kind === "jpg" ? await d.embedJpg(bytes) : await d.embedPng(bytes);
  if (fit === "own") { const k = Math.min(1, 842 / Math.max(im.width, im.height) * 1.5), q = d.addPage([im.width * k, im.height * k]); q.drawImage(im, { x: 0, y: 0, width: im.width * k, height: im.height * k }); }
  else { const [W, H] = im.width > im.height ? [841.89, 595.28] : [595.28, 841.89], m = 28, k = Math.min((W - 2 * m) / im.width, (H - 2 * m) / im.height), w = im.width * k, h = im.height * k; d.addPage([W, H]).drawImage(im, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h }); }
  return d.save();
}
/** Páginas viradas em imagem (JPEG) → PDF leve. */
export async function imagesPdf(L, list, title) {
  const d = await L.PDFDocument.create(); for (const { jpg, w, h } of list) { const im = await d.embedJpg(jpg); d.addPage([w, h]).drawImage(im, { x: 0, y: 0, width: w, height: h }); }
  if (title) d.setTitle(title); d.setProducer("Toolbox PDFKit (pdf-lib)"); return d.save();
}
/** Orientação EXIF de um JPEG (1 = normal). Fotos de celular costumam vir deitadas. */
export function exifOrientation(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1;
  for (let o = 2; o + 4 < v.byteLength;) {
    const mk = v.getUint16(o), len = v.getUint16(o + 2); if ((mk & 0xff00) !== 0xff00 || mk === 0xffda) break;
    if (mk === 0xffe1 && len > 14 && o + 2 + len <= v.byteLength && v.getUint32(o + 4) === 0x45786966) {
      const t = o + 10, le = v.getUint16(t) === 0x4949, end = o + 2 + len, ifd = t + v.getUint32(t + 4, le); if (ifd + 2 > end) return 1;
      for (let i = 0, n = v.getUint16(ifd, le); i < n; i++) { const e = ifd + 2 + i * 12; if (e + 12 > end) return 1; if (v.getUint16(e, le) === 0x0112) { const x = v.getUint16(e + 8, le); return x >= 1 && x <= 8 ? x : 1; } }
    }
    o += 2 + len;
  }
  return 1;
}

// ---------- ZIP (sem compressão: PDF e JPG já são comprimidos) ----------
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = u8 => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files, when = new Date()) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, date = (when.getFullYear() - 1980) << 9 | (when.getMonth() + 1) << 5 | when.getDate();
  for (const { name, data } of files) {
    const nm = enc.encode(name), crc = crc32(data), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    parts.push(h, nm, data); dir.push(c, nm); off += 30 + nm.length + data.length;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e], { type: "application/zip" });
}
