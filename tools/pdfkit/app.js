// PDFKit — tela: miniaturas, seleção, arrastar e salvar. A montagem dos PDFs fica em core.js.
import * as C from "./core.js";
import * as pdfjs from "/vendor/pdf/pdf.min.mjs";
const L = window.PDFLib, V = "/vendor/pdf/"; pdfjs.GlobalWorkerOptions.workerSrc = `${V}pdf.worker.min.mjs`;
const $ = id => document.getElementById(id), plural = (n, a, b = a + "s") => `${n} ${n === 1 ? a : b}`;
const fmtB = n => n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
const TINT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]; // só separa visualmente um arquivo do outro; o nome aparece junto
const view = bytes => pdfjs.getDocument({ data: bytes.slice(), wasmUrl: `${V}wasm/`, standardFontDataUrl: `${V}standard_fonts/`, verbosity: 0 });

let pages = [], sel = new Set(), anchor = null, undo = [], redo = [], seq = 0, busy = false; // página = { id, src, i, rot, w, h } — nunca é alterada, só trocada
const srcs = []; // { name, doc (pdf-lib), pdf (pdf.js), tint }

/* ---------- abrir ---------- */
const say = (t, bad) => { $("msg").textContent = t; $("msg").className = bad ? "error" : ""; };
async function toPng(blob, jpg) { // passa pela imagem do navegador: aplica a rotação da foto e aceita WEBP/BMP/GIF
  const im = await createImageBitmap(blob, { imageOrientation: "from-image" }), c = document.createElement("canvas"), k = Math.min(1, 6000 / Math.max(im.width, im.height)); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); im.close();
  return new Uint8Array(await (await new Promise(r => c.toBlob(r, jpg ? "image/jpeg" : "image/png", 0.92))).arrayBuffer());
}
async function readFile(f) {
  let bytes = new Uint8Array(await f.arrayBuffer()); const head = String.fromCharCode(...bytes.subarray(0, 1024)), jpg = bytes[0] === 0xff && bytes[1] === 0xd8, png = head.startsWith("\x89PNG");
  if (!head.includes("%PDF-")) {
    if (!jpg && !png && !f.type.startsWith("image/")) throw new Error("não é um PDF nem uma imagem.");
    try { const again = (jpg && C.exifOrientation(bytes) !== 1) || (!jpg && !png); bytes = await C.photoPdf(L, again ? await toPng(f, jpg) : bytes, again ? (jpg ? "jpg" : "png") : jpg ? "jpg" : "png", $("fit").value); }
    catch { throw new Error(/hei[cf]/i.test(f.name + f.type) ? "fotos HEIC do iPhone não abrem neste navegador. Converta para JPG antes." : "não consegui ler esta imagem."); }
  }
  let doc, pdf;
  try { doc = await C.openPdf(L, bytes); }
  catch (e) { if (/encrypt/i.test(e.message)) throw new Error("este PDF é protegido por senha ou contra edição. Se ele é seu, abra no navegador, use Imprimir → Salvar como PDF e traga a cópia."); doc = null; }
  try { pdf = await view(bytes).promise; } catch { throw new Error("o arquivo parece danificado."); }
  if (!doc) { // o editor não entendeu, mas dá para ver: entra como imagem
    const list = []; for (let i = 1; i <= pdf.numPages; i++) list.push(await shot(pdf, i, 200, "image/jpeg", 0.85, true)); bytes = await C.imagesPdf(L, list); await pdf.destroy?.(); doc = await C.openPdf(L, bytes); pdf = await view(bytes).promise; f.asImage = true;
  }
  return { name: f.name, doc, pdf, tint: TINT[srcs.length % TINT.length] };
}
async function addFiles(files, at = pages.length) {
  if (busy || !files.length) return; setBusy(true); const bad = [], add = [], img = [];
  for (const [k, f] of [...files].entries()) {
    say(`Abrindo ${f.name}…`); prog((k + 0.3) / files.length);
    try { const s = await readFile(f); srcs.push(s); if (f.asImage) img.push(f.name); s.doc.getPages().forEach((q, i) => { const { width, height } = q.getCropBox(), r = q.getRotation().angle % 180 !== 0; add.push({ id: ++seq, src: s, i, rot: 0, w: r ? height : width, h: r ? width : height }); }); }
    catch (e) { bad.push(`${f.name}: ${e.message}`); }
  }
  setBusy(false);
  if (add.length) { if (!pages.length && $("name").value === "documento") $("name").value = files[0].name.replace(/\.[^.]+$/, "") + (files.length > 1 ? "_junto" : "_editado"); const n = pages.slice(); n.splice(at, 0, ...add); commit(n); }
  say(bad.length ? `Não entrou → ${bad.join("  •  ")}` : img.length ? `${img.join(", ")}: entrou como imagem, porque o arquivo tem um formato incomum.` : "", bad.length);
}

