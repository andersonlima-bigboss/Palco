
export function fmtBytes(n) { if (!n) return "0 B"; const u = ["B", "KB", "MB", "GB"]; const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024))); return (n / Math.pow(1024, i)).toFixed(i ? 1 : 0) + " " + u[i]; }

/* ---------------------- modo karaokê (helpers) -------------------- */
export function fmtMMSS(s) {
  s = Math.max(0, Math.floor(s || 0));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
export function fmtDur(secs) {
  secs = Math.round(secs || 0);
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}
export function fmtDateBR(ms) {
  try { return new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; }
}
// duração aproximada de uma música: usa o sync (real) se houver, senão estima pelo tamanho da cifra
export function songDurSec(song) {
  const sy = song && song.sync;
  if (sy && Array.isArray(sy.lines) && sy.lines.length) {
    const last = sy.lines[sy.lines.length - 1];
    return Math.max(60, Math.round((last.t1 || last.t0 || 0) + 8));
  }
  const body = (song && song.body) || "";
  const lines = body.split("\n").filter((l) => { const t = l.trim(); return t && !/^[\[(].+[\])]$/.test(t); }).length;
  return Math.min(360, Math.max(90, lines * 5));
}
export function ytId(url) {
  const m = String(url || "").match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  const t = String(url || "").trim();
  return /^[A-Za-z0-9_-]{11}$/.test(t) ? t : null;
}
export function loadYTApi() {
  return new Promise((resolve) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (typeof prev === "function") prev(); resolve(window.YT); };
    if (!document.getElementById("yt-iframe-api")) {
      const s = document.createElement("script");
      s.id = "yt-iframe-api"; s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
  });
}
