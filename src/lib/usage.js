/* ------------------------------------------------------------------ */
/*  Estatísticas de uso (tempo com cifra aberta, músicas tocadas)      */
/*                                                                     */
/*  Formato salvo em localStorage "palco:usage":                       */
/*  { v: 1, months: { "2026-12": { secs, days: { "19": secs },        */
/*                                 plays: { songId: n } } } }          */
/*  Fica só neste aparelho (não vai para o Drive da banda).            */
/* ------------------------------------------------------------------ */

export const USAGE_KEY = "palco:usage";
export const MIN_PLAY_SECS = 20; // abriu e ficou pelo menos isso → conta como "tocada"

export const emptyUsage = () => ({ v: 1, months: {} });

export function monthKey(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}
export function prevMonthKey(key) {
  const [y, m] = key.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

function month(u, key) {
  const months = { ...(u.months || {}) };
  const cur = months[key] || { secs: 0, days: {}, plays: {} };
  return { months, cur: { secs: cur.secs || 0, days: { ...(cur.days || {}) }, plays: { ...(cur.plays || {}) } } };
}

// soma tempo de uso (segundos) no dia/mês da data
export function addTime(u, secs, d = new Date()) {
  if (!(secs > 0)) return u;
  const key = monthKey(d), day = String(d.getDate());
  const { months, cur } = month(u || emptyUsage(), key);
  cur.secs += secs;
  cur.days[day] = (cur.days[day] || 0) + secs;
  months[key] = cur;
  return { v: 1, months };
}

// conta uma música tocada
export function addPlay(u, songId, d = new Date()) {
  if (!songId) return u;
  const key = monthKey(d);
  const { months, cur } = month(u || emptyUsage(), key);
  cur.plays[songId] = (cur.plays[songId] || 0) + 1;
  months[key] = cur;
  return { v: 1, months };
}

// resumo do mês: tempo, dias de uso, músicas tocadas, ranking e tempo por semana
export function monthSummary(u, key = monthKey(), topN = 5) {
  const m = (u && u.months && u.months[key]) || { secs: 0, days: {}, plays: {} };
  const plays = m.plays || {};
  const top = Object.entries(plays).sort((a, b) => b[1] - a[1]).slice(0, topN).map(([id, n]) => ({ id, n }));
  const weeks = [0, 0, 0, 0, 0];
  for (const [day, s] of Object.entries(m.days || {})) weeks[Math.min(4, Math.floor((Number(day) - 1) / 7))] += s;
  return {
    secs: m.secs || 0,
    days: Object.keys(m.days || {}).length,
    songs: Object.keys(plays).length,
    plays: Object.values(plays).reduce((a, b) => a + b, 0),
    top,
    weeks: weeks[4] > 0 ? weeks : weeks.slice(0, 4),
  };
}

// apaga referências a músicas que não existem mais
export function pruneUsage(u, validIds) {
  if (!u || !u.months) return u;
  const months = {};
  for (const [k, m] of Object.entries(u.months)) {
    const plays = {};
    for (const [id, n] of Object.entries(m.plays || {})) if (validIds.has(id)) plays[id] = n;
    months[k] = { ...m, plays };
  }
  return { v: 1, months };
}

// "6h40", "45 min", "0 min"
export function fmtHours(secs) {
  const min = Math.floor((secs || 0) / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}
