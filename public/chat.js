// Chat entre os aparelhos conectados (painel da página principal) + aba de arquivos (FileDrop).
import { initFiles, fmtSize } from "./files.js";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const hm = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

document.body.insertAdjacentHTML("beforeend", `
<div class="window" id="chatWin" hidden role="dialog" aria-label="Chat">
  <div class="title-bar"><div class="title-bar-text">💬 Chat — <span id="chatWith">Geral</span></div>
    <div class="title-bar-controls"><button aria-label="Minimize" id="chatMin" title="Minimizar"></button></div></div>
  <div class="window-body">
    <div class="chat-me"><label for="chatName">Seu nome:</label><input id="chatName" maxlength="24" placeholder="como os outros te veem"><span class="muted" id="chatState">conectando…</span></div>
    <menu role="tablist" class="chat-tabs">
      <li role="tab" aria-selected="true" data-tab="conv"><a tabindex="0">💬 Conversas</a></li>
      <li role="tab" data-tab="files"><a tabindex="0">📁 Arquivos <b class="badge" id="filesBadge" hidden></b></a></li>
    </menu>
    <div class="window chat-panel" role="tabpanel" id="tabConv"><div class="window-body">
      <div class="chat-main">
        <ul class="chat-users sunken-panel" id="chatUsers"></ul>
        <div class="chat-conv">
          <div class="chat-msgs sunken-panel" id="chatMsgs"></div>
          <form class="chat-form" id="chatForm"><button type="button" id="chatAttach" title="Compartilhar arquivo nesta conversa (fica 5 min disponível)">📎</button><input id="chatText" maxlength="2000" autocomplete="off" placeholder="Mensagem para todos…"><button class="default">Enviar</button></form>
        </div>
      </div>
    </div></div>
    <div class="window chat-panel" role="tabpanel" id="tabFiles" hidden><div class="window-body" id="filesPanel"></div></div>
  </div>
  <div class="chat-dropzone" id="chatDrop">📁 Solte para compartilhar</div>
</div>`);

let ws = null, me = null, users = {}, current = "*", retry = 1000, tab = "conv";
const convs = { "*": [] }, unread = {};
let newFiles = 0, availSig = "";

const files = initFiles({
  panel: $("#filesPanel"),
  ident: () => ({ id: me, secret: store.get("chat-secret") }),
  users: () => users, nameOf: id => nameOf(id), defaultTo: () => current,
  onCount: n => { newFiles = n; const b = $("#filesBadge"); b.hidden = !n || tab === "files"; b.textContent = n; },
  onAvailability: () => {
    const sig = (convs[current] || []).filter(m => m.file).map(m => files.available(m.file.id) ? 1 : 0).join("");
    if (sig !== availSig) { availSig = sig; renderMsgs(); }
  },
});

