/* ------------------------------------------------------------------ */
/*  Biblioteca: formato dos dados e migração                           */
/*                                                                     */
/*  Cada música tem um identificador próprio (song.id). Favoritos,     */
/*  ajustes (tom/capo/velocidade/YouTube), setlists e sessões apontam  */
/*  para esse id, não para a posição da música no álbum. Assim         */
/*  reordenar ou apagar músicas não desloca nada.                      */
/*                                                                     */
/*  Dados antigos (v1) usavam a chave "albumId:posição". Na migração,  */
/*  cada música sem id recebe exatamente essa chave como id, então     */
/*  favoritos e ajustes antigos continuam válidos sem conversão; só    */
/*  setlists ({a, i}) e sessões ({albumId, idx}) são convertidos.      */
/* ------------------------------------------------------------------ */

export const LIBRARY_VERSION = 2;

export const emptyLibrary = () => ({ v: LIBRARY_VERSION, albums: [], favorites: [], settings: {}, sessions: [], setlists: [] });

export function newSongId() {
  return "s_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

const legacyId = (albumId, idx) => `${albumId}:${idx}`;

// garante id em toda música (devolve a mesma referência se nada mudou)
export function ensureSongIds(lib) {
  let changed = false;
  const albums = (lib.albums || []).map((al) => {
    if (!Array.isArray(al.songs) || al.songs.every((s) => s && s.id)) return al;
    changed = true;
    return { ...al, songs: al.songs.map((s) => (s && s.id ? s : { ...s, id: newSongId() })) };
  });
  return changed ? { ...lib, albums } : lib;
}

// converte qualquer biblioteca (v1, v2, backup antigo) para o formato atual
export function migrateLibrary(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const legacy = (src.v || 1) < 2;
  const albums = (Array.isArray(src.albums) ? src.albums : []).filter((a) => a && a.id).map((al) => ({
    ...al,
    songs: (Array.isArray(al.songs) ? al.songs : []).map((s, i) => (s && s.id ? s : { ...s, id: legacy ? legacyId(al.id, i) : newSongId() })),
  }));
  // posição → id, para converter referências antigas
  const byPos = new Map();
  for (const al of albums) al.songs.forEach((s, i) => byPos.set(legacyId(al.id, i), s.id));
  const refToId = (a, i) => byPos.get(legacyId(a, i)) || null;

  const setlists = (Array.isArray(src.setlists) ? src.setlists : []).map((sl) => ({
    ...sl,
    parts: [0, 1].map((pi) => ((sl.parts && sl.parts[pi]) || [])
      .map((r) => (r && r.s ? { s: r.s } : r && r.a != null ? { s: refToId(r.a, r.i) } : null))
      .filter((r) => r && r.s)),
  }));
  const sessions = (Array.isArray(src.sessions) ? src.sessions : []).map((ses) => ({
    ...ses,
    songs: (ses.songs || []).map((s) => (s.sid || s.albumId == null ? s : { ...s, sid: refToId(s.albumId, s.idx) || undefined })),
  }));
  return {
    v: LIBRARY_VERSION,
    albums,
    favorites: Array.isArray(src.favorites) ? src.favorites : [],
    settings: src.settings && typeof src.settings === "object" ? src.settings : {},
    sessions,
    setlists,
  };
}

// índice id → { song, album, albumId, idx }
export function buildSongIndex(lib) {
  const m = new Map();
  for (const al of lib.albums || []) (al.songs || []).forEach((s, i) => { if (s && s.id) m.set(s.id, { song: s, album: al, albumId: al.id, idx: i }); });
  return m;
}

// remove de favoritos, ajustes e setlists as referências a músicas apagadas
export function dropSongRefs(lib, ids) {
  const gone = new Set(ids);
  if (!gone.size) return lib;
  const settings = { ...(lib.settings || {}) };
  for (const id of gone) delete settings[id];
  return {
    ...lib,
    favorites: (lib.favorites || []).filter((k) => !gone.has(k)),
    settings,
    setlists: (lib.setlists || []).map((sl) => ({ ...sl, parts: [0, 1].map((pi) => ((sl.parts && sl.parts[pi]) || []).filter((r) => !gone.has(r.s))) })),
  };
}
