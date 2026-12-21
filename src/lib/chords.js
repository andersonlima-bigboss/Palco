/* ------------------------------------------------------------------ */
/*  Reconhecimento de acordes e acompanhamento da cifra                */
/*                                                                     */
/*  1. chromaFromSignal: áudio → perfil das 12 notas (chroma)          */
/*  2. buildVocab / classify: compara o chroma só com os acordes DA    */
/*     MÚSICA (poucos candidatos = muito mais acerto)                  */
/*  3. ChordTracker: acompanha em que acorde da cifra a pessoa está.   */
/*     Só anda para frente, espera na introdução e, se não entender o  */
/*     que ouve, FICA PARADO em vez de disparar.                       */
/* ------------------------------------------------------------------ */
import { NOTE_TO_I, parseChord, transposeToken } from "./music.js";
import { CHORD_RE } from "./parser.js";
import { magnitudeSpectrum } from "./fft.js";

export const ANALYSIS_WINDOW = 8192;   // amostras analisadas por quadro
export const ANALYSIS_FFT = 16384;     // com zeros até aqui (grade de frequência mais fina)
const F_LOW = 70, F_HIGH = 2200;

/* ------------------------------ chroma ------------------------------ */
// `samples` = últimas amostras do microfone (Float32Array, -1..1)
export function chromaFromSignal(samples, sampleRate) {
  const win = Math.min(ANALYSIS_WINDOW, samples.length);
  let sum2 = 0;
  for (let i = samples.length - win; i < samples.length; i++) sum2 += samples[i] * samples[i];
  const rms = Math.sqrt(sum2 / Math.max(1, win));
  const chroma = new Float64Array(12);
  if (rms < 1e-5) return { chroma, rms, energy: 0 };
  const N = ANALYSIS_FFT;
  const mag = magnitudeSpectrum(samples, win, N);
  const hz = sampleRate / N;
  const kLo = Math.max(2, Math.ceil(F_LOW / hz)), kHi = Math.min(mag.length - 2, Math.floor(F_HIGH / hz));
  let maxMag = 0;
  for (let k = kLo; k <= kHi; k++) if (mag[k] > maxMag) maxMag = mag[k];
  if (maxMag <= 0) return { chroma, rms, energy: 0 };
  const floor = maxMag * 0.04;                       // ignora o chiado
  for (let k = kLo; k <= kHi; k++) {
    const b = mag[k];
    if (b < floor || b <= mag[k - 1] || b < mag[k + 1]) continue;   // só picos
    const a = mag[k - 1], c = mag[k + 1];
    const den = a - 2 * b + c;
    const delta = den !== 0 ? 0.5 * (a - c) / den : 0;               // interpolação parabólica
    const f = (k + delta) * hz;
    const midi = 69 + 12 * Math.log2(f / 440);
    const near = Math.round(midi), dev = Math.abs(midi - near);
    if (dev > 0.4) continue;                                         // entre duas notas: ignora
    const pc = ((near % 12) + 12) % 12;
    const fw = f < 1400 ? 1 : 1400 / f;
    chroma[pc] += Math.sqrt(b) * (1 - dev * 1.6) * fw;               // raiz: harmônicos pesam menos
  }
  let tot = 0; for (let i = 0; i < 12; i++) tot += chroma[i];
  if (tot > 0) for (let i = 0; i < 12; i++) chroma[i] /= tot;
  return { chroma, rms, energy: tot };
}

/* ------------------------------ acordes ----------------------------- */
// notas (com peso) que formam o acorde `token`; null se não for um acorde
export function chordTemplate(token) {
  const p = parseChord(token);
  if (!p) return null;
  const root = NOTE_TO_I[p.root];
  if (root == null) return null;
  const s = p.suffix || "";
  const w = new Float64Array(12);
  const add = (iv, wt) => { const pc = (root + iv) % 12; w[pc] = Math.max(w[pc], wt); };
  let third = 4, fifth = 7;
  if (/^(dim|°|º)/.test(s)) { third = 3; fifth = 6; }
  else if (/^(aug|\+)/.test(s)) { third = 4; fifth = 8; }
  else if (/^(m|min)(?!aj)/.test(s)) third = 3;
  else if (/^sus2/.test(s)) third = 2;
  else if (/^sus/.test(s)) third = 5;
  add(0, 1.2); add(third, 1.0); add(fifth, 0.9);
  if (/^(maj7|7M|M7|maj9|M9)/.test(s) || /^m(aj|7M)/.test(s)) add(11, 0.6);
  else if (/dim7/.test(s)) add(9, 0.6);
  else if (/7|9|11|13/.test(s)) add(10, 0.6);
  if (/9/.test(s)) add(2, 0.4);
  if (/add11|11/.test(s)) add(5, 0.3);
  if (/6|13/.test(s)) add(9, 0.4);
  if (/add9/.test(s)) add(2, 0.4);
  if (p.bass && NOTE_TO_I[p.bass] != null) { const b = NOTE_TO_I[p.bass]; w[b] = Math.max(w[b], 0.8); }
  let n = 0; for (let i = 0; i < 12; i++) n += w[i] * w[i];
  n = Math.sqrt(n);
  for (let i = 0; i < 12; i++) w[i] /= n;
  return { root, w };
}

