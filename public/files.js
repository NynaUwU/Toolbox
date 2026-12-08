// FileDrop: aba "Arquivos" da janela do chat. Envia arquivos para todos ou para uma pessoa;
// cada arquivo fica 5 min disponível e quem já começou a baixar consegue terminar.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtSize = n => n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`;
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const icon = name => {
  const e = (name.split(".").pop() || "").toLowerCase();
  if (/^(png|jpe?g|gif|webp|bmp|svg|heic)$/.test(e)) return "🖼️";
  if (/^(mp4|mkv|avi|mov|webm)$/.test(e)) return "🎬";
  if (/^(mp3|wav|flac|ogg|m4a|opus)$/.test(e)) return "🎵";
  if (/^(zip|rar|7z|tar|gz)$/.test(e)) return "🗜️";
  if (/^(pdf|docx?|xlsx?|pptx?|txt|odt)$/.test(e)) return "📄";
  if (/^(exe|msi|apk|bat|cmd|ps1)$/.test(e)) return "⚙️";
  return "📦";
};

export function initFiles({ panel, ident, users, nameOf, defaultTo, onCount, onAvailability }) {
  panel.innerHTML = `
    <div class="fd-drop" id="fdDrop">
      <div><b>Arraste arquivos para cá</b>&nbsp;ou&nbsp;<button id="fdPick">Escolher arquivos…</button><input type="file" id="fdInput" multiple hidden></div>
      <div class="field-row"><label for="fdTo">Para:</label><select id="fdTo"></select></div>
    </div>
    <p class="muted fd-help">Cada arquivo fica disponível por <b>5 min</b>. Quem já começou a baixar termina mesmo depois disso (e pode retomar se a conexão cair).</p>
    <div class="sunken-panel fd-list"><table class="interactive"><thead><tr><th>Arquivo</th><th style="width:64px">Tamanho</th><th style="width:88px" class="fd-col-who">De</th><th style="width:46px">Expira</th><th style="width:118px"></th></tr></thead>
      <tbody id="fdBody"></tbody></table></div>`;
  const $ = id => panel.querySelector(`#${id}`);
  let files = [], deadline = {}, uploads = [], upSeq = 0, sig = "", busy = false;

  // ---------- destinatário ----------
  function fillTo() {
    const sel = $("fdTo"), cur = sel.value || defaultTo();
    const opts = [["*", "Todos (Geral)"], ...Object.values(users()).filter(u => u.id !== ident().id && u.online).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map(u => [u.id, `${u.name} (privado)`])];
    if (cur !== "*" && !opts.some(o => o[0] === cur) && users()[cur]) opts.push([cur, `${users()[cur].name} (privado, offline)`]);
    sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
    sel.value = opts.some(o => o[0] === cur) ? cur : "*";
  }

  // ---------- envio ----------
  const api = (url, opts = {}) => fetch(url, { ...opts, headers: { "x-chat-id": ident().id, "x-chat-secret": ident().secret, ...(opts.headers || {}) } })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erro ${r.status}`); return j; });

  function add(list) {
    const to = $("fdTo").value || "*";
    for (const file of list) uploads.push({ key: ++upSeq, file, to, sent: 0, state: "wait" });
    render(); next();
  }
  function next() {
    if (busy) return;
    const u = uploads.find(x => x.state === "wait"); if (!u) return;
    busy = true; u.state = "send";
    const x = new XMLHttpRequest(); u.xhr = x;
    x.open("PUT", `/api/share/upload?name=${encodeURIComponent(u.file.name)}&to=${encodeURIComponent(u.to)}`);
    x.setRequestHeader("x-chat-id", ident().id); x.setRequestHeader("x-chat-secret", ident().secret);
    x.setRequestHeader("Content-Type", "application/octet-stream");
    let lastPaint = 0;
    x.upload.onprogress = e => { u.sent = e.loaded; if (performance.now() - lastPaint > 200) { lastPaint = performance.now(); dyn(); } };
    const done = err => {
      busy = false;
      if (err) { u.state = "err"; u.err = err; } else uploads = uploads.filter(y => y !== u);
      render(); next();
    };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} done(x.status < 300 ? null : j.error || `Erro ${x.status}`); };
    x.onerror = () => done("Conexão perdida durante o envio.");
    x.onabort = () => { busy = false; uploads = uploads.filter(y => y !== u); render(); next(); };
    x.send(u.file);
  }

  $("fdPick").onclick = () => $("fdInput").click();
  $("fdInput").onchange = e => { add([...e.target.files]); e.target.value = ""; };

  // ---------- download ----------
  async function download(id) {
    try {
      const { url } = await api(`/api/share/${id}/ticket`, { method: "POST" });
      const a = document.createElement("a"); a.href = url; a.download = ""; document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { alert(e.message); }
  }

  panel.addEventListener("click", async e => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const { act, id } = b.dataset;
    if (act === "dl") download(id);
    else if (act === "ext") api(`/api/share/${id}/extend`, { method: "POST" }).catch(er => alert(er.message));
    else if (act === "del") { if (confirm("Apagar este arquivo agora? Quem estiver baixando perde o download.")) api(`/api/share/${id}`, { method: "DELETE" }).catch(er => alert(er.message)); }
    else if (act === "cancel") { const u = uploads.find(x => x.key === +id); if (u?.xhr) u.xhr.abort(); else { uploads = uploads.filter(x => x !== u); render(); } }
    else if (act === "ok") { uploads = uploads.filter(x => x.key !== +id); render(); }
  });

  // ---------- lista ----------
  function rowFile(f) {
    const who = f.mine ? "Você" : nameOf(f.from), priv = f.to !== "*" ? `<span class="fd-priv" title="Só vocês dois veem">🔒 ${f.mine ? `para ${esc(nameOf(f.to))}` : "privado"}</span>` : "";
    let btns = "";
    if (f.mine) btns = "";
    else if (f.my?.done) btns = `<button data-act="dl" data-id="${f.id}" title="Baixar outra vez">Baixar de novo</button>`;
    else if (f.my) btns = `<button data-act="dl" data-id="${f.id}" title="Se o download falhou, baixa de novo pelo mesmo link">Retomar</button>`;
    else if (!f.expired) btns = `<button data-act="dl" data-id="${f.id}" class="default">⬇ Baixar</button>`;
    if (f.mine) btns += `${f.expired ? "" : `<button data-act="ext" data-id="${f.id}" title="Mais 5 minutos disponível">+5 min</button>`}<button data-act="del" data-id="${f.id}" title="Apagar agora">✕</button>`;
    return `<tr data-f="${f.id}"><td class="fd-name" title="${esc(f.name)}">${icon(f.name)} ${esc(f.name)} ${priv}<div class="fd-sub" data-dyn="sub"></div></td>
      <td>${fmtSize(f.size)}</td><td class="fd-who fd-col-who">${esc(who)}</td><td data-dyn="left"></td><td class="fd-btns">${btns}</td></tr>`;
  }
  function rowUp(u) {
    const btn = u.state === "err" ? `<button data-act="ok" data-id="${u.key}">OK</button>` : `<button data-act="cancel" data-id="${u.key}">Cancelar</button>`;
    return `<tr data-u="${u.key}"><td class="fd-name">${icon(u.file.name)} ${esc(u.file.name)}<div class="fd-sub" data-dyn="up"></div></td>
      <td>${fmtSize(u.file.size)}</td><td class="fd-who fd-col-who">Você</td><td>—</td><td class="fd-btns">${btn}</td></tr>`;
  }
  const bar = p => `<span class="fd-bar"><i style="width:${p}%"></i></span>`;

  // partes que mudam a cada segundo (sem recriar os botões, para não perder cliques)
  function dyn() {
    const now = Date.now();
    for (const f of files) {
      const tr = panel.querySelector(`tr[data-f="${f.id}"]`); if (!tr) continue;
      const left = deadline[f.id] - now;
      tr.querySelector('[data-dyn="left"]').textContent = f.expired || left <= 0 ? "expirou" : mmss(left);
      let sub = "";
      if (f.my && !f.my.done) sub += `${bar(f.my.pct)} seu download: ${f.my.pct}%${f.my.active ? "" : " (parado — clique em Retomar ou use o Retomar do navegador)"}`;
      else if (f.my?.done) sub += "✓ você baixou";
      if (f.mine && f.downloads?.length) sub += f.downloads.map(d => `<span class="fd-dl">${esc(nameOf(d.user))}: ${d.done ? "✓" : `${d.pct}%${d.active ? "" : " (parado)"}`}</span>`).join(" ");
      else if (!f.mine && f.downloading) sub += ` <span class="muted">· ${f.downloading} baixando</span>`;
      if (f.expired && !f.mine) sub += ` <span class="muted">· expirou: só fica até o seu download terminar</span>`;
      if (f.expired && f.mine) sub += ` <span class="muted">· expirou: fica só até os downloads em andamento terminarem</span>`;
      tr.querySelector('[data-dyn="sub"]').innerHTML = sub;
    }
    for (const u of uploads) {
      const el = panel.querySelector(`tr[data-u="${u.key}"] [data-dyn="up"]`); if (!el) continue;
      const p = u.file.size ? Math.floor((u.sent / u.file.size) * 100) : 100;
      el.innerHTML = u.state === "err" ? `<span class="fd-err">✕ ${esc(u.err)}</span>` : u.state === "wait" ? "na fila…" :
        `${bar(p)} enviando ${p}% para ${u.to === "*" ? "todos" : esc(nameOf(u.to))}`;
    }
  }
  function render() {
    const s = JSON.stringify([files.map(f => [f.id, f.mine, f.expired, Boolean(f.my), f.my?.done, f.to]), uploads.map(u => [u.key, u.state])]);
    if (s !== sig) {
      sig = s;
      $("fdBody").innerHTML = uploads.map(rowUp).join("") + files.map(rowFile).join("") ||
        `<tr><td colspan="5" class="muted" style="padding:10px">Nenhum arquivo compartilhado agora.</td></tr>`;
    }
    dyn();
  }
  setInterval(() => { if (files.length) dyn(); }, 1000);

  return {
    /** Lista nova vinda do servidor (WebSocket do chat). */
    update(list) {
      const now = Date.now();
      files = list; deadline = Object.fromEntries(list.map(f => [f.id, now + f.left]));
      render();
      onCount(list.filter(f => !f.mine && !f.expired && !f.my).length);
      onAvailability();
    },
    available: id => files.some(f => f.id === id && (!f.expired || f.my)),
    download, add, fillTo,
  };
}