/* ---------- desenhar páginas ---------- */
async function draw(pdf, n, canvas, width, rot = 0, fitH = 0) { const p = await pdf.getPage(n), r = (p.rotate + rot) % 360, b = p.getViewport({ scale: 1, rotation: r }), k = fitH ? Math.min(width / b.width, fitH / b.height) : width / b.width, vp = p.getViewport({ scale: k, rotation: r }); canvas.width = Math.max(1, Math.round(vp.width)); canvas.height = Math.max(1, Math.round(vp.height)); await p.render({ canvas, viewport: vp }).promise; }
// raw = para voltar a um PDF: folhas maiores que A4 (comuns em digitalizados) ficam com a resolução de uma A4, senão a imagem cresceria
async function shot(pdf, n, dpi, type, q, raw) {
  const p = await pdf.getPage(n), b = p.getViewport({ scale: 1 }), k = Math.min(dpi / 72, (raw ? dpi * 11.7 : 8000) / Math.max(b.width, b.height)), vp = p.getViewport({ scale: k }), c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await p.render({ canvas: c, viewport: vp, intent: "print", background: "#fff" }).promise; const blob = await new Promise(r => c.toBlob(r, type, q)); c.width = c.height = 0; p.cleanup(); const u = new Uint8Array(await blob.arrayBuffer()); return raw ? { jpg: u, w: b.width, h: b.height } : u;
}
const tiles = new Map(), queue = []; let running = 0;
function pump() {
  while (running < 3 && queue.length) {
    const id = queue.shift(), t = tiles.get(id), p = pages.find(x => x.id === id); if (!t || !p || t.done === p.rot + "@" + +$("size").value) continue; running++;
    const c = document.createElement("canvas"), W = +$("size").value * Math.min(2, devicePixelRatio || 1), key = p.rot + "@" + +$("size").value;
    draw(p.src.pdf, p.i + 1, c, W, p.rot, W * 1.3).then(() => { t.done = key; t.th.replaceChildren(c); }, () => { t.th.innerHTML = `<div class="ph">sem prévia</div>`; t.done = key; }).finally(() => { running--; pump(); });
  }
}
const watch = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) queue.push(+e.target.dataset.id); pump(); }, { root: $("work"), rootMargin: "300px" });
const kick = () => { for (const t of tiles.values()) { watch.unobserve(t.el); watch.observe(t.el); } };
function tile(p) {
  let t = tiles.get(p.id); if (t) return t;
  const el = document.createElement("div"); el.className = "pg"; el.dataset.id = p.id; el.tabIndex = 0; el.setAttribute("role", "listitem");
  el.innerHTML = `<span class="chk"></span><button class="see" title="Ver grande">🔍</button><div class="th"><div class="ph">${p.src ? "…" : "em branco"}</div></div><div class="n"></div><div class="src"></div>`;
  t = { el, th: el.querySelector(".th"), n: el.querySelector(".n"), done: null }; const s = el.querySelector(".src"); s.textContent = p.src ? `${p.src.name} · ${p.i + 1}` : "Página em branco"; s.title = s.textContent; el.style.setProperty("--c", p.src?.tint || "#c0c0c0"); tiles.set(p.id, t); if (p.src) watch.observe(el); return t;
}
function render() {
  const ids = new Set(pages.map(p => p.id)); for (const [id, t] of tiles) if (!ids.has(id)) { watch.unobserve(t.el); t.el.remove(); tiles.delete(id); } for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);
  const g = $("grid"); pages.forEach((p, k) => { const t = tile(p); t.n.textContent = k + 1; t.el.classList.toggle("sel", sel.has(p.id)); t.el.setAttribute("aria-label", `Página ${k + 1}${sel.has(p.id) ? ", selecionada" : ""}`); if (g.children[k] !== t.el) g.insertBefore(t.el, g.children[k] || null); if (p.src && t.done && !t.done.startsWith(p.rot + "@")) queue.push(p.id); if (!p.src) { const ph = t.th.firstChild; const wide = p.rot % 180 ? p.h > p.w : p.w > p.h; ph.style.cssText = wide ? "width:92%;height:62%" : ""; } }); pump();
  $("empty").hidden = pages.length > 0; $("undo").disabled = busy || !undo.length; $("redo").disabled = busy || !redo.length; for (const b of document.querySelectorAll("[data-need]")) b.disabled = busy || !sel.size; $("save").disabled = busy || !pages.length;
  $("s1").textContent = pages.length ? `${plural(pages.length, "página")}${sel.size ? ` · ${plural(sel.size, "selecionada")}` : ""}` : "Nenhuma página"; saveLabel();
}
function commit(next) { undo.push(pages); if (undo.length > 100) undo.shift(); redo = []; pages = next; render(); }
function setBusy(b) { busy = b; $("prog").hidden = !b; $("add").disabled = b; prog(0); render(); }
const prog = f => { $("bar2").style.width = `${Math.round(f * 100)}%`; };

