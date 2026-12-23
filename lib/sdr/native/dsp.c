// Miolo do rádio SDR em C, compilado para WebAssembly (veja build.sh; o resultado fica em ../dsp-wasm.mjs).
// Só o que roda milhões de vezes por segundo está aqui: bytes do dongle -> oscilador -> filtro com decimação,
// demodulador FM, segundo filtro e a FFT do espectro. O resto (de-ênfase, AGC, decodificadores) segue em JavaScript.
// Os vetores de 4 viram SIMD na versão SIMD e contas soltas (já desenroladas) na versão para processador antigo.
typedef float v4 __attribute__((vector_size(16)));
typedef float v4u __attribute__((vector_size(16), aligned(4)));
typedef unsigned char u8;
#define EXPORT(n) __attribute__((export_name(#n)))
#define BLOCK 4096                      // pares IQ por vez: cabe no cache de um Atom
#define MAXT 128                        // coeficientes por filtro
#define FFTN 2048
#define AVG 4

static u8 in[2 * BLOCK];
static float xr[MAXT + BLOCK], xi[MAXT + BLOCK];   // histórico + bloco, já deslocado em frequência
static float t1[MAXT], t2[MAXT];
static float ar[BLOCK + 1], ai[BLOCK + 1];         // saída do filtro 1 (canal a ~256 kS/s)
static float yr[MAXT + BLOCK], yi[MAXT + BLOCK];   // histórico + entrada do filtro 2
static float br[BLOCK + 1], bi[BLOCK + 1];         // saída do filtro 2 (~48 kS/s)
static float lut[256];
static int L1, D1, P1, L2, D2, P2;
static float wc = 1, ws = 0; static int mixing;
static float fk, fpr = 1, fpi = 0;

EXPORT(pIn) u8 *pIn(void) { return in; }
EXPORT(pT1) float *pT1(void) { return t1; }
EXPORT(pT2) float *pT2(void) { return t2; }
EXPORT(pAr) float *pAr(void) { return ar; }
EXPORT(pAi) float *pAi(void) { return ai; }
EXPORT(pBr) float *pBr(void) { return br; }
EXPORT(pBi) float *pBi(void) { return bi; }

/* wcos/wsin = passo do oscilador; l1/l2 são múltiplos de 4 */
EXPORT(setup) void setup(int l1, int d1, int l2, int d2, float wcos, float wsin, int mix, float fmk) {
  L1 = l1; D1 = d1; L2 = l2; D2 = d2; wc = wcos; ws = wsin; mixing = mix; fk = fmk;
  for (int i = 0; i < 256; i++) lut[i] = (i - 127.5f) / 127.5f;
}

static inline void fir(const float *t, int L, const float *r, const float *q, float *or, float *oi) {
  v4 a = {0}, b = {0};
  for (int j = 0; j < L; j += 4) { v4 c = *(const v4u *)(t + j); a += c * *(const v4u *)(r + j); b += c * *(const v4u *)(q + j); }
  *or = a[0] + a[1] + a[2] + a[3]; *oi = b[0] + b[1] + b[2] + b[3];
}
static inline float firReal(const float *t, int L, const float *r) {
  v4 a = {0};
  for (int j = 0; j < L; j += 4) a += *(const v4u *)(t + j) * *(const v4u *)(r + j);
  return a[0] + a[1] + a[2] + a[3];
}

/* n pares em in[] -> oscilador -> filtro 1. Devolve quantas amostras saíram em ar/ai.
   oc/os = oscilador no começo do bloco: quem guarda a fase (em precisão dupla, sem deriva) é o JavaScript. */
EXPORT(front) int front(int n, float oc, float os) {
  int H = L1 - 1; float *pr = xr + H, *pi = xi + H;
  if (!mixing) for (int i = 0; i < n; i++) { pr[i] = lut[in[2 * i]]; pi[i] = lut[in[2 * i + 1]]; }
  else {
    // quatro osciladores defasados de 1 amostra, cada um andando de 4 em 4: sem uma conta esperar a outra
    float c1 = oc * wc - os * ws, s1 = oc * ws + os * wc, c2 = c1 * wc - s1 * ws, s2 = c1 * ws + s1 * wc, c3 = c2 * wc - s2 * ws, s3 = c2 * ws + s2 * wc;
    float w2c = wc * wc - ws * ws, w2s = 2 * wc * ws, w4c = w2c * w2c - w2s * w2s, w4s = 2 * w2c * w2s;
    v4 c = {oc, c1, c2, c3}, s = {os, s1, s2, s3}; int i = 0;
    for (; i + 4 <= n; i += 4) {
      const u8 *p = in + 2 * i;
      v4 r = {lut[p[0]], lut[p[2]], lut[p[4]], lut[p[6]]}, q = {lut[p[1]], lut[p[3]], lut[p[5]], lut[p[7]]};
      *(v4u *)(pr + i) = r * c - q * s; *(v4u *)(pi + i) = r * s + q * c;
      v4 nc = c * w4c - s * w4s; s = c * w4s + s * w4c; c = nc;
    }
    oc = c[0]; os = s[0];
    for (; i < n; i++) { float r = lut[in[2 * i]], q = lut[in[2 * i + 1]]; pr[i] = r * oc - q * os; pi[i] = r * os + q * oc; float nc = oc * wc - os * ws; os = oc * ws + os * wc; oc = nc; }
  }
  int k = P1, m = 0;
  for (; k < n; k += D1) { fir(t1, L1, xr + k, xi + k, ar + m, ai + m); m++; }
  P1 = k - n;
  __builtin_memmove(xr, xr + n, H * 4); __builtin_memmove(xi, xi + n, H * 4);
  return m;
}

