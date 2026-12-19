// Testes do importador de cifras. Rodar: npm test
// Os textos abaixo são inventados para o teste (sem conteúdo com direitos autorais);
// só imitam a ESTRUTURA do que se cola do Ultimate Guitar e do CifraClub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSongs, parseSimple, isCifraClub, ugTitle, classifyLine, isChordLine, normalizeTitle } from "../src/lib/parser.js";
import { transposeToken, simplifyChord, chordDiagram } from "../src/lib/music.js";
import { SAMPLE } from "../src/lib/sample.js";

test("formato manual: Título: e --- separam músicas", () => {
  const songs = parseSongs("Título: Primeira\nC  G\nLá vem o sol\n---\nTítulo: Segunda\nAm  F\nA lua vem depois");
  assert.equal(songs.length, 2);
  assert.deepEqual(songs.map((s) => s.title), ["Primeira", "Segunda"]);
  assert.equal(songs[0].body, "C  G\nLá vem o sol");
});

test("exemplo embutido do app vira 3 músicas", () => {
  const songs = parseSongs(SAMPLE);
  assert.equal(songs.length, 3);
  assert.equal(songs[0].title, "Boas-vindas (Demo)");
  assert.ok(songs.every((s) => s.body.trim().length > 0));
});

test("sem cabeçalho: a primeira linha vira o título", () => {
  const [s] = parseSimple("Minha Canção\nG  D\nCantando aqui");
  assert.equal(s.title, "Minha Canção");
  assert.equal(s.body, "G  D\nCantando aqui");
});

test("texto vazio não gera música", () => {
  assert.deepEqual(parseSongs(""), []);
  assert.deepEqual(parseSongs("\n\n  \n"), []);
});

test("CifraClub: detecta a página, usa o título da navegação e corta o rodapé", () => {
  const page = [
    "Cifra Club",
    "Página inicial ► Rock ► Banda Inventada ► Canção de Teste",
    "Tom: G",
    "[Intro] G  D  Em  C",
    "",
    "[Primeira Parte]",
    "G          D",
    "  Andando pela rua",
    "Em         C",
    "  Sem saber pra onde",
    "",
    "Composição de Fulano de Tal",
    "Ver todos os comentários",
  ].join("\n");
  assert.equal(isCifraClub(page), true);
  const songs = parseSongs(page);
  assert.equal(songs.length, 1);
  assert.equal(songs[0].title, "Canção de Teste");
  assert.match(songs[0].body, /^Tom: G/);
  assert.match(songs[0].body, /\[Primeira Parte\]/);
  assert.doesNotMatch(songs[0].body, /Composição|comentários/);
});

test("Ultimate Guitar (página única): título do cabeçalho e lixo removido", () => {
  const page = [
    "Search",
    "Test Song Chords by Made Up Band",
    "1,234 views, added to favorites 56 times",
    "Tuning: E A D G B E",
    "[Verse]",
    "C           G",
    "Walking on a made up line",
    "Please rate this tab",
  ].join("\n");
  assert.equal(ugTitle(page), "Test Song");
  const [s] = parseSongs(page);
  assert.equal(s.title, "Test Song");
  assert.match(s.body, /^\[Verse\]/);
  assert.doesNotMatch(s.body, /views|rate this tab|Search/);
});

test("Ultimate Guitar (várias músicas com Tuning: Eb) separa por música", () => {
  const text = [
    "Título: Primeira Inventada",
    "Tuning: Eb Ab Db Gb Bb Eb",
    "[Verse]",
    "C  G",
    "Uma linha",
    "",
    "Título: Segunda Inventada",
    "Tuning: Eb Ab Db Gb Bb Eb",
    "[Chorus]",
    "Am  F",
    "Outra linha",
  ].join("\n");
  const songs = parseSongs(text);
  assert.deepEqual(songs.map((s) => s.title), ["Primeira Inventada", "Segunda Inventada"]);
  assert.match(songs[1].body, /Outra linha/);
});

test("classifica linhas de acorde, seção e letra", () => {
  assert.equal(isChordLine("C   G   Am   F"), true);
  assert.equal(isChordLine("F#m7  Bb/D  C7M  Dsus4"), true);
  assert.equal(classifyLine("A noite inteira pra cantar"), "lyric");
  assert.equal(classifyLine("[Refrão]"), "section");
  assert.equal(classifyLine("C  G"), "chord");
});

test("transpõe acordes", () => {
  assert.equal(transposeToken("C", 2), "D");
  assert.equal(transposeToken("Am7", 3), "Cm7");
  assert.equal(transposeToken("G/B", 2), "A/C#");
  assert.equal(transposeToken("E", -1).replace("D#", "Eb"), "Eb");
});

test("simplifica acordes e acha diagrama dos básicos", () => {
  assert.equal(simplifyChord("Cmaj7"), "C");
  assert.ok(chordDiagram("G"), "G deve ter diagrama");
  assert.ok(chordDiagram("Am"), "Am deve ter diagrama");
});

test("normaliza títulos em CAIXA ALTA ou caixa baixa", () => {
  assert.equal(normalizeTitle("MINHA MUSICA"), "Minha Musica");
  assert.equal(normalizeTitle("minha_musica"), "Minha Musica");
  assert.equal(normalizeTitle("Já Tem Maiúsculas"), "Já Tem Maiúsculas");
});
