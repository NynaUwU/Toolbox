// Hub do RTL-SDR: uma única fonte (o dongle é um só) compartilhada por todas as ferramentas e navegadores.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import { RtlTcp } from "./rtltcp.mjs";
import { startSimulator } from "./sim.mjs";
import { Nco } from "./dsp.mjs";
import { Spectrum, BINS } from "./native.mjs";
import { Channel, MODES } from "./channel.mjs";
import { Dtmf, Afsk1200, Ook, Adsb, Tv, Ticks } from "./decoders.mjs";
import { sdrTool } from "./install.mjs";
import { readConfig, writeConfig, outDir, uniquePath, IS_WIN } from "../paths.mjs";

const U8 = Float32Array.from({ length: 256 }, (_, i) => (i - 127.5) / 127.5);
const FPS = 20, FPS_MIN = 5;          // quadros de espectro por segundo: normal e com o processador no limite
const AUDIO_BLOCK = 2048;             // o som sai em blocos de ~40 ms (menos mensagens, menos emendas)
const LIGHT_RATE = 1024000;           // taxa para a qual o rádio cai sozinho se nem assim couber no processador
const DEFAULTS = { freq: 100.1e6, rate: 2048000, gain: "auto", ppm: 0, vfo: 0, mode: "wfm", bw: null, squelch: null, decoders: [], directSampling: 0, biasTee: false, tvLines: 525, tool: "" };
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const fmtF = hz => (hz >= 1e6 ? (hz / 1e6).toFixed(4).replace(/\.?0+$/, "") + " MHz" : (hz / 1e3).toFixed(1) + " kHz");

class Hub {
  constructor() {
    this.clients = new Set();
    this.state = { ...DEFAULTS, ...(readConfig().sdr || {}) };
    this.device = { status: "parado", source: null, tuner: null, error: null };
    this.rec = {}; // { audio, iq, baseband } -> { file, stream, bytes, started }
    this.rtl = null; this.proc = null; this.sim = null; this.idleTimer = null;
    this.spec = new Spectrum(); this.specCount = 0; this.fps = FPS;
    this.pcm = new Int16Array(AUDIO_BLOCK * 4); this.pcmN = 0;
    this.elu = null; this.loadTimer = null; this.hot = 0; this.lowered = false; this.rateByUser = false;
    this.rebuild();
  }

  // ---------- clientes (WebSocket) ----------
  attach(ws, req) {
    ws.wants = { audio: false, view: true };
    this.clients.add(ws);
    clearTimeout(this.idleTimer);
    this.ensureSource();
    this.sendState(ws);
    ws.on("message", (data, isBinary) => { if (!isBinary) { try { this.command(ws, JSON.parse(data)); } catch (e) { this.send(ws, { type: "error", text: e.message }); } } });
    ws.on("close", () => { this.clients.delete(ws); this.broadcastState(); this.maybeIdle(); });
  }
  send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
  broadcast(obj) { const s = JSON.stringify(obj); for (const ws of this.clients) if (ws.readyState === 1) ws.send(s); }
  // quem está com a rede atrasada pula quadros de imagem (limite pequeno) para o som não ficar preso atrás deles
  sendBinary(buf, filter, limit = 256e3) { for (const ws of this.clients) if (ws.readyState === 1 && (!filter || filter(ws)) && ws.bufferedAmount < limit) ws.send(buf); }
  publicState() {
    return { type: "state", state: this.state, device: this.device, clients: this.clients.size, modes: MODES,
      audioRate: this.channel?.audioRate, rec: Object.fromEntries(Object.entries(this.rec).map(([k, r]) => [k, { file: r.rel, bytes: r.bytes, started: r.started }])) };
  }
  sendState(ws) { this.send(ws, this.publicState()); }
  broadcastState() { this.broadcast(this.publicState()); }

  command(ws, m) {
    switch (m.cmd) {
      case "tune": this.tune(m); break;
      case "audio": ws.wants.audio = !!m.on; this.rebuildNeeds(); break;
      case "view": ws.wants.view = !!m.on; break;     // página escondida: só o som continua
      case "record": m.on ? this.startRec(m.kind, m.name) : this.stopRec(m.kind); break;
      case "planes": this.send(ws, { type: "planes", list: this.adsb?.list() || [] }); break;
    }
  }

