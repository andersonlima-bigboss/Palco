// Testes do reconhecimento de acordes com áudio SINTETIZADO (sem gravações reais).
// Rodar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromaFromSignal, chordTemplate, buildChordSequence, classify, ChordTracker, ANALYSIS_WINDOW } from "../src/lib/chords.js";

/* ---- sintetizador: violão simplificado (harmônicos com decaimento + chiado) ---- */
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
function voicing(token) {
  const t = chordTemplate(token);
  const base = 40 + ((t.root - 4 + 12) % 12);               // raiz entre E2 e D#3
  const pcs = [...t.w.keys()].filter((i) => t.w[i] > 0.25);
  const notes = new Set([base, base + 7, base + 12]);
  for (const pc of pcs) { let m = base; while (((m % 12) + 12) % 12 !== pc || m <= base) m++; notes.add(m); if (t.w[pc] > 0.8 && m + 12 < 80) notes.add(m + 12); }
  return [...notes];
}
function synth(token, sr, dur, amp = 0.25) {
  const n = Math.round(dur * sr), out = new Float32Array(n), notes = voicing(token);
  notes.forEach((m, idx) => {
    const f0 = 440 * Math.pow(2, (m - 69) / 12), t0 = Math.round(idx * 0.004 * sr);   // arpejo leve
    for (let i = t0; i < n; i++) {
      const t = (i - t0) / sr; let v = 0;
      for (let h = 1; h <= 8; h++) { if (f0 * h > sr / 2.2) break; v += (Math.sin(2 * Math.PI * f0 * h * t) / Math.pow(h, 1.15)) * Math.exp(-t * (1.2 + 0.5 * h)); }
      out[i] += (v * amp) / Math.sqrt(notes.length);
    }
  });
  for (let i = 0; i < n; i++) out[i] += rnd() * 0.01;
  return out;
}
const silence = (sr, dur) => { const o = new Float32Array(Math.round(dur * sr)); for (let i = 0; i < o.length; i++) o[i] = rnd() * 0.004; return o; };
const concat = (parts) => { const o = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };

// roda o pipeline completo: áudio → chroma → classificação → tracker, um quadro a cada 100 ms
function follow(audio, sr, vocab, tracker) {
  const hop = Math.round(sr * 0.1), trace = [];
  for (let end = ANALYSIS_WINDOW; end <= audio.length; end += hop) {
    const { chroma, rms } = chromaFromSignal(audio.subarray(end - ANALYSIS_WINDOW, end), sr);
    const obs = rms < 0.012 ? null : classify(chroma, vocab);
    const r = tracker.feed(obs);
    trace.push({ t: end / sr, pos: r.pos });
  }
  return trace;
}
const lines = (...chordLines) => chordLines.map((text, i) => ({ key: i, kind: "chord", text, tab: false }));

test("cada acorde do vocabulário é reconhecido (44,1 kHz e 48 kHz)", () => {
  const { vocab } = buildChordSequence(lines("C  G  Am  F  Dm  Em  A  E  D  Bm  G7  Cmaj7"), 0);
  for (const sr of [44100, 48000]) {
    let ok = 0; const wrong = [];
    for (const v of vocab) {
      const a = synth(v.label, sr, 0.5);
      const { chroma } = chromaFromSignal(a.subarray(Math.round(0.1 * sr), Math.round(0.1 * sr) + ANALYSIS_WINDOW), sr);
      const r = classify(chroma, vocab);
      if (r.exact === v.id) ok++; else wrong.push(`${v.label}→${vocab[r.exact] && vocab[r.exact].label}`);
    }
    assert.ok(ok >= vocab.length - 1, `${sr} Hz: acertou ${ok}/${vocab.length}; erros: ${wrong.join(", ")}`);
  }
});

test("com o vocabulário só da música (6 acordes), acerta todos", () => {
  const { vocab } = buildChordSequence(lines("C  G  Am  F  Dm  Em"), 0);
  for (const v of vocab) {
    const a = synth(v.label, 44100, 0.5);
    const { chroma } = chromaFromSignal(a.subarray(4410, 4410 + ANALYSIS_WINDOW), 44100);
    assert.equal(classify(chroma, vocab).id, v.id, v.label);
  }
});

