/* ------------------------------------------------------------------ */
/*  Layout da cifra: tamanho de fonte e quebra de linha                */
/*                                                                     */
/*  A cifra usa fonte monoespaçada (cada caractere ocupa 0,6 do corpo  */
/*  da fonte). Com isso dá para calcular, sem medir nada no DOM:       */
/*   1. a maior fonte em que a linha mais larga cabe na tela;          */
/*   2. onde quebrar linhas longas, mantendo cada acorde sobre a       */
/*      mesma sílaba.                                                  */
/* ------------------------------------------------------------------ */

export const MONO_W = 0.6;       // largura de um caractere / tamanho da fonte
export const MIN_FIT = 13;       // abaixo disso o app quebra linhas em vez de encolher
export const MAX_FIT = 30;
export const MIN_FONT = 10;
export const MAX_FONT = 48;
export const MIN_SCALE = 0.6;
export const MAX_SCALE = 2.2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// colunas que cabem na largura útil com a fonte dada
export function colsFor(width, fontSize) {
  if (!(width > 0) || !(fontSize > 0)) return 80;
  return Math.max(8, Math.floor(width / (fontSize * MONO_W + 0.001)));
}

// maior fonte (inteira) em que `maxChars` colunas cabem em `width`
export function fitFontSize(width, maxChars, min = MIN_FIT) {
  if (!(width > 0) || !(maxChars > 0)) return 16;
  return clamp(Math.floor(width / (maxChars * MONO_W)), min, MAX_FIT);
}

// fonte final = ajuste automático × ajuste fino do usuário
export function finalFontSize(fit, scale) {
  return clamp(Math.round(fit * clamp(scale || 1, MIN_SCALE, MAX_SCALE)), MIN_FONT, MAX_FONT);
}

const isSpace = (c) => c === undefined || c === " " || c === "\t";
const lead = (s) => s.length - s.trimStart().length;

// um ponto de corte b (corta antes do índice b) é válido se não parte um acorde ao meio
function chordOk(chord, b) { return !(chord[b - 1] && !isSpace(chord[b - 1]) && chord[b] && !isSpace(chord[b])); }

// quebra um par acorde/letra em pedaços de no máximo `cols` colunas
export function wrapPair(chord, lyric, cols) {
  const total = Math.max(chord.length, lyric.length);
  if (total <= cols) return [{ chord, lyric }];
  const out = []; let start = 0;
  while (total - start > cols) {
    const hi = start + cols, lo = start + Math.max(1, Math.floor(cols / 2));
    let b = -1;
    // 1) prefere cortar num espaço da letra (ou da linha de acordes, se não há letra)
    for (let k = hi; k >= lo; k--) {
      const wordGap = lyric ? (isSpace(lyric[k]) || isSpace(lyric[k - 1])) : (isSpace(chord[k]) || isSpace(chord[k - 1]));
      if (wordGap && chordOk(chord, k)) { b = k; break; }
    }
    // 2) senão, qualquer ponto que não parta um acorde
    if (b < 0) for (let k = hi; k > start; k--) if (chordOk(chord, k)) { b = k; break; }
    if (b < 0) b = hi;
    out.push({ chord: chord.slice(start, b), lyric: lyric.slice(start, b) });
    start = b;
    // tira o recuo comum para a próxima linha não começar com espaços sobrando
    const c = chord.slice(start), l = lyric.slice(start);
    const sk = Math.min(c ? lead(c) : Infinity, l ? lead(l) : Infinity);
    if (Number.isFinite(sk) && sk > 0) start += sk;
  }
  if (start < total) out.push({ chord: chord.slice(start), lyric: lyric.slice(start) });
  return out.map((p) => ({ chord: p.chord.replace(/\s+$/, ""), lyric: p.lyric.replace(/\s+$/, "") }));
}

// quebra linha de texto simples (seção, letra sem acordes) em palavras
export function wrapText(text, cols) {
  if (text.length <= cols) return [text];
  return wrapPair("", text, cols).map((p) => p.lyric);
}

// Recebe as linhas da cifra ({key, kind, text, raw, tab}) e devolve as linhas já
// quebradas para `cols` colunas. Acorde seguido de letra forma um par.
export function wrapLines(lines, cols) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const nxt = lines[i + 1];
    if (ln.tab) { out.push(ln); continue; }
    const isPair = ln.kind === "chord" && nxt && nxt.kind === "lyric" && !nxt.tab;
    const len = isPair ? Math.max(ln.text.length, nxt.text.length) : ln.text.length;
    if (len <= cols || ln.kind === "blank") { out.push(ln); if (isPair) { out.push(nxt); i++; } continue; }
    if (isPair) {
      const parts = wrapPair(ln.text, nxt.text, cols);
      parts.forEach((p, n) => {
        if (p.chord.trim()) out.push({ ...ln, ok: ln.key, key: n ? `${ln.key}.${n}` : ln.key, text: p.chord, raw: p.chord });
        out.push({ ...nxt, ok: nxt.key, key: n ? `${nxt.key}.${n}` : nxt.key, text: p.lyric, raw: p.lyric });
      });
      i++;
    } else {
      wrapText(ln.text, cols).forEach((t, n) => out.push({ ...ln, ok: ln.key, key: n ? `${ln.key}.${n}` : ln.key, text: t, raw: t }));
    }
  }
  return out;
}

// largura (em colunas) da linha mais larga que ainda deve caber sem quebrar
export function widestLine(lines) {
  let m = 1;
  for (const ln of lines) if (!ln.tab && ln.text.length > m) m = ln.text.length;
  return m;
}
