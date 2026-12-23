// Canal de recepção: isola uma estação dentro da faixa capturada e demodula.
//   faixa (até 2,4 MS/s) --NCO(offset)--> estágio 1 (≈256 kS/s) --> estágio 2 (≈48 kS/s) --> demodulador --> áudio
// Os dois primeiros estágios (e o demodulador do FM largo) rodam em WebAssembly: veja native.mjs.
import { lowpass, Nco, FmDemod, Deemph, DcBlock, Agc, powerDb } from "./dsp.mjs";
import { Core, BLOCK } from "./native.mjs";

export const MODES = {
  wfm: { label: "FM largo (rádio comercial)", bw: 180000 },
  nfm: { label: "FM estreito (rádio comunicação)", bw: 12500 },
  am: { label: "AM (aviação, ondas médias)", bw: 9000 },
  usb: { label: "USB (banda lateral superior)", bw: 2800 },
  lsb: { label: "LSB (banda lateral inferior)", bw: 2800 },
  iq: { label: "IQ bruto (sem áudio)", bw: 150000 },
};

export class Channel {
  constructor(rate) { this.rate = rate; this.configure({}); }

  configure({ offset = 0, mode = "nfm", bw, squelch = null } = {}) {
    const R = this.rate;
    this.mode = MODES[mode] ? mode : "nfm";
    this.bw = Math.max(500, Math.min(220000, bw || MODES[this.mode].bw));
    this.squelch = squelch;
    this.offset = offset;
    const D1 = Math.max(1, Math.round(R / 256000));
    this.if1 = R / D1;
    const cut1 = this.mode === "wfm" || this.mode === "iq" ? Math.min(0.45 * this.if1, Math.max(60000, this.bw / 2)) : Math.min(0.4 * this.if1, 60000);
    // mesmo corte em Hz em qualquer taxa: metade da taxa precisa de metade dos coeficientes
    const taps1 = lowpass(Math.max(16, Math.min(128, Math.round(96 * R / 2048000 / 4) * 4)), cut1, R);
    const D2 = 5; let taps2 = null, fmk = 0;
    this.audioRate = this.if1 / D2;
    if (this.mode === "wfm") {
      fmk = this.if1 / (2 * Math.PI * 75000);           // ±75 kHz de desvio = ±1
      taps2 = lowpass(64, 15000, this.if1);
      this.de = new Deemph(this.audioRate, 75e-6);
    } else if (this.mode !== "iq") {
      const ssb = this.mode === "usb" || this.mode === "lsb";
      taps2 = lowpass(64, this.bw / 2, this.if1);
      // SSB: desloca meia banda antes do filtro e volta depois (método de Weaver)
      this.ssbPre = ssb ? new Nco(this.mode === "usb" ? this.bw / 2 : -this.bw / 2, this.if1) : null;
      this.ssbPost = ssb ? new Nco(this.mode === "usb" ? -this.bw / 2 : this.bw / 2, this.audioRate) : null;
      this.fm = this.mode === "nfm" ? new FmDemod(this.audioRate, Math.max(1500, this.bw / 2.5)) : null;
      this.dc = new DcBlock(0.998);
      this.agc = this.mode === "nfm" ? null : new Agc(0.35);
    }
    this.core = new Core();
    this.core.setup({ rate: R, offset, taps1, D1, taps2, D2, fmk });
    this.level = -120;
  }

  /** Recebe os bytes IQ da faixa inteira; devolve { audio, iq1 } (iq1 = sinal do canal a ~256 kS/s, só com wantIq). */
  process(buf, wantIq = false) {
    const { x, ar, ai, br, bi } = this.core, wfm = this.mode === "wfm", raw = this.mode === "iq", pairs = buf.length >> 1;
    const max1 = Math.ceil(pairs / Math.round(this.rate / this.if1)) + 1, max2 = Math.ceil(max1 / 5) + 1;
    const iq1 = wantIq ? { re: new Float32Array(max1), im: new Float32Array(max1) } : null;
    const re = raw ? null : new Float32Array(max2), im = raw || wfm ? null : new Float32Array(max2);
    let n1 = 0, n2 = 0, pw = 0;
    for (let at = 0; at < pairs; at += BLOCK) {
      const n = Math.min(BLOCK, pairs - at);
      this.core.in.set(buf.subarray(at * 2, (at + n) * 2));
      const m = this.core.front(n);
      if (iq1) { iq1.re.set(ar.subarray(0, m), n1); iq1.im.set(ai.subarray(0, m), n1); }
      n1 += m;
      if (wfm || raw) pw += x.power(m);
      if (raw) continue;
      if (this.ssbPre) this.ssbPre.mix(ar.subarray(0, m), ai.subarray(0, m));
      const k = wfm ? x.wfm(m) : x.narrow(m);
      re.set(br.subarray(0, k), n2); if (im) im.set(bi.subarray(0, k), n2);
      n2 += k;
    }
    const iq = iq1 && { re: iq1.re.subarray(0, n1), im: iq1.im.subarray(0, n1) };
    if (wfm || raw) this.level = 10 * Math.log10(pw / Math.max(1, n1) + 1e-12);
    if (raw) return { audio: null, iq1: iq };
    let audio = re.subarray(0, n2);
    if (wfm) {
      this.de.process(audio);
      for (let i = 0; i < n2; i++) audio[i] *= 0.7;
    } else {
      const q = im.subarray(0, n2);
      this.level = powerDb(audio, q);
      if (this.mode === "nfm") { audio = this.dc.process(this.fm.process(audio, q)); for (let i = 0; i < audio.length; i++) audio[i] *= 0.5; }
      else if (this.mode === "am") { for (let i = 0; i < n2; i++) audio[i] = Math.sqrt(audio[i] * audio[i] + q[i] * q[i]); this.agc.process(this.dc.process(audio)); }
      else { this.ssbPost.mix(audio, q); this.agc.process(this.dc.process(audio)); }
    }
    if (this.squelch != null && this.level < this.squelch) audio.fill(0);
    return { audio, iq1: iq };
  }
}