/* ---------- ações ---------- */
const chosen = () => pages.filter(p => sel.has(p.id));
const rotate = d => sel.size && commit(pages.map(p => sel.has(p.id) ? { ...p, rot: (p.rot + d + 360) % 360 } : p));
const remove = () => sel.size && commit(pages.filter(p => !sel.has(p.id)));
const step = (a, b) => { if (busy || !a.length) return; b.push(pages); pages = a.pop(); render(); };
$("undo").onclick = () => step(undo, redo); $("redo").onclick = () => step(redo, undo); $("rl").onclick = () => rotate(-90); $("rr").onclick = () => rotate(90); $("del").onclick = remove;
$("dup").onclick = () => { const n = [], s = new Set(); for (const p of pages) { n.push(p); if (sel.has(p.id)) { const c = { ...p, id: ++seq }; n.push(c); s.add(c.id); } } sel = s; commit(n); };
$("first").onclick = () => commit([...chosen(), ...pages.filter(p => !sel.has(p.id))]); $("last").onclick = () => commit([...pages.filter(p => !sel.has(p.id)), ...chosen()]);
$("blank").onclick = () => { let at = pages.length; pages.forEach((p, k) => { if (sel.has(p.id)) at = k + 1; }); const near = pages[Math.max(0, at - 1)], turn = near && near.rot % 180, n = pages.slice(); n.splice(at, 0, { id: ++seq, src: null, i: 0, rot: 0, w: near ? (turn ? near.h : near.w) : 595.28, h: near ? (turn ? near.w : near.h) : 841.89 }); commit(n); };
$("pick").onchange = e => { const v = e.target.value; e.target.value = ""; sel = new Set(pages.filter((p, k) => v === "all" || (v === "odd" && k % 2 === 0) || (v === "even" && k % 2 === 1) || (v === "inv" && !sel.has(p.id))).map(p => p.id)); render(); };
$("range").oninput = e => { const t = e.target.value.trim(); if (!t) { sel.clear(); say(""); return render(); } try { sel = new Set(C.parseRanges(t, pages.length).flat().map(n => pages[n - 1].id)); say(""); } catch (x) { if (/\d$/.test(t)) say(x.message, true); return; } render(); };
$("add").onclick = () => $("file").click(); $("file").onchange = e => { const f = [...e.target.files]; e.target.value = ""; addFiles(f); };
try { $("size").value = localStorage.getItem("pdfkit-size") || 130; } catch {} const sized = () => $("work").style.setProperty("--w", `${$("size").value}px`); sized();
$("size").oninput = sized; $("size").onchange = () => { try { localStorage.setItem("pdfkit-size", $("size").value); } catch {} kick(); };
addEventListener("keydown", e => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "checkbox" && e.target.type !== "radio" || $("dlg").open || busy) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (c && k === "z") { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } else if (c && k === "y") { e.preventDefault(); step(redo, undo); } else if (c && k === "a") { e.preventDefault(); sel = new Set(pages.map(p => p.id)); render(); }
  else if (k === "delete") remove(); else if (k === "r" && !c) rotate(e.shiftKey ? -90 : 90); else if (k === "escape") { sel.clear(); render(); }
  else if ((k === " " || k === "enter") && e.target.classList?.contains("pg")) { e.preventDefault(); toggle(+e.target.dataset.id, e.shiftKey); }
});
function toggle(id, range) { if (range && anchor != null && pages.some(p => p.id === anchor)) { let a = pages.findIndex(p => p.id === anchor), b = pages.findIndex(p => p.id === id); if (a > b) [a, b] = [b, a]; for (let i = a; i <= b; i++) sel.add(pages[i].id); } else { sel.has(id) ? sel.delete(id) : sel.add(id); anchor = id; } $("range").value = ""; render(); }

