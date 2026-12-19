import React from "react";
import { TIME_TOKEN_RE, simplifyChord, transposeToken } from "../lib/music.js";
import { CHORD_RE } from "../lib/parser.js";
import { C, K } from "../lib/theme.js";

/* ------------------ render de linha de acordes -------------------- */
export function renderChordLine(text, shift, onChordTap, simplify) {
  const parts = []; const re = /(\s+)|(\S+)/g; let m;
  while ((m = re.exec(text))) parts.push(m[1] !== undefined ? { g: m[1] } : { t: m[2] });
  const nodes = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.g !== undefined) { nodes.push(<span key={i}>{p.g}</span>); continue; }
    const tok = p.t; const isChord = CHORD_RE.test(tok);
    if (!isChord) { nodes.push(<span key={i}>{tok}</span>); continue; }
    let nt = tok;
    if (shift) nt = transposeToken(nt, shift);
    if (simplify) nt = simplifyChord(nt);
    const diff = tok.length - nt.length;
    if (diff !== 0 && i + 1 < parts.length && parts[i + 1].g !== undefined) {
      let g = parts[i + 1].g;
      if (diff > 0) g = g + " ".repeat(diff); else g = g.slice(0, Math.max(1, g.length + diff));
      parts[i + 1] = { g };
    }
    nodes.push(<span key={i} className="palco-chord" onClick={(e) => onChordTap(nt, e)}>{nt}</span>);
    if ((i + 1 >= parts.length || parts[i + 1].g === undefined) && diff > 0) nodes.push(<span key={i + "p"}>{" ".repeat(diff)}</span>);
  }
  return nodes;
}

/* ----- render de linha de acordes no Modo Jogo (com alvos) -------- */
export function renderGameChordLine(text, shift, ctr, statusArr, activeIdx, elsRef, onChordTap) {
  const parts = []; const re = /(\s+)|(\S+)/g; let m;
  while ((m = re.exec(text))) parts.push(m[1] !== undefined ? { g: m[1] } : { t: m[2] });
  const nodes = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.g !== undefined) { nodes.push(<span key={i}>{p.g}</span>); continue; }
    const tok = p.t;
    if (TIME_TOKEN_RE.test(tok)) {                 // marcador [mm:ss]: não exibe
      if (i + 1 < parts.length && parts[i + 1].g !== undefined) parts[i + 1] = { g: "" };
      ctr.pending = true;
      continue;
    }
    const isChord = CHORD_RE.test(tok);
    if (ctr.pending) {
      ctr.pending = false;
      if (isChord) {                                // este acorde é um alvo do jogo
        const evIdx = ctr.n++;
        const disp = transposeToken(tok, shift);
        const st = statusArr[evIdx];
        const color = st === "hit" ? C.green : st === "miss" ? C.red : evIdx === activeIdx ? C.amber : C.amberDeep;
        const cls = "palco-chord palco-ev" + (evIdx === activeIdx ? " palco-ev-active" : "") + (st === "hit" ? " palco-ev-hit" : st === "miss" ? " palco-ev-miss" : "");
        nodes.push(<span key={i} ref={(el) => { elsRef.current[evIdx] = el; }} className={cls} style={{ color, fontWeight: 700 }} onClick={(e) => onChordTap(disp, e)}>{disp}</span>);
        continue;
      }
    }
    if (isChord) {
      const disp = transposeToken(tok, shift);
      nodes.push(<span key={i} className="palco-chord" style={{ color: K.chord, fontWeight: 700 }} onClick={(e) => onChordTap(disp, e)}>{disp}</span>);
    } else {
      nodes.push(<span key={i}>{tok}</span>);
    }
  }
  return nodes;
}

/* ----- render de linha de letra no Modo Karaokê (palavra a palavra) - */
export function renderKaraokeLyric(text, words, time, li, activeKey) {
  const parts = []; const re = /(\s+)|(\S+)/g; let m;
  while ((m = re.exec(text))) parts.push(m[1] !== undefined ? { g: m[1] } : { t: m[2] });
  const nodes = []; let wi = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.g !== undefined) { nodes.push(<span key={i}>{p.g}</span>); continue; }
    const w = words && words[wi];
    const sung = w && time >= w.t;
    const cur = activeKey === li + ":" + wi;
    nodes.push(
      <span key={i} style={{ color: sung && !cur ? K.chord : K.lyric, fontWeight: cur ? 700 : 400, background: cur ? "rgba(240,168,51,.22)" : "transparent", borderRadius: 4, transition: "color .12s, background .12s" }}>{p.t}</span>
    );
    wi++;
  }
  return nodes;
}
