/* ------------------------------------------------------------------ */
/*  Acervo da banda (compartilhado pelo Google Drive)                  */
/*                                                                     */
/*  O dono publica um arquivo "mystage-acervo.json" com os álbuns e    */
/*  setlists. Quem é da banda baixa esse arquivo e ele entra como      */
/*  álbuns marcados `shared: true` (substituídos a cada atualização).  */
/*  Favoritos, tom/capo, sessões e gravações nunca vão no arquivo:     */
/*  são pessoais de cada aparelho. Os ids das músicas se mantêm, então */
/*  favoritos e ajustes de cada integrante continuam valendo.          */
/* ------------------------------------------------------------------ */

export const ACERVO_KIND = "mystage-acervo";
export const ACERVO_VERSION = 1;
export const ACERVO_NAME = "mystage-acervo.json";
export const BAND_KEY = "palco:band";

const strip = (o) => { const { shared, ...rest } = o; return rest; }; // eslint-disable-line no-unused-vars

// o que o dono publica: só álbuns e setlists que são dele (nada pessoal)
export function buildAcervo(lib, by = "", now = Date.now()) {
  return {
    kind: ACERVO_KIND, v: ACERVO_VERSION, publishedAt: now, by,
    albums: (lib.albums || []).filter((a) => !a.shared).map(strip),
    setlists: (lib.setlists || []).filter((s) => !s.shared).map(strip),
  };
}

export function isAcervo(x) {
  return !!(x && x.kind === ACERVO_KIND && Array.isArray(x.albums));
}

// junta o acervo baixado com a biblioteca do integrante
export function mergeAcervo(lib, acervo) {
  if (!isAcervo(acervo)) throw new Error("Arquivo não é um acervo do MyStage.");
  const shAlbums = acervo.albums.map((a) => ({ ...a, shared: true }));
  const shSets = (acervo.setlists || []).map((s) => ({ ...s, shared: true }));
  const ids = new Set(shAlbums.map((a) => a.id));
  const setIds = new Set(shSets.map((s) => s.id));
  return {
    ...lib,
    albums: [...shAlbums, ...(lib.albums || []).filter((a) => !a.shared && !ids.has(a.id))],
    setlists: [...shSets, ...(lib.setlists || []).filter((s) => !s.shared && !setIds.has(s.id))],
  };
}

// impressão digital curta do conteúdo publicável (detecta "alterações não publicadas")
export function acervoHash(lib) {
  const a = buildAcervo(lib, "", 0);
  const s = JSON.stringify([a.albums, a.setlists]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ":" + s.length;
}

export function countSongs(acervo) {
  return (acervo.albums || []).reduce((n, a) => n + ((a.songs && a.songs.length) || 0), 0);
}
