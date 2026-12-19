
/* ----------------------------- parser ----------------------------- */
export function parseSongs(raw) {
  const text = (raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const tuningCount = (text.match(/^\s*tuning\s*:\s*eb/gim) || []).length;
  let songs;
  if (tuningCount >= 2) songs = parseUltimateGuitar(text);
  else if (isCifraClub(text)) songs = parseSimple(cleanCifraClubText(text));   // página do CifraClub
  else {
    const ugt = ugTitle(text);                 // página única do UG: usa nome + limpeza dedicada
    songs = ugt ? [{ title: ugt, body: cleanUGSong(text) }] : parseSimple(text);
  }
  return songs
    .map((s, idx) => ({
      title: (s.title || "").trim() || `Música ${idx + 1}`,
      body: (s.body || "").replace(/^\n+/, "").replace(/\n+$/, ""),
    }))
    .filter((s) => s.title || s.body.trim() !== "");
}
export function normalizeTitle(s) {
  let t = (s || "").trim().replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  const letters = t.replace(/[^A-Za-z]/g, "");
  const allCaps = letters.length > 0 && letters === letters.toUpperCase();
  const allLower = letters.length > 0 && letters === letters.toLowerCase();
  if (allCaps || allLower) t = t.toLowerCase().replace(/(^|\s)([a-z])/g, (m, p, c) => p + c.toUpperCase());
  return t;
}
export const UG_JUNK_EXACT = new Set(["search","chords","play","autoscroll","listen","pdf","x","tab","video","versions","related tabs","discover","about ug","site rules","advertise"]);
export const UG_JUNK_RE = [/views,?\s*added to favorites/i,/^rating:/i,/^last edit:/i,/^tuning:\s*e a d g b e/i,/guitar amps|for beginners that are actually great/i,/^\d+\s*comments?$/i,/^ver\s*\d+$/i,/^please rate this tab/i,/^© ?\d{4}/i];
export function ugClean(text) {
  let lines = text.split("\n");
  const footerIdx = lines.findIndex((l) => { const t = l.trim(); return /^please rate this tab/i.test(t) || /^related tabs$/i.test(t); });
  if (footerIdx !== -1) lines = lines.slice(0, footerIdx);
  const firstTuning = lines.findIndex((l) => /^\s*tuning\s*:\s*eb/i.test(l));
  if (firstTuning !== -1) {
    let t = firstTuning - 1;
    while (t > 0 && lines[t].trim() === "") t--;
    let start = t;
    for (let k = t; k >= Math.max(0, t - 2); k--) if (/^\s*(?:t[ií]tulo|title)\s*:/i.test(lines[k])) start = k;
    lines = lines.slice(start);
  }
  return lines.filter((l) => { const t = l.trim(); if (UG_JUNK_EXACT.has(t.toLowerCase())) return false; if (UG_JUNK_RE.some((re) => re.test(t))) return false; return true; });
}
// Limpeza de UMA música colada do Ultimate-Guitar (cabeçalho + rodapé + lixo).
export const UG_FOOTER_RE = /^(last update\b|please,?\s*rate this tab|rating$|[\d.,]+\s*rates?$|welcome offer|play next$|more versions$|related tabs$|from collections$|theory and practice$|get effects$|all artists$|all collections$|©|all rights reserved|official version created)/i;
export function isTabLine(l) { return /^\s*[a-gA-G][b#]?\s*\|/.test(l) || /\|[-0-9hpb/\\~xX().\s]{4,}\|/.test(l); }
// linha de tablatura (E|---) ou de palhetada (setas) — para poder ocultar os solos
export function isTabOrStrum(text) {
  const t = (text || "").trim();
  if (!t) return false;
  if (/^[a-gA-G][b#]?\s*[|├]/.test(t)) return true;
  if (/^[\s↓↑⤓⤒]+$/.test(text) && /[↓↑]/.test(text)) return true;
  return false;
}
// modo "só letra": mantém letra + acordes cantados + seções com letra; esconde tabs,
// os acordes que rotulam solos e as seções/labels que só têm tablatura.
export function filterPerformance(lines) {
  const keep = new Array(lines.length).fill(false);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (ln.tab) continue;                                    // tabs/[Tab]/palhetada
    if (ln.kind === "lyric") { keep[i] = true; continue; }
    if (ln.kind === "chord") {                               // acorde: mantém só se vier letra antes de um tab/seção
      for (let j = i + 1; j < lines.length; j++) {
        const n = lines[j];
        if (n.kind === "blank") continue;
        if (n.tab || n.kind === "section") break;
        if (n.kind === "chord") continue;
        if (n.kind === "lyric") { keep[i] = true; break; }
      }
      continue;
    }
    if (ln.kind === "section") {                             // seção: mantém só se contiver letra
      let hasLyric = false;
      for (let j = i + 1; j < lines.length; j++) {
        const n = lines[j];
        if (n.kind === "section") break;
        if (!n.tab && n.kind === "lyric") { hasLyric = true; break; }
      }
      keep[i] = hasLyric;
    }
  }
  const out = [];
  let lastBlank = true;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].kind === "blank") { if (!lastBlank) { out.push(lines[i]); lastBlank = true; } continue; }
    if (keep[i]) { out.push(lines[i]); lastBlank = false; }
  }
  while (out.length && out[out.length - 1].kind === "blank") out.pop();
  return out;
}
// Extrai o nome da música do cabeçalho do UG (ex.: "Brother Chords by Alice In Chains" -> "Brother").
export function ugTitle(raw) {
  const lines = (raw || "").replace(/\r\n/g, "\n").split("\n");
  for (const l of lines.slice(0, 40)) {
    const m = l.match(/^(.+?)\s+(?:Acoustic\s+|Live\s+|Electric\s+|Ukulele\s+|Solo\s+)?(?:Chords|Tabs?|Bass|Drums?|Lyrics|Pro)\s+by\s+\S/i);
    if (m) { const t = normalizeTitle(m[1]); if (t && !/^(tabs?|chords?|courses?)$/i.test(t)) return t; }
  }
  return null;
}
export function cleanUGSong(raw) {
  let lines = (raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  // 1) corta o rodapé no primeiro marcador conhecido
  const fi = lines.findIndex((l) => UG_FOOTER_RE.test(l.trim()));
  if (fi !== -1) lines = lines.slice(0, fi);
  // 2) acha o início da cifra (1ª seção / acorde / tablatura)
  const start = lines.findIndex((l) => { const t = l.trim(); return t !== "" && (isSectionLine(t) || isChordLine(t) || isTabLine(l)); });
  let header = [];
  if (start > 0) {
    // do cabeçalho, mantém SÓ as linhas de Tuning e Speed; descarta o resto
    header = lines.slice(0, start).filter((l) => /^\s*(tuning|speed)\b/i.test(l.trim()));
    lines = lines.slice(start);
  }
  // 3) remove linhas de lixo soltas do corpo
  lines = lines.filter((l) => { const t = l.trim(); if (!t) return true; if (UG_JUNK_EXACT.has(t.toLowerCase())) return false; if (UG_JUNK_RE.some((re) => re.test(t))) return false; return true; });
  // 4) junta cabeçalho (Tuning/Speed) + cifra e normaliza brancos
  const out = [...header, ...(header.length ? [""] : []), ...lines];
  return out.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").replace(/\n+$/, "");
}
/* ------------------- import de PDF do CifraClub ------------------- */
export const PDF_LIB = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
export const PDF_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
export function loadPdfJs() {
  return new Promise((resolve, reject) => {
    if (window.pdfjsLib) { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER; } catch (e) {} return resolve(window.pdfjsLib); }
    const s = document.createElement("script");
    s.src = PDF_LIB;
    s.onload = () => { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER; resolve(window.pdfjsLib); } catch (e) { reject(e); } };
    s.onerror = () => reject(new Error("pdfjs load failed"));
    document.head.appendChild(s);
  });
}
// extrai o texto do PDF preservando o alinhamento (acordes sobre a letra) via posições x/y
export async function extractPdfText(file) {
  const pdfjs = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = (tc.items || []).filter((it) => it.str != null && it.str !== "");
    let totW = 0, totC = 0, minX = Infinity;
    for (const it of items) { if (it.width && it.str.length) { totW += it.width; totC += it.str.length; } minX = Math.min(minX, it.transform[4]); }
    const charW = totC ? Math.max(3, totW / totC) : 5;
    const lines = {};
    for (const it of items) { const y = Math.round(it.transform[5]); (lines[y] = lines[y] || []).push({ x: it.transform[4], str: it.str }); }
    for (const y of Object.keys(lines).map(Number).sort((a, b) => b - a)) {
      const row = lines[y].sort((a, b) => a.x - b.x);
      let s = "";
      for (const it of row) { const col = Math.max(s.length, Math.round((it.x - minX) / charW)); s = s.padEnd(col, " ") + it.str; }
      out.push(s.replace(/\s+$/, ""));
    }
    out.push("");
  }
  return out.join("\n");
}
// limpa uma cifra do CifraClub: mantém Título + Tom + Afinação e o corpo (seções/acordes/letra);
// remove a prévia (Verses/Chorus...) e os diagramas de acorde do fim.
export function cleanCifraClub(raw) {
  const lines = (raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  const title = nonEmpty[0] || "Música";
  const tom = lines.find((l) => /^\s*tom\s*:/i.test(l));
  const afin = lines.find((l) => /^\s*afina[cç][aã]o\s*:/i.test(l));
  const cifraStart = lines.findIndex((l) => /^\s*\[.+\]\s*$/.test(l));
  let body = cifraStart !== -1 ? lines.slice(cifraStart) : lines;
  // corta os diagramas de acorde do fim (1ª linha só de números/casas de dedilhado em diante)
  let di = -1;
  for (let i = 0; i < body.length; i++) { const t = body[i].trim(); if (t && /^[\dªº\s]+$/.test(t) && /\d/.test(t) && !isChordLine(t)) { di = i; break; } }
  if (di !== -1) { let cut = di; for (let k = di - 1; k >= 0; k--) { const t = body[k].trim(); if (t === "" || isChordLine(t)) cut = k; else break; } body = body.slice(0, cut); }
  const bodyStr = body.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").replace(/\n+$/, "");
  const head = [`Título: ${title}`];
  if (tom) head.push(tom.trim());
  if (afin) head.push(afin.trim());
  return head.join("\n") + "\n\n" + bodyStr;
}
// detecta se um texto colado é de uma página do CifraClub
export function isCifraClub(text) {
  const head = (text || "").slice(0, 500).toLowerCase();
  return /cifra\s*club|p[áa]gina inicial\s*►|cifra:\s*principal/.test(head) || (/\[tab\b/i.test(text || "") && /^\s*tom\s*:/im.test(text || ""));
}
// limpa o TEXTO colado de uma página do CifraClub (nav + cabeçalho + rodapé/comentários/dicionário)
export function cleanCifraClubText(raw) {
  const lines = (raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  let title = "Música";
  const bc = lines.find((l) => /p[áa]gina inicial/i.test(l) && l.includes("►"));
  if (bc) { const segs = bc.split("►").map((s) => s.trim()).filter(Boolean); if (segs.length) title = segs[segs.length - 1]; }
  const tom = lines.find((l) => /^\s*tom\s*:/i.test(l));
  const afin = lines.find((l) => /^\s*afina[cç][aã]o\s*:/i.test(l));
  const cifraStart = lines.findIndex((l) => /^\s*\[.+\]/.test(l));
  let body = cifraStart !== -1 ? lines.slice(cifraStart) : lines;
  const footRe = /^(composi[çc][aã]o de |colabora[çc][aã]o e revis|conseguiu tocar|auto rolagem|[\d.,]+\s*exibi|ver todos os coment|adicione um coment|mais acessadas)/i;
  const fi = body.findIndex((l) => { const t = l.trim(); return footRe.test(t) || /esta informa[çc][aã]o est[áa] errada/i.test(t); });
  if (fi !== -1) body = body.slice(0, fi);
  const bodyStr = body.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").replace(/\n+$/, "");
  const head = [`Título: ${title}`];
  if (tom) head.push(tom.trim());
  if (afin) head.push(afin.trim());
  return head.join("\n") + "\n\n" + bodyStr;
}

export function ugDetectTitle(lines, tuningIdx) {
  let j = tuningIdx - 1;
  while (j >= 0 && lines[j].trim() === "") j--;
  if (j < 0) return null;
  for (let k = j; k >= Math.max(0, j - 2); k--) {
    const m = lines[k].match(/^\s*(?:t[ií]tulo|title)\s*:\s*(.*)$/i);
    if (m) {
      const parts = [m[1].trim()];
      for (let w = k + 1; w < tuningIdx; w++) if (lines[w].trim() !== "") parts.push(lines[w].trim());
      return { title: normalizeTitle(parts.join(" ")), startIdx: k };
    }
  }
  const dash = lines[j].match(/^([A-Za-zÀ-ÿ.&'’\s]{2,40})[–—]\s*(.+)$/);
  if (dash && /[a-z]/.test(dash[2])) return { title: normalizeTitle(dash[2]), startIdx: j };
  return { title: normalizeTitle(lines[j]), startIdx: j };
}
export function parseUltimateGuitar(text) {
  const lines = ugClean(text);
  const tuningIdxs = [];
  lines.forEach((l, i) => { if (/^\s*tuning\s*:\s*eb/i.test(l)) tuningIdxs.push(i); });
  const marks = [];
  for (const ti of tuningIdxs) { const d = ugDetectTitle(lines, ti); if (d) marks.push({ ...d, tuningIdx: ti }); }
  const songs = [];
  for (let i = 0; i < marks.length; i++) {
    const start = marks[i].tuningIdx + 1;
    const end = i + 1 < marks.length ? marks[i + 1].startIdx : lines.length;
    songs.push({ title: marks[i].title, body: lines.slice(start, end).join("\n") });
  }
  return songs;
}
export function parseSimple(text) {
  const lines = text.split("\n");
  const titleRe = /^\s*t[ií]tulo\s*:\s*(.*)$/i, sepRe = /^\s*-{3,}\s*$/;
  const songs = []; let current = null;
  for (const line of lines) {
    const tm = line.match(titleRe);
    if (tm) { if (current) songs.push(current); current = { title: tm[1].trim(), lines: [] }; continue; }
    if (sepRe.test(line)) { if (current) songs.push(current); current = null; continue; }
    if (!current) { if (line.trim() === "") continue; current = { title: line.trim(), lines: [] }; continue; }
    current.lines.push(line);
  }
  if (current) songs.push(current);
  return songs.map((s) => ({ title: s.title, body: s.lines.join("\n") }));
}

/* ------------------------ classificação de linhas ----------------- */
export const QUALITIES = ["maj7","maj9","maj","min","dim7","dim","aug","sus2","sus4","sus","add9","add11","add","7M","13","11","9","7","6","5","4","2","m","M","°","º","\\+"].join("|");
export const CHORD_RE = new RegExp(`^\\(?[A-G][#b]?(?:${QUALITIES})*(?:\\([#b]?\\d+\\))?(?:\\/[A-G][#b]?)?\\)?$`);
export const STRUCT_RE = /^(\||x\d+|%|\(\d+x?\)|N\.?C\.?|–|-|:|\.{2,}|…)$/i;
export function isChordLine(line) {
  const t = line.trim(); if (!t) return false;
  const tokens = t.split(/\s+/); let hits = 0, real = 0;
  for (const tk of tokens) { if (CHORD_RE.test(tk)) { hits++; real++; } else if (STRUCT_RE.test(tk)) hits++; }
  return real >= 1 && hits / tokens.length >= 0.7;
}
export function isSectionLine(line) {
  const t = line.trim(); if (!t) return false;
  if (/^[\[(].+[\])]$/.test(t)) return true;
  if (t.length <= 24 && /^[A-Za-zÀ-ÿ0-9º ª°ª .º/-]+:$/.test(t) && !isChordLine(t)) return true;
  return false;
}
export function classifyLine(line) {
  if (line.trim() === "") return "blank";
  if (isSectionLine(line)) return "section";
  if (isChordLine(line)) return "chord";
  return "lyric";
}
