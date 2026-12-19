
/* ------------------------ teoria musical -------------------------- */
export const SHARP = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
export const FLAT  = ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
export const NOTE_TO_I = {}; SHARP.forEach((n,i)=>NOTE_TO_I[n]=i); FLAT.forEach((n,i)=>NOTE_TO_I[n]=i);
export function shiftNote(note, semis, preferFlat) {
  const idx = NOTE_TO_I[note]; if (idx == null) return note;
  const ni = (((idx + semis) % 12) + 12) % 12;
  return (preferFlat ? FLAT : SHARP)[ni];
}
// simplifica um acorde para a tríade básica (maior/menor), preservando o baixo do slash
export function simplifyChord(tok) {
  const open = tok.startsWith("(") ? "(" : "", close = tok.endsWith(")") ? ")" : "";
  let core = tok.slice(open.length, tok.length - close.length);
  let main = core, bass = ""; const sl = core.indexOf("/");
  if (sl !== -1) { main = core.slice(0, sl); bass = core.slice(sl + 1); }
  const rm = main.match(/^([A-G][#b]?)(.*)$/); if (!rm) return tok;
  const s = rm[2];
  let q = "";
  if (/^(m|min)(?!aj)/.test(s)) q = "m";            // menor (m, m7, m9...) → m
  else if (/^(dim|°|º|ø)/.test(s)) q = "m";          // diminuto → menor (aproxima)
  // maj, maj7, 7, 6, 9, sus, add, aug, números → tríade maior (vazio)
  let out = open + rm[1] + q;
  if (bass) out += "/" + bass;                       // mantém o baixo para preservar a linha
  return out + close;
}
export function transposeToken(tok, semis) {
  if (!semis) return tok;
  const open = tok.startsWith("(") ? "(" : "", close = tok.endsWith(")") ? ")" : "";
  let core = tok.slice(open.length, tok.length - close.length);
  let main = core, bass = ""; const sl = core.indexOf("/");
  if (sl !== -1) { main = core.slice(0, sl); bass = core.slice(sl + 1); }
  const rm = main.match(/^([A-G][#b]?)(.*)$/); if (!rm) return tok;
  const newRoot = shiftNote(rm[1], semis, rm[1].includes("b"));
  let out = open + newRoot + rm[2];
  if (bass) { const bm = bass.match(/^([A-G][#b]?)(.*)$/); out += "/" + (bm ? shiftNote(bm[1], semis, bm[1].includes("b")) + bm[2] : bass); }
  return out + close;
}

/* ------------------------ diagramas de acorde --------------------- */
export function parseFretStr(s) { return s.split("").map((c) => (c === "x" || c === "X" ? -1 : parseInt(c, 10))); }
export const OPEN = {
  "C":"x32010","C7":"x32310","Cmaj7":"x32000",
  "D":"xx0232","Dm":"xx0231","D7":"xx0212","Dmaj7":"xx0222","Dsus4":"xx0233","Dsus2":"xx0230",
  "E":"022100","Em":"022000","E7":"020100","Em7":"022030","Emaj7":"021100",
  "F":"133211","Fmaj7":"xx3210",
  "G":"320003","G7":"320001","Gmaj7":"320002",
  "A":"x02220","Am":"x02210","A7":"x02020","Am7":"x02010","Amaj7":"x02120","Asus4":"x02230","Asus2":"x02200",
  "B7":"x21202","Bm":"x24432","B":"x24442",
};
export const E_SHAPE = { maj:[0,2,2,1,0,0], m:[0,2,2,0,0,0], "7":[0,2,0,1,0,0], m7:[0,2,0,0,0,0], maj7:[0,2,1,1,0,0], sus4:[0,2,2,2,0,0] };
export const A_SHAPE = { maj:[-1,0,2,2,2,0], m:[-1,0,2,2,1,0], "7":[-1,0,2,0,2,0], m7:[-1,0,2,0,1,0], maj7:[-1,0,2,1,2,0], sus4:[-1,0,2,2,3,0], sus2:[-1,0,2,2,0,0] };
export function normQuality(suffix) {
  const s = suffix.trim();
  if (s === "") return { q: "maj", approx: false };
  if (/^(maj7|7M|M7|maj9|maj)/.test(s)) return { q: "maj7", approx: !/^maj7|^7M|^M7/.test(s) };
  if (/^(m7|min7)/.test(s)) return { q: "m7", approx: false };
  if (/^sus2/.test(s)) return { q: "sus2", approx: false };
  if (/^sus/.test(s)) return { q: "sus4", approx: false };
  if (/^(m|min)(?!aj)/.test(s)) return { q: /7/.test(s) ? "m7" : "m", approx: !/^m$|^min$|^m7$|^min7$/.test(s) };
  if (/^7/.test(s)) return { q: "7", approx: false };
  return { q: "maj", approx: true };
}
export function parseChord(name) {
  const open = name.startsWith("(") ? 1 : 0;
  let core = name.slice(open).replace(/\)$/, ""); let bass = ""; const sl = core.indexOf("/");
  if (sl !== -1) { bass = core.slice(sl + 1); core = core.slice(0, sl); }
  const m = core.match(/^([A-G][#b]?)(.*)$/); if (!m) return null;
  return { root: m[1], suffix: m[2], bass };
}
export function chordDiagram(name) {
  const p = parseChord(name); if (!p) return null;
  const exact = p.root + p.suffix;
  if (OPEN[exact]) return { name, frets: parseFretStr(OPEN[exact]), approx: false };
  const rootI = NOTE_TO_I[p.root]; if (rootI == null) return null;
  const { q, approx } = normQuality(p.suffix);
  const fretE = (((rootI - 4) % 12) + 12) % 12, fretA = (((rootI - 9) % 12) + 12) % 12;
  let useA = fretA < fretE;
  let tmpl = useA ? A_SHAPE[q] : E_SHAPE[q];
  if (!tmpl) { useA = !useA; tmpl = useA ? A_SHAPE[q] : E_SHAPE[q]; }
  if (!tmpl) { useA = false; tmpl = E_SHAPE.maj; }
  const f = useA ? fretA : fretE;
  return { name, frets: tmpl.map((o) => (o < 0 ? -1 : f + o)), approx };
}
// várias formas (voicings) do mesmo acorde, para navegar com setas no pop-up
export function chordVariations(name) {
  const p = parseChord(name); if (!p) return [];
  const out = [];
  const exact = p.root + p.suffix;
  if (OPEN[exact]) out.push({ frets: parseFretStr(OPEN[exact]), approx: false });
  const rootI = NOTE_TO_I[p.root];
  if (rootI != null) {
    const { q, approx } = normQuality(p.suffix);
    const fretE = (((rootI - 4) % 12) + 12) % 12, fretA = (((rootI - 9) % 12) + 12) % 12;
    const eShape = E_SHAPE[q] || E_SHAPE.maj, aShape = A_SHAPE[q] || A_SHAPE.maj;
    const cands = [
      { f: fretA, t: aShape }, { f: fretE, t: eShape },
      { f: fretA + 12, t: aShape }, { f: fretE + 12, t: eShape },
    ].sort((x, y) => x.f - y.f);
    for (const c of cands) if (c.t && c.f <= 12) out.push({ frets: c.t.map((o) => (o < 0 ? -1 : c.f + o)), approx });
  }
  const seen = new Set(), uniq = [];
  for (const s of out) { const k = s.frets.join(","); if (!seen.has(k)) { seen.add(k); uniq.push(s); } }
  if (!uniq.length) { const d = chordDiagram(name); if (d) uniq.push({ frets: d.frets, approx: d.approx }); }
  return uniq;
}
// deduz o dedilhado (dedos 1–4) e a pestana a partir das casas
// pestana só quando há mais de 4 cordas presas (aí um dedo precisa barrar); senão usa dedos separados
export function computeFingering(frets) {
  const fingers = frets.map(() => 0);
  const pressed = frets.map((f, i) => ({ f, i })).filter((x) => x.f > 0);
  if (!pressed.length) return { fingers, barre: null };
  const minFret = Math.min(...pressed.map((x) => x.f));
  const atMin = pressed.filter((x) => x.f === minFret).map((x) => x.i);
  let barre = null;
  if (atMin.length >= 2 && pressed.length > 4) {
    barre = { fret: minFret, from: Math.min(...atMin), to: Math.max(...atMin) };
    frets.forEach((f, i) => { if (f === minFret && i >= barre.from && i <= barre.to) fingers[i] = 1; });
  }
  const rest = pressed.filter((x) => fingers[x.i] === 0).sort((a, b) => a.f - b.f || a.i - b.i);
  let next = barre ? 2 : 1;
  for (const x of rest) { fingers[x.i] = Math.min(4, next); next++; }
  return { fingers, barre };
}

/* ------------------------ modo jogo (helpers) --------------------- */
export const HIT_PRE = 0.6, HIT_POST = 0.6; // janela de acerto (s): antes/depois do tempo do acorde
export const TIME_TOKEN_RE = /^\[\d{1,2}:\d{2}(?:\.\d+)?\]$/;

// garante um espaço após cada marcador [mm:ss] (facilita tokenizar)
export function normalizeTimes(text) {
  return (text || "").replace(/(\[\d{1,2}:\d{2}(?:\.\d+)?\])(?=\S)/g, "$1 ");
}
// remove os marcadores de tempo para exibição limpa da cifra
export function stripTimes(text) {
  return (text || "").replace(/\[\d{1,2}:\d{2}(?:\.\d+)?\]\s?/g, "");
}
// classe de altura (0-11) da fundamental de um acorde
export function chordRootPC(chord) {
  const p = parseChord(chord); if (!p) return null;
  const i = NOTE_TO_I[p.root]; return i == null ? null : i;
}
// monta a timeline do jogo a partir dos marcadores [mm:ss] (ordem do documento)
export function buildChart(body, shift) {
  const text = normalizeTimes(body);
  const re = /\[(\d{1,2}):(\d{2}(?:\.\d+)?)\]\s*(\(?[A-G][#b]?[^\s\]]*)/g;
  const out = []; let m;
  while ((m = re.exec(text))) {
    const t = parseInt(m[1], 10) * 60 + parseFloat(m[2]);
    const shifted = transposeToken(m[3], shift);
    const pc = chordRootPC(shifted);
    if (pc == null) continue;
    out.push({ idx: out.length, t, chord: shifted, pc });
  }
  return out;
}
// nota final a partir da porcentagem de acertos
export function gradeFor(pct) {
  if (pct >= 90) return { letter: "A", label: "Lendário!", color: "#7BC47F" };
  if (pct >= 75) return { letter: "B", label: "Muito bom", color: "#79B7A6" };
  if (pct >= 50) return { letter: "C", label: "Precisa treinar o ritmo", color: "#F0A833" };
  return { letter: "D", label: "Bora ensaiar mais um pouco", color: "#E0683C" };
}