/* ---------- arrastar para mudar a ordem (mouse e toque) ---------- */
let d = null; const work = $("work");
work.addEventListener("pointerdown", e => { const el = e.target.closest(".pg"); if (!el || e.button || busy || e.target.closest(".see")) return; d = { id: +el.dataset.id, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === "touch", shift: e.shiftKey, pid: e.pointerId }; if (d.touch) d.timer = setTimeout(() => { if (d && !d.on) start(); }, 350); });
function start() { d.on = true; d.ids = sel.has(d.id) ? new Set(sel) : new Set([d.id]); for (const id of d.ids) tiles.get(id).el.classList.add("drag"); d.ghost = document.createElement("div"); d.ghost.id = "ghost"; d.ghost.textContent = plural(d.ids.size, "página"); document.body.append(d.ghost); try { work.setPointerCapture(d.pid); } catch {} move(d.x, d.y); d.tick = setInterval(() => { const r = work.getBoundingClientRect(), v = d.cy < r.top + 40 ? -14 : d.cy > r.bottom - 40 ? 14 : 0; if (v) { work.scrollTop += v; move(d.cx, d.cy); } }, 30); }
function move(x, y) {
  d.cx = x; d.cy = y; d.ghost.style.left = `${x + 12}px`; d.ghost.style.top = `${y + 12}px`; let best = null, bd = Infinity;
  for (const p of pages) { const r = tiles.get(p.id).el.getBoundingClientRect(), dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; for (const side of [0, 1]) { const q = dy * 6 + Math.abs(x - (side ? r.right : r.left)); if (q < bd) { bd = q; best = { id: p.id, side, r }; } } }
  if (!best) return; d.at = pages.findIndex(p => p.id === best.id) + best.side; const w = work.getBoundingClientRect(), m = $("mark"); m.hidden = false; m.style.height = `${best.r.height}px`; m.style.top = `${best.r.top - w.top + work.scrollTop}px`; m.style.left = `${(best.side ? best.r.right + 3 : best.r.left - 7) - w.left}px`;
}
work.addEventListener("pointermove", e => { if (!d || e.pointerId !== d.pid) return; const far = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6; if (d.on) move(e.clientX, e.clientY); else if (far) { if (d.touch) { clearTimeout(d.timer); d = null; } else { start(); move(e.clientX, e.clientY); } } });
work.addEventListener("touchmove", e => { if (d?.on) e.preventDefault(); }, { passive: false }); work.addEventListener("contextmenu", e => { if (d?.touch) e.preventDefault(); });
function finish(e) {
  if (!d || e.pointerId !== d.pid) return; const q = d; d = null; clearTimeout(q.timer); clearInterval(q.tick);
  if (!q.on) { if (e.type === "pointerup") toggle(q.id, q.shift); return; }
  q.ghost.remove(); $("mark").hidden = true; for (const id of q.ids) tiles.get(id)?.el.classList.remove("drag"); if (e.type !== "pointerup" || q.at == null) return;
  const mv = pages.filter(p => q.ids.has(p.id)), n = [...pages.slice(0, q.at).filter(p => !q.ids.has(p.id)), ...mv, ...pages.slice(q.at).filter(p => !q.ids.has(p.id))]; if (n.some((p, i) => p !== pages[i])) commit(n);
}
work.addEventListener("pointerup", finish); work.addEventListener("pointercancel", finish);
for (const t of ["dragover", "drop"]) addEventListener(t, e => e.preventDefault()); addEventListener("dragover", () => work.classList.add("over")); addEventListener("dragleave", e => { if (!e.relatedTarget) work.classList.remove("over"); }); addEventListener("drop", e => { work.classList.remove("over"); addFiles([...e.dataTransfer.files]); });

