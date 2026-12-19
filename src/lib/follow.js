/* ------------------------------------------------------------------ */
/*  Rolagem inteligente: ouve o microfone e informa em que acorde da   */
/*  cifra a pessoa está.                                               */
/* ------------------------------------------------------------------ */
import { acquireMic, releaseMic } from "./mic.js";
import { chromaFromSignal, classify, ChordTracker, ANALYSIS_WINDOW } from "./chords.js";

const TICK_MS = 100;

// vocab/seq vêm de buildChordSequence. Callbacks: onPos(pos), onHear(label|null), onLevel(rms, gate).
// Devolve { stop, jump(pos), update({vocab, seq}) }.
export async function startFollower({ vocab, seq, startPos = -1, onPos, onHear, onLevel }) {
  const stream = await acquireMic();
  let ctx = null, timer = null, stopped = false;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    if (ctx.state === "suspended") await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = ANALYSIS_WINDOW; an.smoothingTimeConstant = 0;
    src.connect(an);                       // não liga ao alto-falante: sem microfonia
    const buf = new Float32Array(an.fftSize);
    let V = vocab;
    const tracker = new ChordTracker(seq.map((s) => s.id));
    tracker.exact = seq.map((s) => s.exact);
    tracker.jump(startPos);
    let floor = 0.004, lastHear = undefined;
    timer = setInterval(() => {
      if (stopped) return;
      an.getFloatTimeDomainData(buf);
      const { chroma, rms } = chromaFromSignal(buf, ctx.sampleRate);
      if (rms < floor * 3) floor = floor * 0.95 + rms * 0.05;     // aprende o ruído de fundo nos trechos quietos
      const gate = Math.max(0.01, floor * 3);
      const obs = rms >= gate && V.length ? classify(chroma, V) : null;
      const r = tracker.feed(obs);
      if (onLevel) onLevel(rms, gate);
      const hear = obs && obs.exact >= 0 && obs.score >= tracker.o.minScore && obs.margin >= tracker.o.minMargin ? V[obs.exact].label : null;
      if (onHear && hear !== lastHear) { lastHear = hear; onHear(hear); }
      if (r.moved && onPos) onPos(r.pos);
    }, TICK_MS);
    return {
      stop() {
        if (stopped) return; stopped = true;
        clearInterval(timer);
        try { src.disconnect(); } catch (e) {}
        try { ctx.close(); } catch (e) {}
        releaseMic();
      },
      jump(pos) { tracker.jump(pos); },
      update(next) { V = next.vocab; tracker.seq = next.seq.map((s) => s.id); tracker.exact = next.seq.map((s) => s.exact); },
      get pos() { return tracker.pos; },
    };
  } catch (e) {
    stopped = true; if (timer) clearInterval(timer);
    try { ctx && ctx.close(); } catch (e2) {}
    releaseMic();
    throw e;
  }
}