function connect() {
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/chat`);
  ws.onopen = () => { retry = 1000; ws.send(JSON.stringify({ type: "hello", id: store.get("chat-id"), secret: store.get("chat-secret"), name: store.get("chat-name") })); };
  ws.onclose = () => { $("#chatState").textContent = "● desconectado — tentando de novo…"; setTimeout(connect, retry); retry = Math.min(15000, retry * 2); };
  ws.onmessage = e => onMsg(JSON.parse(e.data));
}

function onMsg(m) {
  if (m.type === "welcome") {
    me = m.id; if (m.secret) { store.set("chat-id", m.id); store.set("chat-secret", m.secret); }
    $("#chatName").value = m.name; store.set("chat-name", m.name);
    convs["*"] = m.general;
    for (const [other, list] of Object.entries(m.dms)) convs[other] = list;
    setUsers(m.users); files.update(m.files || []); renderMsgs(true); $("#chatState").textContent = "";
  } else if (m.type === "users") setUsers(m.users);
  else if (m.type === "files") files.update(m.files);
  else if (m.type === "msg") {
    const k = m.msg.to === "*" ? "*" : m.msg.from === me ? m.msg.to : m.msg.from;
    (convs[k] ||= []).push(m.msg);
    const visible = !$("#chatWin").hidden && current === k;
    if (m.msg.from !== me && !visible) { unread[k] = (unread[k] || 0) + 1; beep(); notify(m.msg); }
    if (visible) renderMsgs();
    renderUsers(); badge();
  } else if (m.type === "error") { $("#chatState").textContent = m.text; setTimeout(() => ($("#chatState").textContent = ""), 4000); }
}

function setUsers(list) { users = Object.fromEntries(list.map(u => [u.id, u])); renderUsers(); renderMsgs(); files.fillTo(); }
const nameOf = id => (users[id]?.name || "?");

function renderUsers() {
  const others = Object.values(users).filter(u => u.id !== me && (u.online || convs[u.id]?.length))
    .sort((a, b) => b.online - a.online || a.name.localeCompare(b.name, "pt-BR"));
  const online = Object.values(users).filter(u => u.online).length;
  const item = (id, label, sub, on) => `<li data-c="${esc(id)}" class="${current === id ? "sel" : ""}" title="${esc(sub)}">
    <span class="dot ${on ? "on" : ""}">●</span> ${esc(label)}${unread[id] ? ` <b class="badge">${unread[id]}</b>` : ""}<small>${esc(sub)}</small></li>`;
  $("#chatUsers").innerHTML = item("*", "Geral", `${online} online`, true) +
    others.map(u => item(u.id, u.name, `${u.server ? "servidor (PC da Toolbox)" : u.ip || ""}${u.online ? "" : " · offline"}`, u.online)).join("");
}
$("#chatUsers").addEventListener("click", e => { const li = e.target.closest("[data-c]"); if (li) openConv(li.dataset.c); });

function openConv(k) {
  current = k; unread[k] = 0;
  $("#chatWith").textContent = k === "*" ? "Geral" : nameOf(k);
  $("#chatText").placeholder = k === "*" ? "Mensagem para todos…" : `Mensagem privada para ${nameOf(k)}…`;
  renderUsers(); renderMsgs(true); badge(); if (tab === "conv") $("#chatText").focus();
}

const fileCard = f => `<div class="msg-file">📎 <b>${esc(f.name)}</b> <span class="t">${fmtSize(f.size)}</span> ${files.available(f.id)
  ? `<button data-dl="${esc(f.id)}">⬇ Baixar</button>` : `<span class="t">(não está mais disponível)</span>`}</div>`;

function renderMsgs(force) {
  const list = convs[current] || [], box = $("#chatMsgs"), stick = force || box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  let lastDay = "";
  box.innerHTML = list.map(m => {
    const day = new Date(m.time).toLocaleDateString("pt-BR"), sep = day !== lastDay ? `<div class="day">${day}</div>` : ""; lastDay = day;
    return `${sep}<div class="msg ${m.from === me ? "mine" : ""}"><b>${esc(m.from === me ? "Você" : nameOf(m.from))}</b> <span class="t">${hm(m.time)}</span>${m.file ? fileCard(m.file) : `<div>${linkify(m.text)}</div>`}</div>`;
  }).join("") || `<p class="muted" style="padding:6px">${current === "*" ? "Ninguém falou ainda. Diga oi para todos os aparelhos conectados!" : "Conversa privada: só vocês dois veem estas mensagens."}</p>`;
  if (stick) box.scrollTop = box.scrollHeight;
}
$("#chatMsgs").addEventListener("click", e => { const b = e.target.closest("[data-dl]"); if (b) files.download(b.dataset.dl); });

// ---------- abas (Conversas / Arquivos) e arrastar arquivos ----------
function setTab(t) {
  tab = t;
  for (const li of document.querySelectorAll(".chat-tabs [role=tab]")) li.setAttribute("aria-selected", String(li.dataset.tab === t));
  $("#tabConv").hidden = t !== "conv"; $("#tabFiles").hidden = t !== "files";
  $("#chatWin .title-bar-text").firstChild.textContent = t === "files" ? "📁 FileDrop — arquivos pela rede" : "💬 Chat — ";
  $("#chatWith").hidden = t === "files";
  if (t === "files") { files.fillTo(); const sel = $("#fdTo"); if ([...sel.options].some(o => o.value === current)) sel.value = current; $("#filesBadge").hidden = true; }
  else { $("#filesBadge").hidden = !newFiles; $("#chatText").focus(); }
}
document.querySelector(".chat-tabs").addEventListener("click", e => { const li = e.target.closest("[data-tab]"); if (li) setTab(li.dataset.tab); });
document.querySelector(".chat-tabs").addEventListener("keydown", e => { const li = e.target.closest("[data-tab]"); if (li && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setTab(li.dataset.tab); } });
$("#chatAttach").onclick = () => { setTab("files"); $("#fdInput").click(); };
let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
$("#chatWin").addEventListener("dragenter", e => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; $("#chatDrop").classList.add("on"); });
$("#chatWin").addEventListener("dragover", e => { if (hasFiles(e)) e.preventDefault(); });
$("#chatWin").addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("#chatDrop").classList.remove("on"); } });
$("#chatWin").addEventListener("drop", e => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; $("#chatDrop").classList.remove("on");
  const list = [...e.dataTransfer.files]; if (!list.length) return;
  setTab("files"); files.add(list);
});

$("#chatForm").onsubmit = e => {
  e.preventDefault();
  const text = $("#chatText").value.trim();
  if (!text || ws?.readyState !== 1) return;
  ws.send(JSON.stringify({ type: "msg", to: current, text })); $("#chatText").value = "";
};
const setName = () => {
  const n = $("#chatName").value.trim(); if (!n || n === users[me]?.name) return;
  store.set("chat-name", n); ws?.readyState === 1 && ws.send(JSON.stringify({ type: "name", name: n }));
};
$("#chatName").addEventListener("change", setName);
$("#chatName").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); setName(); $("#chatText").focus(); } });

// ---------- abrir/fechar, contador, aviso ----------
function badge() {
  const n = Object.values(unread).reduce((a, b) => a + b, 0);
  $("#btn-chat").innerHTML = `💬 Chat${n ? ` <b class="badge">${n}</b>` : ""}`;
}
function toggle(open = $("#chatWin").hidden) {
  $("#chatWin").hidden = !open;
  if (open) { openConv(current); if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {}); }
}
$("#btn-chat").onclick = () => toggle();
$("#chatMin").onclick = () => toggle(false);
let actx = null;
function beep() {
  try {
    actx ||= new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.09);
  } catch {}
}
function notify(m) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  try { new Notification(`💬 ${nameOf(m.from)}${m.to === "*" ? " (Geral)" : ""}`, { body: m.text.slice(0, 120) }); } catch {}
}

connect(); badge();
