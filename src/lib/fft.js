/* ------------------------------------------------------------------ */
/*  FFT (radix-2) e espectro de magnitude                              */
/* ------------------------------------------------------------------ */

const cache = new Map();   // n -> { cos, sin, rev }

function tables(n) {
  let t = cache.get(n);
  if (t) return t;
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  t = { cos, sin, rev };
  cache.set(n, t);
  return t;
}

// FFT in-place; n precisa ser potência de 2
export function fft(re, im) {
  const n = re.length;
  const { cos, sin, rev } = tables(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const a = start + k, b = a + half;
        const tr = re[b] * cos[w] + im[b] * sin[w];
        const ti = im[b] * cos[w] - re[b] * sin[w];
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}

const hannCache = new Map();
function hann(len) {
  let h = hannCache.get(len);
  if (!h) { h = new Float64Array(len); for (let i = 0; i < len; i++) h[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1)); hannCache.set(len, h); }
  return h;
}

// espectro de magnitude (n/2 posições) das ÚLTIMAS `win` amostras, com janela de Hann e
// preenchimento com zeros até n (n >= win) para uma grade de frequências mais fina
export function magnitudeSpectrum(samples, win, n) {
  const re = new Float64Array(n), im = new Float64Array(n);
  const w = hann(win), off = samples.length - win;
  for (let i = 0; i < win; i++) re[i] = (samples[off + i] || 0) * w[i];
  fft(re, im);
  const out = new Float64Array(n / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i], im[i]) / win;
  return out;
}