/* soma das potências de ar/ai */
EXPORT(power) float power(int n) { float s = 0; for (int i = 0; i < n; i++) s += ar[i] * ar[i] + ai[i] * ai[i]; return s; }

static inline float atan2a(float y, float x) {                            // erro < 1e-5 rad
  float ax = __builtin_fabsf(x), ay = __builtin_fabsf(y), hi = ax > ay ? ax : ay, lo = ax > ay ? ay : ax;
  float a = lo / (hi + 1e-20f), s = a * a;
  float r = ((((0.0208351f * s - 0.0851330f) * s + 0.1801410f) * s - 0.3302995f) * s + 0.9998660f) * a;
  r = ay > ax ? 1.57079633f - r : r;
  r = x < 0 ? 3.14159265f - r : r;
  return y < 0 ? -r : r;
}
/* ar/ai -> discriminador FM -> filtro 2 (real) -> br. Devolve quantas amostras de áudio saíram. */
EXPORT(wfm) int wfm(int n) {
  int H = L2 - 1; float *o = yr + H, pr = fpr, pi = fpi;
  for (int i = 0; i < n; i++) { float r = ar[i], q = ai[i]; o[i] = atan2a(q * pr - r * pi, r * pr + q * pi) * fk; pr = r; pi = q; }
  fpr = pr; fpi = pi;
  int k = P2, m = 0;
  for (; k < n; k += D2) br[m++] = firReal(t2, L2, yr + k);
  P2 = k - n; __builtin_memmove(yr, yr + n, H * 4);
  return m;
}
/* ar/ai -> filtro 2 (complexo) -> br/bi */
EXPORT(narrow) int narrow(int n) {
  int H = L2 - 1; __builtin_memcpy(yr + H, ar, n * 4); __builtin_memcpy(yi + H, ai, n * 4);
  int k = P2, m = 0;
  for (; k < n; k += D2) { fir(t2, L2, yr + k, yi + k, br + m, bi + m); m++; }
  P2 = k - n; __builtin_memmove(yr, yr + n, H * 4); __builtin_memmove(yi, yi + n, H * 4);
  return m;
}

// ---------- espectro: média de 4 FFTs de 2048 pontos, com o centro no meio, em 1024 faixas ----------
static u8 sin_[2 * FFTN * AVG]; static float win[FFTN], twr[FFTN / 2], twi[FFTN / 2], fr[FFTN], fi[FFTN], acc[FFTN], bins[FFTN / 2];
EXPORT(pSpecIn) u8 *pSpecIn(void) { return sin_; }
EXPORT(pWin) float *pWin(void) { return win; }
EXPORT(pTwr) float *pTwr(void) { return twr; }
EXPORT(pTwi) float *pTwi(void) { return twi; }
EXPORT(pBins) float *pBins(void) { return bins; }
EXPORT(spectrum) void spectrum(void) {
  for (int i = 0; i < FFTN; i++) acc[i] = 0;
  for (int f = 0; f < AVG; f++) {
    const u8 *p = sin_ + 2 * FFTN * f;
    for (int i = 0, j = 0; i < FFTN; i++) {                               // janela já na ordem de bits invertida
      fr[j] = (p[2 * i] - 127.5f) * win[i]; fi[j] = (p[2 * i + 1] - 127.5f) * win[i];
      int bit = FFTN >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    }
    for (int half = 1, step = FFTN / 2; half < FFTN; half <<= 1, step >>= 1)
      for (int i = 0; i < FFTN; i += 2 * half)
        for (int k = 0; k < half; k++) {
          int a = i + k, b = a + half; float cr = twr[k * step], ci = twi[k * step];
          float tr = fr[b] * cr - fi[b] * ci, ti = fr[b] * ci + fi[b] * cr;
          fr[b] = fr[a] - tr; fi[b] = fi[a] - ti; fr[a] += tr; fi[a] += ti;
        }
    for (int i = 0; i < FFTN; i++) acc[i] += fr[i] * fr[i] + fi[i] * fi[i];
  }
  for (int b = 0; b < FFTN / 2; b++) {
    float x = acc[(2 * b + FFTN / 2) % FFTN], y = acc[(2 * b + 1 + FFTN / 2) % FFTN];
    bins[b] = x > y ? x : y;
  }
}