  /** Aplica mudanças de sintonia (parciais). */
  tune(m) {
    const s = this.state, before = { ...s };
    for (const k of ["freq", "rate", "gain", "ppm", "vfo", "mode", "bw", "squelch", "decoders", "directSampling", "biasTee", "tvLines", "tool"]) if (k in m) s[k] = m[k];
    s.freq = Math.max(24e3, Math.min(1.766e9, +s.freq));
    s.rate = [250000, 1024000, 1536000, 2000000, 2048000, 2400000].includes(+s.rate) ? +s.rate : 2048000;
    s.vfo = Math.max(-s.rate / 2, Math.min(s.rate / 2, +s.vfo || 0));
    if (this.lowered && s.rate > LIGHT_RATE && s.rate !== before.rate) this.rateByUser = true; // quis a taxa alta de volta: respeita
    if (this.rtl) {
      if (s.rate !== before.rate) this.rtl.setRate(s.rate);
      if (s.freq !== before.freq) this.rtl.setFreq(s.freq);
      if (s.gain !== before.gain) this.applyGain();
      if (s.ppm !== before.ppm) this.rtl.setPpm(s.ppm);
      if (s.directSampling !== before.directSampling) this.rtl.setDirectSampling(s.directSampling);
      if (s.biasTee !== before.biasTee) this.rtl.setBiasTee(s.biasTee);
    }
    const structural = ["rate", "mode", "bw", "vfo", "squelch", "decoders", "tvLines"].some(k => JSON.stringify(s[k]) !== JSON.stringify(before[k]));
    if (structural) this.rebuild();
    writeConfig({ sdr: { ...s } });
    this.broadcastState();
  }
  applyGain() { const g = this.state.gain; if (g === "auto") { this.rtl.setGainManual(false); this.rtl.setAgc(true); } else { this.rtl.setAgc(false); this.rtl.setGainManual(true); this.rtl.setGain(+g); } }

  // ---------- cadeia de processamento ----------
  rebuild() {
    const s = this.state, emit = ev => this.onEvent(ev);
    this.channel = new Channel(s.rate); this.pcmN = 0; this.due = 0; this.skip = null;
    this.channel.configure({ offset: s.vfo, mode: s.mode, bw: s.bw, squelch: s.squelch });
    const ar = this.channel.audioRate, d = new Set(s.decoders || []);
    this.dec = {
      dtmf: d.has("dtmf") ? new Dtmf(ar, emit) : null,
      afsk: d.has("aprs") ? new Afsk1200(ar, emit) : null,
      ticks: d.has("ticks") ? new Ticks(ar, emit, 1000) : null,
      ook: d.has("ook") ? new Ook(s.rate, emit) : null,
    };
    this.adsb = d.has("adsb") ? (this.adsb || new Adsb(emit)) : null;
    this.tv = d.has("tv") ? new Tv(s.rate, emit, { lines: s.tvLines }) : null;
    this.tvNco = d.has("tv") ? new Nco(s.vfo, s.rate) : null;
    this.setRtl433(d.has("rtl433"));
    this.rebuildNeeds();
  }
  rebuildNeeds() {
    const audioDec = this.dec && (this.dec.dtmf || this.dec.afsk || this.dec.ticks);
    this.needChannel = this.state.mode !== "iq"
      ? [...this.clients].some(ws => ws.wants.audio) || audioDec || this.rec.audio
      : Boolean(this.rec.baseband);
  }

  /** Depois de um aperto do processador sobra sinal velho na fila do rtl_tcp (segundos dele): pula direto para o que
      está chegando agora, em vez de tocar tudo atrasado. Gravando, nada é pulado. */
  stale(buf) {
    const now = performance.now() / 1000, dt = (buf.length >> 1) / this.state.rate;
    if (!this.due) this.due = now;
    this.due += dt;                                      // relógio do sinal; o atraso é quanto o relógio de verdade passou dele
    let late = now - this.due;
    if (late < 0) { this.due = now; late = 0; }
    this.due += late * 0.002 * dt;                       // absorve a diferença entre o cristal do dongle e o do computador
    if (this.skip) {
      this.skip.got += dt; const wall = now - this.skip.at;
      if (late < 0.06 || (wall > 0.3 && this.skip.got < 1.5 * wall)) { this.skip = null; this.due = now; } // fila esvaziada
    } else if (late > 0.5 && !Object.keys(this.rec).length) this.skip = { at: now, got: 0 };
    return Boolean(this.skip);
  }