/* ---------- ver grande ---------- */
let cur = null, turnNo = 0;
async function show(id) { cur = id; const k = pages.findIndex(p => p.id === id), p = pages[k], no = ++turnNo; if (!p) return $("dlg").close(); if (!$("dlg").open) $("dlg").showModal(); $("dT").textContent = `Página ${k + 1} de ${pages.length}`; $("dP").disabled = k === 0; $("dN").disabled = k === pages.length - 1; const c = document.createElement("canvas"), W = Math.min(1600, ($("big").clientWidth - 24) * (devicePixelRatio || 1)); if (p.src) await draw(p.src.pdf, p.i + 1, c, W, p.rot).catch(() => {}); else { c.width = W; c.height = W * p.h / p.w; } if (no === turnNo) $("big").replaceChildren(c); }
work.addEventListener("click", e => { const b = e.target.closest(".see"); if (b) show(+b.closest(".pg").dataset.id); }); const go = s => { const k = pages.findIndex(p => p.id === cur) + s; if (pages[k]) show(pages[k].id); };
$("dP").onclick = () => go(-1); $("dN").onclick = () => go(1); $("dX").onclick = () => $("dlg").close(); $("dR").onclick = () => { commit(pages.map(p => p.id === cur ? { ...p, rot: (p.rot + 90) % 360 } : p)); show(cur); }; $("dlg").onkeydown = e => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); };

