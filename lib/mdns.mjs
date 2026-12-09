// Nome na rede: responde "toolbox.local" (mDNS / Bonjour, porta UDP 5353) com o IP deste PC,
// para os outros aparelhos abrirem http://toolbox.local em vez de decorar o IP.
// Funciona em Windows 10/11, iPhone/Mac, Linux com Avahi e na maioria dos Android 12+.
// Só responde perguntas pelo próprio nome; não procura nem anuncia mais nada.
import dgram from "node:dgram";
import os from "node:os";

const GROUP = "224.0.0.251", PORT = 5353, TTL = 120;
const T_A = 1, T_NSEC = 47, T_AAAA = 28, T_ANY = 255;
export const state = { name: "toolbox", ok: false, error: "" };
let sock = null, joined = new Set(), enabled = () => true;

export const validName = n => /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(n);

/** IPv4 de rede deste PC (ignora adaptadores virtuais quando há um real). */
function addrs() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const a of list || []) if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
      out.push({ ip: a.address, mask: a.netmask, virtual: /vEthernet|VirtualBox|VMware|WSL|Hyper-V|docker|br-|veth/i.test(name) });
  return out;
}
const num = ip => ip.split(".").reduce((n, x) => (n << 8 | +x) >>> 0, 0);
/** IP deste PC na mesma sub-rede de quem perguntou (ou todos, se não der para saber). */
function ipsFor(from) {
  const list = addrs(), same = list.filter(a => ((num(a.ip) & num(a.mask)) >>> 0) === ((num(from) & num(a.mask)) >>> 0));
  if (same.length) return same.map(a => a.ip);
  const real = list.filter(a => !a.virtual);
  return (real.length ? real : list).map(a => a.ip);
}

// ---------- pacotes DNS ----------
function readName(buf, off) {
  const labels = []; let end = -1, jumps = 0;
  for (;;) {
    const len = buf[off];
    if (len === undefined) throw new Error("nome cortado");
    if ((len & 0xc0) === 0xc0) { if (end < 0) end = off + 2; if (++jumps > 16) throw new Error("loop"); off = ((len & 0x3f) << 8) | buf[off + 1]; continue; }
    if (len === 0) { off++; break; }
    labels.push(buf.toString("utf8", off + 1, off + 1 + len)); off += 1 + len;
  }
  return { name: labels.join("."), end: end < 0 ? off : end };
}
const encName = n => Buffer.concat([...n.split(".").flatMap(l => [Buffer.from([Buffer.byteLength(l)]), Buffer.from(l)]), Buffer.from([0])]);
function rr(name, type, cls, ttl, data) {
  const head = Buffer.alloc(10);
  head.writeUInt16BE(type, 0); head.writeUInt16BE(cls, 2); head.writeUInt32BE(ttl, 4); head.writeUInt16BE(data.length, 8);
  return Buffer.concat([encName(name), head, data]);
}
function packet({ id = 0, questions = [], answers = [], extra = [] }) {
  const h = Buffer.alloc(12);
  h.writeUInt16BE(id, 0); h.writeUInt16BE(0x8400, 2); // resposta, autoritativa
  h.writeUInt16BE(questions.length, 4); h.writeUInt16BE(answers.length, 6); h.writeUInt16BE(extra.length, 10);
  return Buffer.concat([h, ...questions, ...answers, ...extra]);
}

/** Resposta para o nome: registros A (+ NSEC dizendo "não tenho IPv6", para não deixar o navegador esperando). */
function reply(fqdn, ips, { legacy = false, id = 0, question = null, wantA = true } = {}) {
  const cls = legacy ? 1 : 0x8001, ttl = legacy ? 10 : TTL; // 0x8000 = "cache-flush" (só em multicast)
  const a = ips.map(ip => rr(fqdn, T_A, cls, ttl, Buffer.from(ip.split(".").map(Number))));
  const nsec = rr(fqdn, T_NSEC, cls, ttl, Buffer.concat([encName(fqdn), Buffer.from([0, 1, 0x40])]));
  return packet({ id, questions: question ? [question] : [], answers: wantA ? a : [nsec], extra: wantA ? [nsec] : a });
}

function onMessage(buf, rinfo) {
  try {
    if (buf.length < 12 || buf.readUInt16BE(2) & 0x8000 || !enabled()) return; // só perguntas (e só com o acesso pela rede ligado)
    const fqdn = `${state.name}.local`, qd = buf.readUInt16BE(4);
    let off = 12;
    for (let i = 0; i < qd; i++) {
      const { name, end } = readName(buf, off), type = buf.readUInt16BE(end), cls = buf.readUInt16BE(end + 2), qStart = off;
      off = end + 4;
      if (name.toLowerCase() !== fqdn || ![T_A, T_AAAA, T_ANY].includes(type)) continue;
      const ips = ipsFor(rinfo.address); if (!ips.length) return;
      const wantA = type !== T_AAAA;
      if (rinfo.port !== PORT) {
        // pergunta "simples" (de porta qualquer): responde direto, repetindo a pergunta e o id
        sock.send(reply(fqdn, ips, { legacy: true, id: buf.readUInt16BE(0), question: buf.subarray(qStart, end + 4), wantA }), rinfo.port, rinfo.address, () => {});
      } else {
        const pkt = reply(fqdn, ips, { wantA });
        sendMulticast(pkt, ips[0]);
        if (cls & 0x8000) sock.send(pkt, PORT, rinfo.address, () => {}); // pediu resposta direta (bit QU)
      }
      return;
    }
  } catch {}
}

function sendMulticast(pkt, ip) {
  try { if (ip) sock.setMulticastInterface(ip); } catch {}
  sock.send(pkt, PORT, GROUP, () => {});
}

/** Entra no grupo multicast em cada placa de rede (de novo quando o Wi-Fi reconecta). */
function join() {
  for (const { ip } of addrs()) {
    if (joined.has(ip)) continue;
    try { sock.addMembership(GROUP, ip); joined.add(ip); } catch {}
  }
}

/** Avisa a rede (sem ninguém perguntar), útil logo ao iniciar ou ao trocar o nome. */
function announce() {
  if (!state.ok || !enabled()) return;
  const fqdn = `${state.name}.local`;
  for (const { ip } of addrs()) sendMulticast(reply(fqdn, [ip]), ip);
}

export function start(name, isEnabled) {
  if (validName(name)) state.name = name;
  if (isEnabled) enabled = isEnabled;
  if (sock) return;
  sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
  sock.on("error", e => {
    if (state.ok) return; // depois de ligado, um envio que falhou não derruba o resto
    state.error = e.code === "EADDRINUSE" ? "a porta UDP 5353 está ocupada por outro programa" : e.message;
    try { sock.close(); } catch {} sock = null;
  });
  sock.on("message", onMessage);
  sock.bind(PORT, () => {
    try { sock.setMulticastTTL(255); sock.setMulticastLoopback(true); } catch {}
    join(); state.ok = true; state.error = "";
    announce(); setTimeout(announce, 1000);
    setInterval(() => { if (sock) join(); }, 60e3).unref();
  });
}

export function setName(name, force = false) {
  if (!validName(name) || (name === state.name && !force)) return;
  state.name = name;
  announce(); setTimeout(announce, 1000);
}