test("silêncio e chiado não viram acorde", () => {
  const { vocab } = buildChordSequence(lines("C  G  Am  F"), 0);
  const { chroma, rms } = chromaFromSignal(silence(44100, 0.5), 44100);
  assert.ok(rms < 0.012);
  const r = classify(chroma, vocab);
  assert.ok(r.score < 0.70 || rms < 0.012);
});

test("acompanha a música: espera na introdução e anda quando ouve os acordes", () => {
  const sr = 44100;
  const { vocab, seq } = buildChordSequence(lines("C  G  Am  F", "C  G  F  C"), 0);
  const tracker = new ChordTracker(seq.map((s) => s.id));
  const audio = concat([silence(sr, 1.5), ...seq.map((s) => synth(s.label, sr, 0.7))]);
  const trace = follow(audio, sr, vocab, tracker);
  // durante o silêncio inicial a posição fica em -1
  assert.ok(trace.filter((x) => x.t < 1.5).every((x) => x.pos === -1), "não pode andar no silêncio");
  assert.equal(trace[trace.length - 1].pos, seq.length - 1, "chegou ao fim");
  // nunca volta
  for (let i = 1; i < trace.length; i++) assert.ok(trace[i].pos >= trace[i - 1].pos);
});

test("segue a música transposta (+2 semitons)", () => {
  const sr = 44100;
  const orig = buildChordSequence(lines("C  G  Am  F"), 0);
  const up = buildChordSequence(lines("C  G  Am  F"), 2);        // som: D A Bm G
  assert.deepEqual(up.seq.map((s) => s.label), ["D", "A", "Bm", "G"]);
  const tracker = new ChordTracker(up.seq.map((s) => s.id));
  const audio = concat([silence(sr, 0.5), ...up.seq.map((s) => synth(s.label, sr, 0.7))]);
  const trace = follow(audio, sr, up.vocab, tracker);
  assert.equal(trace[trace.length - 1].pos, 3);
  assert.equal(orig.seq.length, 4);
});

test("se a pessoa pula um acorde, reencontra o ponto", () => {
  const sr = 44100;
  const { vocab, seq } = buildChordSequence(lines("C  G  Am  F", "C  G  Am  F"), 0);
  const tracker = new ChordTracker(seq.map((s) => s.id));
  const played = ["C", "G", "F", "C", "G", "Am", "F"];           // pulou o Am da primeira volta
  const audio = concat([silence(sr, 0.4), ...played.map((l) => synth(l, sr, 0.7))]);
  const trace = follow(audio, sr, vocab, tracker);
  assert.equal(trace[trace.length - 1].pos, 7, "terminou no último acorde");
});

test("acorde que não está na cifra não move a posição", () => {
  const sr = 44100;
  const { vocab, seq } = buildChordSequence(lines("C  G  Am  F"), 0);
  const tracker = new ChordTracker(seq.map((s) => s.id));
  const audio = concat([silence(sr, 0.3), synth("C", sr, 0.7), synth("G", sr, 0.7), synth("B", sr, 1.2), synth("Eb", sr, 1.2)]);
  const trace = follow(audio, sr, vocab, tracker);
  assert.equal(trace[trace.length - 1].pos, 1, "ficou no G");
});

test("jump e reset reposicionam o tracker", () => {
  const t = new ChordTracker([0, 1, 2, 3]);
  t.jump(2); assert.equal(t.pos, 2);
  t.jump(99); assert.equal(t.pos, 3);
  t.reset(); assert.equal(t.pos, -1);
});

test("buildChordSequence ignora tablatura e texto, e conta acordes repetidos", () => {
  const ls = [
    { key: 0, kind: "chord", text: "[Intro] C  G  Am", tab: false },
    { key: 1, kind: "lyric", text: "uma letra qualquer", tab: false },
    { key: 2, kind: "chord", text: "C  G", tab: true },
    { key: 3, kind: "chord", text: "F  C/E  G7", tab: false },
  ];
  const { vocab, seq } = buildChordSequence(ls, 0);
  assert.deepEqual(seq.map((s) => s.label), ["C", "G", "Am", "F", "C/E", "G7"]);
  assert.equal(vocab.length, 6);
});