// família do acorde: tônica + maior/menor (ignora sus, 7, 9, 11, add, baixo invertido).
// Asus2, A7 e A/C# soam quase igual ao microfone: competir entre eles fazia o app "ouvir"
// um A mais à frente e pular linhas.
const PC_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export function chordFamily(token) {
  const p = parseChord(token);
  if (!p || NOTE_TO_I[p.root] == null) return null;
  const s = p.suffix || "";
  const q = /^(dim|°|º)/.test(s) ? "dim" : /^(m|min)(?!aj)/.test(s) ? "m" : "";
  return PC_NAMES[NOTE_TO_I[p.root]] + q;
}

// extrai a sequência de acordes das linhas da cifra e o vocabulário (acordes distintos)
// lines: [{ key, kind, text, tab }]; semis: transposição do SOM (não conta o capotraste:
// com capo o formato dos acordes muda, mas o som é o mesmo da cifra transposta)
export function buildChordSequence(lines, semis) {
  const vocab = []; const idOf = new Map(); const seq = [];
  const fams = []; const famOf = new Map();
  for (const ln of lines) {
    if (ln.kind !== "chord" || ln.tab) continue;
    for (const m of ln.text.matchAll(/\S+/g)) {
      const raw = m[0];
      if (!CHORD_RE.test(raw)) continue;
      const tok = semis ? transposeToken(raw, semis) : raw;
      const core = tok.replace(/^\(|\)$/g, "");
      const famLabel = chordFamily(core);
      const tpl = chordTemplate(core);          // molde COMPLETO (com 7, 9, 11, baixo…): reconhece melhor o som
      if (!tpl || !famLabel) continue;
      let fam = famOf.get(famLabel);
      if (fam == null) { fam = fams.length; famOf.set(famLabel, fam); fams.push(famLabel); }
      let ex = idOf.get(core);
      if (ex == null) { ex = vocab.length; idOf.set(core, ex); vocab.push({ id: ex, label: core, tpl, fam }); }
      const id = fam;                            // o acompanhamento compara por família
      seq.push({ id, exact: ex, label: core, key: ln.key, col: m.index });
    }
  }
  return { vocab, seq, fams };
}

// qual acorde do vocabulário combina mais com o chroma?
export function classify(chroma, vocab) {
  // nota de cada acorde; a vantagem (margin) é medida contra a melhor FAMÍLIA diferente,
  // para Asus2 e A (mesma família) não "brigarem" entre si
  let best = -1, bestS = 0;
  const famBest = new Map();
  let nc = 0; for (let i = 0; i < 12; i++) nc += chroma[i] * chroma[i];
  if (!(nc > 0)) return { id: -1, exact: -1, score: 0, margin: 0 };
  for (const v of vocab) {
    let dot = 0;
    for (let i = 0; i < 12; i++) dot += chroma[i] * v.tpl.w[i];
    const sc = dot / Math.sqrt(nc), f = v.fam != null ? v.fam : v.id;
    if (sc > (famBest.get(f) || 0)) famBest.set(f, sc);
    if (sc > bestS) { bestS = sc; best = v.id; }
  }
  if (best < 0) return { id: -1, exact: -1, score: 0, margin: 0 };
  const bf = vocab[best].fam != null ? vocab[best].fam : best;
  let second = 0; for (const [f, sc] of famBest) if (f !== bf && sc > second) second = sc;
  return { id: bf, exact: best, score: bestS, margin: bestS - second, fam: famBest };
}


/* ------------------------------ tracker ----------------------------- */
export const TRACKER_DEFAULTS = {
  confirmFrames: 3,     // quadros seguidos com o mesmo acorde para valer
  minScore: 0.70,       // semelhança mínima com o acorde
  minMargin: 0.03,      // vantagem mínima sobre o 2º colocado
  nextTie: 0.03,        // o próximo acorde esperado vence se ficar a até isso do 1º
  lookahead: 4,         // quantos acordes à frente aceita sem pensar
  startLookahead: 10,   // na largada, aceita começar até aqui
  wideLookahead: 24,    // para reencontrar o ponto depois de se perder
  skipFrames: 4,        // pular acordes só se o som se mantiver mais esse tanto de quadros
};

