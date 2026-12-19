// Testes da migração da biblioteca (posição → id próprio por música). Rodar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateLibrary, ensureSongIds, buildSongIndex, dropSongRefs, LIBRARY_VERSION } from "../src/lib/library.js";

// biblioteca no formato antigo (v1): referências por "albumId:posição"
const legacy = () => ({
  albums: [
    { id: "al_1", name: "Acústico", songs: [{ title: "Um", body: "C" }, { title: "Dois", body: "G" }, { title: "Três", body: "Am" }] },
    { id: "al_2", name: "Rock", songs: [{ title: "Quatro", body: "E" }] },
  ],
  favorites: ["al_1:2", "al_2:0"],
  settings: { "al_1:0": { transpose: 2 }, "al_2:0": { capo: 3, youtube: "https://youtu.be/x" } },
  setlists: [{ id: "set_1", name: "Show", parts: [[{ a: "al_1", i: 1 }, { a: "al_2", i: 0 }], [{ a: "al_1", i: 9 }]] }],
  sessions: [{ id: "ses_1", name: "Bar", songs: [{ albumId: "al_1", idx: 0, title: "Um", secs: 200 }] }],
});

test("migração dá id a toda música e mantém favoritos e ajustes válidos", () => {
  const lib = migrateLibrary(legacy());
  assert.equal(lib.v, LIBRARY_VERSION);
  const idx = buildSongIndex(lib);
  for (const al of lib.albums) for (const s of al.songs) assert.ok(s.id);
  // favoritos e ajustes antigos continuam apontando para as mesmas músicas
  assert.deepEqual(lib.favorites.map((k) => idx.get(k).song.title), ["Três", "Quatro"]);
  assert.equal(idx.get(Object.keys(lib.settings)[0]).song.title, "Um");
  assert.equal(lib.settings[lib.albums[1].songs[0].id].capo, 3);
});

test("migração converte setlists e descarta referências quebradas", () => {
  const lib = migrateLibrary(legacy());
  const idx = buildSongIndex(lib);
  const [p1, p2] = lib.setlists[0].parts;
  assert.deepEqual(p1.map((r) => idx.get(r.s).song.title), ["Dois", "Quatro"]);
  assert.deepEqual(p2, []);  // al_1:9 não existe
});

test("migração liga as sessões antigas às músicas", () => {
  const lib = migrateLibrary(legacy());
  const idx = buildSongIndex(lib);
  assert.equal(idx.get(lib.sessions[0].songs[0].sid).song.title, "Um");
});

test("migração é idempotente", () => {
  const once = migrateLibrary(legacy());
  const twice = migrateLibrary(JSON.parse(JSON.stringify(once)));
  assert.deepEqual(twice, once);
});

test("reordenar não muda favoritos nem ajustes", () => {
  const lib = migrateLibrary(legacy());
  const songs = lib.albums[0].songs.slice().reverse();
  const moved = { ...lib, albums: [{ ...lib.albums[0], songs }, lib.albums[1]] };
  const idx = buildSongIndex(moved);
  assert.deepEqual(moved.favorites.map((k) => idx.get(k).song.title), ["Três", "Quatro"]);
  assert.equal(idx.get(Object.keys(moved.settings)[0]).song.title, "Um");
});

test("apagar música limpa favorito, ajuste e setlist, e mantém sessões", () => {
  const lib = migrateLibrary(legacy());
  const quatro = lib.albums[1].songs[0].id;
  const out = dropSongRefs({ ...lib, albums: [lib.albums[0], { ...lib.albums[1], songs: [] }] }, [quatro]);
  assert.ok(!out.favorites.includes(quatro));
  assert.equal(out.settings[quatro], undefined);
  assert.equal(out.setlists[0].parts[0].length, 1);
  assert.equal(out.sessions.length, 1);
});

test("músicas novas ganham id ao salvar", () => {
  const lib = migrateLibrary(legacy());
  const withNew = { ...lib, albums: [...lib.albums, { id: "al_3", name: "Novo", songs: [{ title: "Cinco", body: "D" }] }] };
  const saved = ensureSongIds(withNew);
  assert.match(saved.albums[2].songs[0].id, /^s_/);
  assert.equal(ensureSongIds(saved), saved, "sem mudança devolve o mesmo objeto");
});

test("biblioteca vazia ou inválida não quebra", () => {
  assert.deepEqual(migrateLibrary(null).albums, []);
  assert.deepEqual(migrateLibrary({ albums: "x" }).albums, []);
});