test("família do acorde: sus, 7, 9 e baixo invertido viram o mesmo acorde", async () => {
  const { chordFamily } = await import("../src/lib/chords.js");
  assert.equal(chordFamily("Asus2"), "A");
  assert.equal(chordFamily("A7/C#"), "A");
  assert.equal(chordFamily("G#sus4"), "G#");
  assert.equal(chordFamily("Abm7"), "G#m");
  assert.equal(chordFamily("F#m11/E"), "F#m");
  assert.equal(chordFamily("Bdim"), "Bdim");
});

test("não pula linhas quando um acorde parecido aparece mais à frente", () => {
  const sr = 44100;
  // como na cifra real: Asus2 e A, G#sus4 e G# soam quase igual
  const { vocab, seq } = buildChordSequence(lines("C#m7  E", "Asus2  G#sus4  G#", "A  E", "A  G#sus4  G#"), 0);
  const tracker = new ChordTracker(seq.map((s) => s.id));
  const played = ["C#m7", "E", "Asus2", "G#sus4", "G#", "A", "E"];
  const audio = concat([silence(sr, 0.4), ...played.map((l) => synth(l, sr, 0.8))]);
  const trace = follow(audio, sr, vocab, tracker);
  const labels = seq.map((s) => s.label);
  // ao tocar Asus2 fica no Asus2 (índice 2), não salta para o A da linha seguinte (índice 5)
  const atAsus = trace.filter((x) => x.t > 0.4 + 0.8 * 2 + 0.4 && x.t < 0.4 + 0.8 * 3).map((x) => x.pos);
  assert.ok(atAsus.every((p) => p <= 2), `pulou para ${labels[Math.max(...atAsus)]}`);
  assert.equal(labels[trace[trace.length - 1].pos], "E", "terminou no E da 3ª linha");
  assert.equal(trace[trace.length - 1].pos, 6);
});

test("um acorde rápido fora da ordem não faz pular; só se o som se mantiver", () => {
  const t = new ChordTracker([0, 1, 2, 3, 2, 4]);
  const obs = (id) => ({ id, score: 0.9, margin: 0.2 });
  for (let i = 0; i < 3; i++) t.feed(obs(0));
  for (let i = 0; i < 3; i++) t.feed(obs(1));
  assert.equal(t.pos, 1);
  for (let i = 0; i < 3; i++) t.feed(obs(3));          // 3 está 2 à frente: ainda não pula
  assert.equal(t.pos, 1);
  for (let i = 0; i < 4; i++) t.feed(obs(3));          // manteve: agora pula
  assert.equal(t.pos, 3);
});

test("um quadro com ruído no meio não zera a contagem", () => {
  const tr = new ChordTracker([0, 1, 2]);
  const ob = (id) => ({ id, exact: -1, score: 0.9, margin: 0.2 });
  tr.feed(ob(0)); tr.feed(ob(0)); tr.feed(ob(0));
  assert.equal(tr.pos, 0);
  tr.feed(ob(1)); tr.feed(null); tr.feed(ob(1)); tr.feed(ob(1));   // ruído no meio do G
  assert.equal(tr.pos, 1, "o G vale mesmo com um quadro ruim no meio");
});

test("quase empate: o próximo acorde esperado vence", () => {
  const tr = new ChordTracker([0, 1, 2]);
  tr.feed({ id: 0, exact: -1, score: 0.9, margin: 0.2 }); tr.feed({ id: 0, exact: -1, score: 0.9, margin: 0.2 }); tr.feed({ id: 0, exact: -1, score: 0.9, margin: 0.2 });
  // ouve 3 por pouco, mas o G (o esperado) está colado
  const tie = () => ({ id: 3, exact: -1, score: 0.80, margin: 0.01, fam: new Map([[3, 0.80], [1, 0.79], [0, 0.5]]) });
  tr.feed(tie()); tr.feed(tie()); tr.feed(tie());
  assert.equal(tr.pos, 1);
  // mas um acorde longe do esperado não ganha empate
  const far = () => ({ id: 3, exact: -1, score: 0.80, margin: 0.01, fam: new Map([[3, 0.80], [2, 0.70]]) });
  tr.feed(far()); tr.feed(far()); tr.feed(far());
  assert.equal(tr.pos, 1);
});