export class ChordTracker {
  constructor(seqIds, opts = {}) {
    this.seq = seqIds; this.o = { ...TRACKER_DEFAULTS, ...opts };
    this.reset(-1);
  }
  reset(pos = -1) { this.pos = pos; this.cand = null; this.streak = 0; this.miss = 0; this.exCand = -1; this.exStreak = 0; this.recent = []; this.lastConfirmed = null; }
  jump(pos) { this.reset(Math.max(-1, Math.min(this.seq.length - 1, pos))); }
  // obs = { id, score, margin } | null (silêncio / sem certeza). Devolve { pos, moved, confirmed }
  feed(obs) {
    const o = this.o;
    // empate com o PRÓXIMO acorde esperado (ruído, notas em comum): fica com o esperado
    if (obs && obs.fam && this.pos >= 0 && obs.id !== this.seq[this.pos]) {
      let nx = this.pos + 1; while (nx < this.seq.length && this.seq[nx] === this.seq[this.pos]) nx++;
      const want = this.seq[nx], ws = want != null ? obs.fam.get(want) || 0 : 0;
      if (want != null && want !== obs.id && ws >= o.minScore && ws >= obs.score - o.nextTie) obs = { ...obs, id: want, exact: -1, score: ws, margin: o.minMargin };
    }
    const ok = obs && obs.id >= 0 && obs.score >= o.minScore && obs.margin >= o.minMargin;
    // quadro duvidoso (ruído, troca de acorde): tolera até 2 seguidos sem zerar a contagem
    if (!ok) { if (++this.miss > 2) { this.cand = null; this.streak = 0; } return { pos: this.pos, moved: false, confirmed: null }; }
    this.miss = 0;
    if (obs.id === this.cand) this.streak++; else { this.cand = obs.id; this.streak = 1; }
    // dentro do grupo da mesma família (G#sus4 → G# → G#7): segue o molde EXATO mantido
    if (obs.exact != null && obs.exact >= 0) { if (obs.exact === this.exCand) this.exStreak++; else { this.exCand = obs.exact; this.exStreak = 1; } }
    if (this.pos >= 0 && this.seq[this.pos] === obs.id && this.exStreak === o.confirmFrames + 3 && this.streak > o.confirmFrames) {
      if (this._advance(obs.id, false, this.exCand)) return { pos: this.pos, moved: true, confirmed: obs.id };
    }
    let moved = false;
    if (this.streak === o.confirmFrames) { this.lastConfirmed = obs.id; moved = this._advance(obs.id, false, obs.exact); }
    else if (this.streak === o.confirmFrames + o.skipFrames) moved = this._advance(obs.id, true);
    else if (this.streak === o.confirmFrames + 2 * o.skipFrames) moved = this._refind(obs.id);
    else return { pos: this.pos, moved: false, confirmed: null };
    return { pos: this.pos, moved, confirmed: obs.id };
  }
  // acorde fora da ordem mantido por mais de ~1 s: a pessoa está em outro ponto → vai para a ocorrência mais próxima
  _refind(id) {
    const { seq, o } = this;
    if (this.pos >= 0 && seq[this.pos] === id) return false;
    for (let j = this.pos + 1; j <= Math.min(seq.length - 1, this.pos + o.wideLookahead); j++) if (seq[j] === id) { this.pos = j; this.recent = []; return true; }
    return false;
  }
  // far=false: só aceita o PRÓXIMO acorde esperado (ou a largada).
  // far=true: o som se manteve; aceita pular até "lookahead" acordes.
  _advance(id, far, exact) {
    const { seq, o } = this;
    if (this.pos >= 0 && seq[this.pos] === id) {
      // mesma família (G#sus4 → G# → G#7): anda dentro do grupo se o molde EXATO for de um acorde adiante
      this.recent = [];
      const ex = this.exact;
      if (ex && exact != null && exact >= 0 && ex[this.pos] !== exact) {
        for (let j = this.pos + 1; j < seq.length && seq[j] === id; j++) if (ex[j] === exact) { this.pos = j; return true; }
      }
      return false;
    }
    if (this.pos < 0) {
      for (let j = 0; j <= Math.min(seq.length - 1, o.startLookahead); j++) if (seq[j] === id) { this.pos = j; this.recent = []; return true; }
      return false;
    }
    // acordes seguidos da mesma família (G#sus4 → G#) contam como "aqui"
    let nx = this.pos + 1;
    while (nx < seq.length && seq[nx] === seq[this.pos]) nx++;
    if (nx < seq.length && seq[nx] === id) { this.pos = nx; this.recent = []; return true; }
    if (!far) return false;                  // enfeite rápido: não mexe em nada
    for (let j = nx + 1; j <= Math.min(seq.length - 1, this.pos + o.lookahead); j++) if (seq[j] === id) { this.pos = j; this.recent = []; return true; }
    // não estava perto: guarda (só acordes mantidos) e tenta reencontrar por dois seguidos
    this.recent.push(id); if (this.recent.length > 3) this.recent.shift();
    const n = this.recent.length;
    if (n >= 2) {
      const a = this.recent[n - 2], b = this.recent[n - 1];
      for (let j = nx + 1; j <= Math.min(seq.length - 1, this.pos + o.wideLookahead); j++) {
        if (seq[j] === b && seq[j - 1] === a) { this.pos = j; this.recent = []; return true; }
      }
    }
    return false;
  }
}
