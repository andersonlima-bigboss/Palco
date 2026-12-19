import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAcervo, mergeAcervo, acervoHash, isAcervo, countSongs } from "../src/lib/band.js";

const owner = {
  v: 2,
  albums: [{ id: "al_1", name: "Acústico", songs: [{ id: "s1", title: "Música A", body: "C G\nletra" }] },
           { id: "al_x", name: "Da banda antiga", shared: true, songs: [] }],
  favorites: ["s1"], settings: { s1: { transpose: 2 } }, sessions: [{ id: "ses_1" }],
  setlists: [{ id: "set_1", name: "Bar", parts: [[{ s: "s1" }], []] }],
};

test("acervo leva só álbuns e setlists do dono, nada pessoal", () => {
  const a = buildAcervo(owner, "Anderson", 123);
  assert.ok(isAcervo(a));
  assert.equal(a.by, "Anderson"); assert.equal(a.publishedAt, 123);
  assert.deepEqual(a.albums.map((x) => x.id), ["al_1"]);
  assert.equal(a.albums[0].shared, undefined);
  assert.equal(a.favorites, undefined); assert.equal(a.settings, undefined); assert.equal(a.sessions, undefined);
  assert.equal(countSongs(a), 1);
});

test("integrante recebe o acervo e mantém o que é dele", () => {
  const member = {
    v: 2, albums: [{ id: "al_meu", name: "Meus estudos", songs: [] }, { id: "al_velho", shared: true, songs: [] }],
    favorites: ["s1"], settings: { s1: { capo: 3 } }, sessions: [], setlists: [{ id: "set_meu", name: "Treino", parts: [[], []] }],
  };
  const m = mergeAcervo(member, buildAcervo(owner, "A", 1));
  assert.deepEqual(m.albums.map((x) => x.id), ["al_1", "al_meu"]); // antigo compartilhado some, o dele fica
  assert.equal(m.albums[0].shared, true);
  assert.deepEqual(m.setlists.map((x) => x.id), ["set_1", "set_meu"]);
  assert.deepEqual(m.favorites, ["s1"]); assert.deepEqual(m.settings, { s1: { capo: 3 } });
});

test("atualizar duas vezes não duplica", () => {
  const ac = buildAcervo(owner, "A", 1);
  const once = mergeAcervo({ albums: [], setlists: [] }, ac);
  const twice = mergeAcervo(once, ac);
  assert.equal(twice.albums.length, 1); assert.equal(twice.setlists.length, 1);
});

test("arquivo inválido é recusado", () => {
  assert.throws(() => mergeAcervo({ albums: [] }, { albums: [] }), /não é um acervo/);
});

test("hash muda com o conteúdo, não com favoritos", () => {
  const h1 = acervoHash(owner);
  assert.equal(acervoHash({ ...owner, favorites: [] }), h1);
  assert.notEqual(acervoHash({ ...owner, albums: [{ ...owner.albums[0], name: "Outro" }] }), h1);
});
