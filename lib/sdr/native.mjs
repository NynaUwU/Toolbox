// Miolo do rádio em WebAssembly (native/dsp.c): cada Core tem a sua memória e o estado dos seus filtros.
// Processador sem SIMD (Atom antigo) usa a versão comum. TOOLBOX_SDR_SIMD=0 força a comum.
import { SIMD, PLAIN } from "./dsp-wasm.mjs";

const bytes = b64 => Buffer.from(b64, "base64");
export const simd = process.env.TOOLBOX_SDR_SIMD !== "0" && WebAssembly.validate(bytes(SIMD));
const mod = new WebAssembly.Module(bytes(simd ? SIMD : PLAIN));

export const BLOCK = 4096;                 // pares IQ por chamada
const FFT_N = 2048, AVG = 4;
export const SPEC_BYTES = FFT_N * AVG * 2, BINS = FFT_N / 2;

export class Core {
  constructor() {
    const x = this.x = new WebAssembly.Instance(mod).exports, mem = x.memory.buffer;
    const f = (p, n) => new Float32Array(mem, p, n);
    this.in = new Uint8Array(mem, x.pIn(), BLOCK * 2);
    this.t1 = f(x.pT1(), 128); this.t2 = f(x.pT2(), 128);
    this.ar = f(x.pAr(), BLOCK + 1); this.ai = f(x.pAi(), BLOCK + 1);
    this.br = f(x.pBr(), BLOCK + 1); this.bi = f(x.pBi(), BLOCK + 1);
  }
  /** offset em Hz; taps com tamanho múltiplo de 4; fmk = ganho do discriminador (só FM largo). */
  setup({ rate, offset, taps1, D1, taps2, D2, fmk = 0 }) {
    const w = this.w = -2 * Math.PI * offset / rate; this.ph = 0;
    this.t1.set(taps1); if (taps2) this.t2.set(taps2);
    this.x.setup(taps1.length, D1, taps2 ? taps2.length : 4, D2 || 1, Math.cos(w), Math.sin(w), offset ? 1 : 0, fmk);
  }
  /** Primeiro estágio sobre n pares já em this.in; devolve quantas amostras saíram em ar/ai. */
  front(n) {
    const m = this.x.front(n, Math.cos(this.ph), Math.sin(this.ph));
    this.ph = (this.ph + this.w * n) % (2 * Math.PI);
    return m;
  }
}

/** Espectro em dB (1024 faixas, centro no meio) dos últimos SPEC_BYTES bytes recebidos. */
export class Spectrum {
  constructor() {
    const x = this.x = new WebAssembly.Instance(mod).exports, mem = x.memory.buffer;
    this.in = new Uint8Array(mem, x.pSpecIn(), SPEC_BYTES); this.bins = new Float32Array(mem, x.pBins(), BINS);
    const win = new Float32Array(mem, x.pWin(), FFT_N), wr = new Float32Array(mem, x.pTwr(), FFT_N / 2), wi = new Float32Array(mem, x.pTwi(), FFT_N / 2);
    for (let i = 0; i < FFT_N; i++) win[i] = (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FFT_N - 1))) / 127.5;   // Hann
    for (let i = 0; i < FFT_N / 2; i++) { wr[i] = Math.cos(-2 * Math.PI * i / FFT_N); wi[i] = Math.sin(-2 * Math.PI * i / FFT_N); }
  }
  /** Guarda só o fim do que chegou: é o que o próximo quadro vai usar. */
  push(buf) {
    if (buf.length >= SPEC_BYTES) this.in.set(buf.subarray(buf.length - SPEC_BYTES));
    else { this.in.copyWithin(0, buf.length); this.in.set(buf, SPEC_BYTES - buf.length); }
  }
  write(out, at) {
    this.x.spectrum();
    const norm = AVG * (FFT_N * 0.5) ** 2, k = 10 / Math.LN10;
    for (let b = 0; b < BINS; b++) out.writeFloatLE(k * Math.log(this.bins[b] / norm + 1e-14), at + b * 4);
  }
}