  onIq(buf) {
    if (this.stale(buf)) return;
    if (this.r433?.stdin.writable && this.r433.stdin.writableLength < 4e6) this.r433.stdin.write(buf);
    if (this.rec.iq) this.writeRec("iq", buf);
    if (this.needChannel) {
      const { audio, iq1 } = this.channel.process(buf, Boolean(this.rec.baseband));
      if (audio) {
        this.pushAudio(audio);
        this.dec.dtmf?.feed(audio); this.dec.afsk?.feed(audio); this.dec.ticks?.feed(audio, Date.now());
      }
      if (this.rec.baseband && iq1) { // banda base (satélites): IQ 16 bits com sinal
        const b = new Int16Array(iq1.re.length * 2);
        for (let i = 0; i < iq1.re.length; i++) { b[2 * i] = Math.max(-32767, Math.min(32767, iq1.re[i] * 32767)); b[2 * i + 1] = Math.max(-32767, Math.min(32767, iq1.im[i] * 32767)); }
        this.writeRec("baseband", Buffer.from(b.buffer));
      }
    }
    this.spectrum(buf);
    const adsb = this.adsb && this.state.rate === 2000000;
    if (!this.dec.ook && !adsb && !this.tv) return;
    // só estes decodificadores precisam da faixa inteira em ponto flutuante
    const n = buf.length >> 1, re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 0; i < n; i++) { re[i] = U8[buf[2 * i]]; im[i] = U8[buf[2 * i + 1]]; }
    this.dec.ook?.feed(re, im);
    if (adsb) this.adsb.feed(re, im);
    if (this.tv) {
      this.tvNco.mix(re, im);
      for (let i = 0; i < n; i++) re[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]);
      this.tv.feed(re);
    }
  }
  /** Junta o som em blocos antes de mandar para os navegadores e para a gravação. */
  pushAudio(audio) {
    if (this.pcmN + audio.length > this.pcm.length) { const p = new Int16Array((this.pcmN + audio.length) * 2); p.set(this.pcm.subarray(0, this.pcmN)); this.pcm = p; }
    const p = this.pcm; let k = this.pcmN;
    for (let i = 0; i < audio.length; i++) p[k++] = Math.max(-32767, Math.min(32767, audio[i] * 32767));
    this.pcmN = k;
    if (k >= AUDIO_BLOCK) this.flushAudio();
  }
  flushAudio() {
    if (!this.pcmN) return;
    const out = Buffer.alloc(8 + this.pcmN * 2); out[0] = 2; out.writeFloatLE(this.channel.audioRate, 4);
    Buffer.from(this.pcm.buffer, 0, this.pcmN * 2).copy(out, 8); this.pcmN = 0;
    this.sendBinary(out, ws => ws.wants.audio, 1e6);
    if (this.rec.audio) this.writeRec("audio", out.subarray(8));
  }

  spectrum(buf) {
    this.spec.push(buf);
    this.specCount += buf.length >> 1;
    if (this.specCount < this.state.rate / this.fps) return;
    this.specCount = 0;
    if (![...this.clients].some(ws => ws.wants.view)) return;
    const out = Buffer.alloc(24 + BINS * 4); out[0] = 1; out.writeDoubleLE(this.state.freq, 8); out.writeDoubleLE(this.state.rate, 16);
    this.spec.write(out, 24);
    this.sendBinary(out, ws => ws.wants.view, 64e3);
  }

  // ---------- carga do processador: o som tem prioridade ----------
  watchLoad(on) {
    clearInterval(this.loadTimer); this.loadTimer = null; this.hot = 0; this.fps = FPS;
    if (!on) return;
    this.elu = performance.eventLoopUtilization();
    this.loadTimer = setInterval(() => {
      const now = performance.eventLoopUtilization(), load = performance.eventLoopUtilization(now, this.elu).utilization; this.elu = now;
      this.adapt(load);
      if (this.clients.size) this.broadcast({ type: "load", load: Math.round(load * 100), fps: this.fps });
    }, 2000);
    this.loadTimer.unref();
  }
  /** Processador apertado: primeiro menos quadros de espectro; se não bastar por 6 s, metade da taxa de amostras. */
  adapt(load) {
    if (load > 0.75) this.fps = Math.max(FPS_MIN, this.fps / 2); else if (load < 0.45) this.fps = Math.min(FPS, this.fps * 2);
    this.hot = load > 0.85 ? this.hot + 1 : 0;
    const s = this.state, busy = this.adsb || this.tv || this.rec.iq || this.rec.baseband;
    if (this.hot < 3 || s.rate <= LIGHT_RATE || this.rateByUser || busy || !this.needChannel) return;
    this.hot = 0; this.lowered = true;
    // a estação continua no ar: se ficar fora da faixa menor, o dongle é recentrado nela
    const f = s.freq + s.vfo, off = Math.abs(s.vfo) < LIGHT_RATE * 0.42 ? -s.vfo : s.mode === "wfm" ? 0 : 250e3;
    this.tune({ rate: LIGHT_RATE, freq: Math.round(f + off), vfo: -off });
    this.onEvent({ type: "info", text: "Processador no limite: taxa reduzida para 1,024 MS/s para o som não falhar (dá para mudar em Ajustes avançados)." });
  }

  // ---------- eventos dos decodificadores ----------
  onEvent(ev) {
    if (ev.type === "tvframe") {
      const out = Buffer.alloc(8 + ev.pixels.length); out[0] = 3; out.writeUInt16LE(ev.w, 2); out.writeUInt16LE(ev.h, 4); Buffer.from(ev.pixels).copy(out, 8);
      return this.sendBinary(out);
    }
    ev.time = new Date().toISOString(); ev.freq = this.state.freq + this.state.vfo;
    if (ev.text) {
      const dir = outDir(path.join("SDR", "Logs"));
      fs.appendFile(path.join(dir, `${ev.type}-${ev.time.slice(0, 10)}.log`), `${ev.time}  ${fmtF(ev.freq)}  ${ev.text}\n`, () => {});
    }
    this.broadcast({ type: "event", ev: { ...ev, pulses: ev.pulses, profile: ev.profile } });
    if (ev.type === "adsb" && Date.now() - (this.lastPlanes || 0) > 1500) { this.lastPlanes = Date.now(); this.broadcast({ type: "planes", list: this.adsb.list() }); }
  }

  // ---------- rtl_433 (externo, opcional) ----------
  setRtl433(on) {
    if (!on) { if (this.r433) { this.r433.kill(); this.r433 = null; } return; }
    if (this.r433) return;
    const exe = sdrTool("rtl_433");
    if (!exe) { this.onEvent({ type: "info", text: "rtl_433 não instalado — usando só o analisador de pulsos." }); return; }
    const p = spawn(exe, ["-r", "cu8:-", "-s", String(this.state.rate), "-F", "json", "-M", "level", "-M", "protocol"], { windowsHide: true });
    let buf = "";
    p.stdout.on("data", d => {
      buf += d; let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        try {
          const j = JSON.parse(line);
          const fields = Object.entries(j).filter(([k]) => !["time", "model", "mod", "freq", "rssi", "snr", "noise", "protocol"].includes(k)).map(([k, v]) => `${k}=${v}`).join(" ");
          this.onEvent({ type: "rtl433", text: `${j.model || "?"}: ${fields}`, data: j });
        } catch {}
      }
    });
    p.stdin.on("error", () => {});
    p.on("exit", () => { if (this.r433 === p) this.r433 = null; });
    this.r433 = p;
  }

  // ---------- gravações ----------
  startRec(kind, name) {
    if (this.rec[kind]) return;
    const s = this.state, f = s.freq + s.vfo, base = `${name || fmtF(f).replace(" ", "")} ${stamp()}`;
    let file, header = null;
    if (kind === "audio") { file = uniquePath(outDir("Rádio"), base, "wav"); header = Buffer.alloc(44); }
    else if (kind === "iq") file = uniquePath(outDir(path.join("SDR", "IQ")), `${Math.round(s.freq)}Hz ${s.rate}sps ${stamp()}`, "cu8");
    else if (kind === "baseband") file = uniquePath(outDir(path.join("Satélites", "Gravações")), `${base} ${Math.round(this.channel.if1)}sps`, "cs16");
    else return;
    const stream = fs.createWriteStream(file);
    if (header) stream.write(header);
    this.rec[kind] = { file, rel: path.relative(path.dirname(path.dirname(file)), file), stream, bytes: 0, started: Date.now(), rate: this.channel.audioRate };
    this.rebuildNeeds(); this.broadcastState();
    return file;
  }
  writeRec(kind, buf) { const r = this.rec[kind]; if (!r) return; r.stream.write(buf); r.bytes += buf.length; }
  stopRec(kind) {
    const r = this.rec[kind]; if (!r) return null;
    if (kind === "audio") this.flushAudio();
    delete this.rec[kind];
    return new Promise(resolve => r.stream.end(() => {
      if (kind === "audio") { // completa o cabeçalho WAV (PCM 16 bits mono)
        const h = Buffer.alloc(44), rate = Math.round(r.rate);
        h.write("RIFF", 0); h.writeUInt32LE(36 + r.bytes, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
        h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(r.bytes, 40);
        const fd = fs.openSync(r.file, "r+"); fs.writeSync(fd, h, 0, 44, 0); fs.closeSync(fd);
      }
      this.onEvent({ type: "rec", text: `Gravação salva: ${r.file}`, file: r.file });
      this.rebuildNeeds(); this.broadcastState(); resolve(r.file);
    }));
  }

  // ---------- fonte (dongle, simulador ou rtl_tcp externo) ----------
  setStatus(status, extra = {}) { Object.assign(this.device, { status, ...extra }); this.broadcastState(); }
  async ensureSource() {
    if (this.rtl || this.starting) return;
    this.starting = true;
    try {
      let host = "127.0.0.1", port = 1234, source;
      const ext = process.env.TOOLBOX_RTL_TCP;
      if (ext) { [host, port] = ext.split(":"); port = +port || 1234; source = `rtl_tcp externo (${ext})`; }
      else if (readConfig().sdrDemo) {
        if (!this.sim) this.sim = await startSimulator(1235);
        port = 1235; source = "demonstração (simulador)";
      } else {
        const exe = sdrTool("rtl_tcp");
        if (!exe) { this.setStatus("sem-ferramentas", { error: "Ferramentas RTL-SDR não baixadas.", source: null }); return; }
        this.setStatus("iniciando", { error: null, source: "RTL-SDR" });
        const err = await this.spawnRtlTcp(exe);
        if (err) { this.setStatus("erro", { error: err }); return; }
        source = "RTL-SDR";
      }
      const rtl = new RtlTcp(host, port);
      let header;
      for (let i = 0; i < 4 && !header; i++) { try { header = await rtl.connect(); } catch (e) { if (i === 3) throw e; await new Promise(r => setTimeout(r, 700)); } }
      this.rtl = rtl;
      rtl.on("iq", b => { try { this.onIq(b); } catch (e) { console.error("SDR:", e); } });
      rtl.on("close", () => { if (this.rtl === rtl) { this.rtl = null; this.watchLoad(false); this.setStatus("desconectado"); if (this.clients.size) setTimeout(() => this.ensureSource(), 3000); } });
      const s = this.state;
      rtl.setRate(s.rate); rtl.setFreq(s.freq); rtl.setPpm(s.ppm); this.applyGain(); rtl.setDirectSampling(s.directSampling); rtl.setBiasTee(s.biasTee);
      this.due = 0; this.skip = null; this.watchLoad(true);
      this.setStatus("conectado", { source, tuner: header.tuner, error: null });
    } catch (e) {
      this.setStatus("erro", { error: e.message });
    } finally { this.starting = false; }
  }
  spawnRtlTcp(exe) {
    return new Promise(resolve => {
      const p = spawn(exe, ["-a", "127.0.0.1", "-p", "1234", "-s", String(this.state.rate), "-f", String(Math.round(this.state.freq))], { cwd: path.dirname(exe), windowsHide: true });
      let out = "", done = false;
      const finish = err => { if (!done) { done = true; resolve(err); } };
      const onData = d => {
        out += d;
        // no Linux o "listening" fica preso no buffer do rtl_tcp; "Tuned to" sai logo antes dele (o connect() tenta de novo)
        if (/listening|Tuned to/i.test(out)) finish(null);
        if (/No supported devices|No matching devices/i.test(out)) finish("Nenhum RTL-SDR encontrado. Confira se o dongle está conectado.");
        if (/usb_(open|claim_interface) error|LIBUSB_ERROR|access denied/i.test(out)) finish(IS_WIN
          ? "O Windows não liberou o dongle: instale o driver WinUSB com o Zadig (veja as instruções) ou feche outro programa que esteja usando o RTL-SDR."
          : "O sistema não liberou o dongle: falta permissão (grupo plugdev) ou outro programa está usando o RTL-SDR.");
      };
      p.stdout.on("data", onData); p.stderr.on("data", onData);
      p.on("exit", code => { if (this.proc === p) this.proc = null; finish(`rtl_tcp encerrou (código ${code}). ${out.split(/\r?\n/).filter(Boolean).slice(-2).join(" ")}`); });
      p.on("error", e => finish(e.message));
      this.proc = p;
      setTimeout(() => finish(null), 6000);
    });
  }
  maybeIdle() {
    clearTimeout(this.idleTimer);
    if (this.clients.size || Object.keys(this.rec).length || this.keepAlive) return;
    this.idleTimer = setTimeout(() => this.stopSource(), 30000); // libera o dongle 30 s depois que todos saem
  }
  stopSource() {
    this.rtl?.close(); this.rtl = null; this.watchLoad(false);
    if (this.proc) { this.proc.kill(); this.proc = null; }
    this.setStatus("parado");
  }
  restartSource() { this.stopSource(); if (this.sim && !readConfig().sdrDemo) { this.sim.close(); this.sim = null; } this.ensureSource(); }
}

export const hub = new Hub();