/* ---------- salvar ---------- */
const out = () => document.querySelector("[name=out]:checked").value;
function saveLabel() { const o = out(); $("save").textContent = o === "one" ? "Salvar PDF" : o === "sel" ? `Salvar ${sel.size ? plural(sel.size, "página") : "selecionadas"}` : o === "split" ? "Dividir e salvar" : "Salvar imagens"; if (o === "sel" && !sel.size) $("save").disabled = true; else $("save").disabled = busy || !pages.length; }
function boxes() { const o = out(); $("splitBox").hidden = o !== "split"; $("nBox").hidden = $("splitBy").value !== "n"; $("rBox").hidden = $("splitBy").value !== "r"; $("imgBox").hidden = o !== "img"; for (const [c, b] of [["num", "numBox"], ["mk", "mkBox"], ["slim", "slimBox"]]) $(b).hidden = !$(c).checked; $("slim").disabled = o === "img"; saveLabel(); }
$("side").addEventListener("change", boxes);
function give(name, data) { const a = document.createElement("a"), b = data instanceof Blob ? data : new Blob([data], { type: name.endsWith(".pdf") ? "application/pdf" : name.endsWith(".png") ? "image/png" : "image/jpeg" }); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return b.size; }
$("save").onclick = async () => {
  const base = $("name").value.trim().replace(/\.pdf$/i, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") || "documento", o = out(), pad = n => String(n).padStart(String(pages.length).length, "0"); let groups;
  try {
    if (o === "split") { const by = $("splitBy").value, N = Math.max(1, Math.floor(+$("every").value) || 1), all = pages.map((_, i) => i + 1); groups = by === "r" ? C.parseRanges($("parts").value, pages.length) : Array.from({ length: Math.ceil(all.length / (by === "1" ? 1 : N)) }, (_, k) => all.slice(k * (by === "1" ? 1 : N), (k + 1) * (by === "1" ? 1 : N))); }
    else groups = [o === "sel" ? pages.map((p, i) => sel.has(p.id) ? i + 1 : 0).filter(Boolean) : pages.map((_, i) => i + 1)];
  } catch (e) { return say(e.message, true); }
  setBusy(true); say("Montando…"); const t0 = performance.now();
  try {
    const opt = { mark: $("mk").checked && $("mkText").value.trim() }, from = Number.isFinite(parseInt($("from").value)) ? parseInt($("from").value) : 1, files = [], names = new Set();
    for (const [k, g] of groups.entries()) {
      const at = f => prog((k + f) / groups.length), work = g.map(n => pages[n - 1]).map(p => ({ doc: p.src?.doc, i: p.i, rot: p.rot, w: p.w, h: p.h })), heavy = o === "img" || $("slim").checked;
      let nm = `${base}${o === "split" ? `_${g.length === 1 ? pad(g[0]) : C.label(g)}` : ""}`; for (let j = 2, b = nm; names.has(nm); j++) nm = `${b} (${j})`; names.add(nm);
      let bytes = await C.build(L, work, { ...opt, number: $("num").checked && { from, pos: $("pos").value, total: $("tot").checked }, title: nm }, f => at(heavy ? f * 0.2 : f));
      if (heavy) {
        const pdf = await view(bytes).promise, png = o === "img" && $("fmt").value === "png", list = [];
        for (let i = 1; i <= pdf.numPages; i++) { say(`Desenhando a página ${i} de ${pdf.numPages}…`); const r = await shot(pdf, i, +(o === "img" ? $("dpi") : $("slimDpi")).value, png ? "image/png" : "image/jpeg", o === "img" ? 0.9 : 0.72, o !== "img"); at(0.2 + 0.8 * i / pdf.numPages); if (o === "img") files.push({ name: `${base}_${pad(i)}.${png ? "png" : "jpg"}`, data: r }); else list.push(r); }
        await pdf.destroy?.(); if (o === "img") continue; const small = await C.imagesPdf(L, list, nm); if (small.length < bytes.length) bytes = small; else opt.kept = true;
      }
      files.push({ name: `${nm}.pdf`, data: bytes });
    }
    const one = files.length === 1, name = one ? files[0].name : `${base}.zip`, size = give(name, one ? files[0].data : C.zip(files));
    say(`Salvo: ${name} (${one ? "" : `${files.length} arquivos, `}${fmtB(size)}).${opt.kept ? " A redução não compensou (ficaria maior), então o original foi mantido." : ""}`);
  } catch (e) { console.error(e); say(`Não consegui salvar: ${e.message}`, true); }
  setBusy(false);
};
boxes(); render();
