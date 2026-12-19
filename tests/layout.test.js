// Testes do layout da cifra (fonte automática e quebra de linha). Rodar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { colsFor, fitFontSize, finalFontSize, wrapPair, wrapLines, widestLine, MIN_FIT, MAX_FIT } from "../src/lib/layout.js";

test("fonte automática: a linha mais larga cabe na largura", () => {
  const fs = fitFontSize(338, 36);            // celular de 390 px, linha de 36 colunas
  assert.ok(36 * fs * 0.6 <= 338, "não pode passar da largura");
  assert.ok(36 * (fs + 1) * 0.6 > 338, "e deve ser a maior possível");
});

test("fonte automática respeita o mínimo e o máximo", () => {
  assert.equal(fitFontSize(338, 120), MIN_FIT);   // linha enorme: não encolhe além do mínimo
  assert.equal(fitFontSize(900, 10), MAX_FIT);    // linha curta: não cresce sem limite
});

test("ajuste fino multiplica o automático", () => {
  assert.equal(finalFontSize(16, 1), 16);
  assert.equal(finalFontSize(16, 1.5), 24);
  assert.equal(finalFontSize(16, 0.1), 10);
});

test("linha que cabe não é quebrada", () => {
  assert.deepEqual(wrapPair("C   G", "Boa noite", 30), [{ chord: "C   G", lyric: "Boa noite" }]);
});

test("quebra mantém cada acorde sobre a mesma sílaba", () => {
  const chord = "C" + " ".repeat(12) + "G" + " ".repeat(11) + "Am";
  const lyric = "Andando pela rua sem saber pra onde";
  // letra que fica embaixo de cada acorde no original
  const under = (c, l) => [...c.matchAll(/\S+/g)].map((m) => `${m[0]}:${l[m.index]}`);
  const original = under(chord, lyric);
  assert.deepEqual(original, ["C:A", "G:r", "Am:r"]);
  const parts = wrapPair(chord, lyric, 20);
  assert.ok(parts.length >= 2);
  for (const p of parts) assert.ok(Math.max(p.chord.length, p.lyric.length) <= 20, JSON.stringify(p));
  // depois de quebrar, cada acorde continua sobre a mesma letra
  assert.deepEqual(parts.flatMap((p) => under(p.chord, p.lyric)), original);
  // nenhuma palavra perdida
  assert.equal(parts.map((p) => p.lyric.trim()).join(" ").replace(/\s+/g, " "), lyric);
});

test("linha só de acordes quebra entre acordes", () => {
  const parts = wrapPair("C  G  Am  F  C  G  Am  F  Dm  Bb", "", 14);
  for (const p of parts) assert.ok(p.chord.length <= 14, p.chord);
  assert.equal(parts.map((p) => p.chord).join(" ").split(/\s+/).join(" "), "C G Am F C G Am F Dm Bb");
});

test("palavra maior que a linha é cortada à força, sem loop infinito", () => {
  const parts = wrapPair("", "Supercalifragilisticoexpialidoso", 10);
  assert.ok(parts.length >= 3);
  assert.equal(parts.map((p) => p.lyric).join(""), "Supercalifragilisticoexpialidoso");
});

test("wrapLines expande pares acorde+letra e preserva linhas curtas e tablatura", () => {
  const L = (key, kind, text, extra = {}) => ({ key, kind, text, raw: text, tab: false, ...extra });
  const lines = [
    L(0, "section", "[Verso]"),
    L(1, "chord", "C           G            Am"),
    L(2, "lyric", "Andando pela rua sem saber pra onde"),
    L(3, "blank", ""),
    L(4, "lyric", "e|-----0-----1-----|", { tab: true }),
  ];
  const out = wrapLines(lines, 20);
  assert.ok(out.length > lines.length, "o par longo virou várias linhas");
  assert.equal(out[0].text, "[Verso]");
  assert.equal(out[out.length - 1].text, "e|-----0-----1-----|");
  for (const ln of out.filter((l) => !l.tab && l.kind !== "section")) assert.ok(ln.text.length <= 20, ln.text);
  // chaves únicas (usadas como key do React)
  assert.equal(new Set(out.map((l) => String(l.key))).size, out.length);
});

test("colunas e linha mais larga", () => {
  assert.equal(colsFor(338, 16), Math.floor(338 / 9.6001));
  assert.equal(widestLine([{ text: "abc" }, { text: "abcdef" }, { text: "x".repeat(99), tab: true }]), 6);
});
