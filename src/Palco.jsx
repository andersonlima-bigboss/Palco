import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { Play, Pause, ArrowLeft, ChevronLeft, Music2, ListMusic, Plus, Minus, RotateCcw, FileText, Disc3, FolderPlus, Trash2, Check, Download, Upload, Star, Search, Mic, X, Volume2, VolumeX, Youtube, Clock, AlertTriangle, Pencil, ChevronUp, ChevronDown, Square, BarChart3, Radio, Circle, Video, MoreHorizontal, Music, Timer, Link as LinkIcon, Image as ImageIcon, RotateCw, GripVertical, Eye, EyeOff, Share2, Users, Cloud, Home, Library, Wrench, MicVocal, User } from "lucide-react";
import { ChordDiagram, ChordPopover } from "./components/ChordDiagram.jsx";
import { Metronome } from "./components/Metronome.jsx";
import { Tuner } from "./components/Tuner.jsx";
import { Wordmark } from "./components/Wordmark.jsx";
import { renderChordLine, renderKaraokeLyric } from "./components/render.jsx";
import { DEFAULT_SPEED, SPEEDS, snapSpeed } from "./lib/config.js";
import { buildChordSequence } from "./lib/chords.js";
import { startFollower } from "./lib/follow.js";
import { micSupported, acquireMic, releaseMic } from "./lib/mic.js";
import { keepScreenAwake, pedalAction, isTyping } from "./lib/device.js";
import { MIN_FIT, MIN_FONT, MIN_SCALE, MAX_SCALE, colsFor, fitFontSize, finalFontSize, widestLine, wrapLines } from "./lib/layout.js";
import { fmtBytes, fmtDateBR, fmtDur, fmtMMSS, loadYTApi, songDurSec, ytId } from "./lib/format.js";
import { SHARP, chordDiagram, chordVariations, normalizeTimes, stripTimes } from "./lib/music.js";
import { classifyLine, cleanCifraClub, cleanCifraClubText, cleanUGSong, extractPdfText, filterPerformance, isCifraClub, isTabOrStrum, parseSimple, parseSongs, ugTitle } from "./lib/parser.js";
import { SAMPLE } from "./lib/sample.js";
import { emptyLibrary, migrateLibrary, ensureSongIds, buildSongIndex, dropSongRefs, newSongId } from "./lib/library.js";
import { STORAGE_KEY, idbAllRecs, idbDeleteRec, idbSaveRec, storageGet, storageSet, storageWorks } from "./lib/storage.js";
import { C, CSS, FONT_MONO, FONT_UI, K, S } from "./lib/theme.js";
import { BAND_KEY, ACERVO_NAME, buildAcervo, mergeAcervo, acervoHash, isAcervo, countSongs } from "./lib/band.js";
import { googleConfigured, savedToken, forgetToken, signIn, whoAmI, ensureFolder, saveJson, fileMeta, readJson, shareWith, listReaders, unshare, pickAcervo } from "./lib/google.js";
import { USAGE_KEY, MIN_PLAY_SECS, emptyUsage, addTime, addPlay, monthSummary, monthKey, prevMonthKey, fmtHours } from "./lib/usage.js";

/* ================================================================== */
/*  Palco — cifras ao vivo: rolagem, transpor, capo, diagramas,        */
/*  afinador, favoritos e busca. Persistência local.                   */
/* ================================================================== */

/* ============================== APP =============================== */
export default function Palco() {
  const [library, setLibrary] = useState(emptyLibrary);
  const [ready, setReady] = useState(false);
  const [storageOK, setStorageOK] = useState(true);

  const [view, setView] = useState("albums");
  const [currentAlbumId, setCurrentAlbumId] = useState(null);
  const [selected, setSelected] = useState(null);

  const [raw, setRaw] = useState("");
  const [linkUrl, setLinkUrl] = useState("");                      // importar de um link público
  const [linkBusy, setLinkBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [albumName, setAlbumName] = useState("");
  const [importErr, setImportErr] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [libMsg, setLibMsg] = useState("");
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  // ajuste fino do tamanho da letra, em cima do tamanho automático (1 = 100%); vale para todo o app
  const [fontScale, setFontScale] = useState(() => { try { const v = Number(localStorage.getItem("palco:fontScale")); return v >= MIN_SCALE && v <= MAX_SCALE ? v : 1; } catch (e) { return 1; } });
  useEffect(() => { try { localStorage.setItem("palco:fontScale", String(fontScale)); } catch (e) {} }, [fontScale]);
  // rolagem: "std" = velocidade fixa; "smart" = ouve o microfone e acompanha os acordes
  const [scrollMode, setScrollMode] = useState(() => { try { return localStorage.getItem("palco:scrollMode") === "smart" ? "smart" : "std"; } catch (e) { return "std"; } });
  useEffect(() => { try { localStorage.setItem("palco:scrollMode", scrollMode); } catch (e) {} }, [scrollMode]);
  // ---- telas com abas (MyStage) + estatísticas de uso (só neste aparelho)
  const [tab, setTab] = useState("home");
  // aviso de versão nova: o app aberto em segundo plano guarda o código antigo até recarregar
  const [newVersion, setNewVersion] = useState(false);
  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (stop || document.visibilityState !== "visible" || navigator.onLine === false) return;
      try {
        const r = await fetch(location.pathname + "?chk=" + Date.now(), { cache: "no-store" });
        const m = /<meta name="mystage-build" content="([^"]+)"/.exec(await r.text());
        if (m && m[1] !== __BUILD__) setNewVersion(true);
      } catch (e) {}
    };
    check();
    const t = setInterval(check, 10 * 60 * 1000);
    document.addEventListener("visibilitychange", check);
    return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, []);
  const tabScrollRef = useRef(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [albumMenu, setAlbumMenu] = useState(null);
  const [userName, setUserName] = useState(() => { try { return localStorage.getItem("palco:userName") || ""; } catch (e) { return ""; } });
  useEffect(() => { try { localStorage.setItem("palco:userName", userName.trim()); } catch (e) {} }, [userName]);
  const [lastSong, setLastSong] = useState(() => { try { return localStorage.getItem("palco:lastSong") || null; } catch (e) { return null; } });
  const [usage, setUsage] = useState(() => { try { return JSON.parse(localStorage.getItem(USAGE_KEY)) || emptyUsage(); } catch (e) { return emptyUsage(); } });
  useEffect(() => { try { localStorage.setItem(USAGE_KEY, JSON.stringify(usage)); } catch (e) {} }, [usage]);
  // ---- acervo da banda (Google Drive): dono publica, banda só lê
  const [band, setBandRaw] = useState(() => { try { return JSON.parse(localStorage.getItem(BAND_KEY)) || {}; } catch (e) { return {}; } });
  const setBand = (fn) => setBandRaw((b) => { const n = typeof fn === "function" ? fn(b) : fn; try { localStorage.setItem(BAND_KEY, JSON.stringify(n)); } catch (e) {} return n; });
  const [bandBusy, setBandBusy] = useState("");
  const [bandErr, setBandErr] = useState("");
  const [bandMsg, setBandMsg] = useState("");
  const [readers, setReaders] = useState(null);
  const [newReader, setNewReader] = useState("");
  const [smart, setSmart] = useState({ on: false, status: "idle", pos: -1, hear: null, error: "" });   // status: idle | starting | listening | error
  const followerRef = useRef(null), levelRef = useRef(null), smartTargetRef = useRef(null), smartHoldRef = useRef(0), smartBackRef = useRef(false);
  const [hideTabs, setHideTabs] = useState(false);                 // ocultar solos/tablaturas (só letra + acordes)
  const [simplify, setSimplify] = useState(false);                 // simplificar acordes (tríades básicas)
  const [chordRoot, setChordRoot] = useState("C");                 // biblioteca de acordes: tônica
  const [chordQual, setChordQual] = useState("");                  // biblioteca de acordes: qualidade (sufixo)
  const [containerW, setContainerW] = useState(0);
  const [isMobile, setIsMobile] = useState(false);

  const [transpose, setTranspose] = useState(0);
  const [capo, setCapo] = useState(0);
  const [popovers, setPopovers] = useState([]); // [{ id, name, x, y }] — vários, arrastáveis e fixos
  const [tunerOpen, setTunerOpen] = useState(false);
  const [metroOpen, setMetroOpen] = useState(false);

  // ----- Modo Karaokê (a cifra segue o tempo do áudio) -----
  const [mode, setMode] = useState("free");                       // "free" | "karaoke"
  const [kar, setKar] = useState({ src: "none", url: "", fileName: "", ready: false, playing: false, dur: 0, time: 0 });
  const [karMuted, setKarMuted] = useState(false);
  const [karVol, setKarVol] = useState(0.85);
  const [karError, setKarError] = useState("");
  const [songImportRaw, setSongImportRaw] = useState("");          // texto colado p/ importar numa faixa do esqueleto
  const [rename, setRename] = useState(null);                      // { kind:"song"|"album", albumId, idx?, value } | null
  const [clockRun, setClockRun] = useState(false);                 // cronômetro de palco (global)
  const [clockSec, setClockSec] = useState(0);
  const [pendingSongDel, setPendingSongDel] = useState(null);      // id da música aguardando confirmação
  const [session, setSession] = useState(null);                    // { name, startMs } | null (apresentação em curso)
  const [sessionName, setSessionName] = useState("");              // nome digitado antes de iniciar
  const sessionRef = useRef({ songStart: 0, curKey: null, curMeta: null, songs: {} }); // acumula tempo por música
  const recRef = useRef(null);                                     // { stream, recorder, chunks, mime } da gravação
  const [recOn, setRecOn] = useState(false);                       // gravando o áudio da apresentação
  const [recError, setRecError] = useState("");
  const [recSec, setRecSec] = useState(0);                         // segundos decorridos da gravação atual
  const [recKind, setRecKind] = useState(null);                    // "audio" | "video" | null
  const [recPaused, setRecPaused] = useState(false);               // gravação pausada (app em segundo plano)
  const recPausedRef = useRef(false);
  const recPreviewRef = useRef(null);                              // <video> de prévia da câmera
  const [recPos, setRecPos] = useState(() => ({ x: (typeof window !== "undefined" ? window.innerWidth - 84 - 10 : 280), y: 110 })); // prévia à direita (arrastável)
  const recDragRef = useRef(null);
  const [confirmLeaveRec, setConfirmLeaveRec] = useState(false);   // pergunta ao tentar sair gravando
  const [medias, setMedias] = useState([]);                        // gravações salvas (IndexedDB), desc por data
  const [mediaUrl, setMediaUrl] = useState(null);                  // { id, url } do player aberto
  const [pendingMediaDel, setPendingMediaDel] = useState(null);    // id aguardando confirmação de exclusão
  const [mediasAllOpen, setMediasAllOpen] = useState(false);       // modal "ver todas as mídias"
  const [coverFor, setCoverFor] = useState(null);                  // id do álbum cuja capa está sendo editada
  const [coverUrl, setCoverUrl] = useState("");
  const coverFileRef = useRef(null);
  const [pdfBusy, setPdfBusy] = useState(false);                   // lendo PDF do CifraClub
  const pdfInputRef = useRef(null);
  const [confirmAlbumDel, setConfirmAlbumDel] = useState(null);    // { id, name, count } do álbum a apagar | null
  const [openSetId, setOpenSetId] = useState(null);                // setlist aberto (view "setlist")
  const [editSet, setEditSet] = useState(null);                    // { id, name, parts:[refs[],refs[]] } em edição
  const [editPart, setEditPart] = useState(0);                     // aba ativa no editor (0 ou 1)
  const [pickerOpen, setPickerOpen] = useState(false);             // seletor de músicas aberto
  const [pickerQuery, setPickerQuery] = useState("");
  const [played, setPlayed] = useState(() => new Set());           // músicas marcadas como tocadas no setlist aberto
  const [histVer, setHistVer] = useState(0);                       // versão do histórico undo/redo do editor
  const editHist = useRef({ past: [], future: [] });
  const [dragIdx, setDragIdx] = useState(-1);                      // linha sendo arrastada no editor
  const editRowEls = useRef([]);
  const dragRef = useRef(null);

  const scrollRef = useRef(null), rafRef = useRef(null), accRef = useRef(0), fileInputRef = useRef(null);
  const cifraPtrs = useRef(new Map());   // pinça (2 dedos) p/ redimensionar a fonte da cifra
  const cifraPinch = useRef(null);
  const audioFileRef = useRef(null);  // <input type=file> do áudio local
  const audioElRef = useRef(null);    // <audio> do arquivo local
  const ytRef = useRef(null);         // player do YouTube
  const ytDivRef = useRef(null);      // div onde o YouTube monta o iframe
  const ytInputRef = useRef(null);    // <input> do link do YouTube
  const karRafRef = useRef(null);     // requestAnimationFrame da sincronização
  const karObjUrl = useRef(null);     // objectURL do arquivo (p/ revogar)
  const lineEls = useRef({});         // refs DOM das linhas (p/ medir Y no karaokê)
  const lineYRef = useRef(null);      // Y medido de cada linha sincronizada

  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap";
    document.head.appendChild(link);
    return () => { try { document.head.removeChild(link); } catch (e) {} };
  }, []);
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 760);
    onResize(); window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => {
    if (!clockRun) return;
    const id = setInterval(() => setClockSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [clockRun]);
  useEffect(() => {
    if (!recOn) return;
    const id = setInterval(() => { if (!recPausedRef.current) setRecSec((s) => s + 1); }, 1000);
    return () => clearInterval(id);
  }, [recOn]);
  useEffect(() => {
    if (recOn && recKind === "video" && recPreviewRef.current && recRef.current && recRef.current.stream) {
      try { recPreviewRef.current.srcObject = recRef.current.stream; } catch (e) {}
    }
  }, [recOn, recKind]);
  // carrega as gravações salvas
  useEffect(() => { (async () => { try { const all = await idbAllRecs(); setMedias(all.sort((a, b) => b.ts - a.ts)); } catch (e) {} })(); }, []);
  // pausa a gravação quando o app vai para segundo plano; avisa antes de fechar a aba
  useEffect(() => {
    if (!recOn) return;
    const onVis = () => {
      const r = recRef.current; if (!r || !r.recorder) return;
      if (document.hidden && r.recorder.state === "recording") { try { r.recorder.pause(); } catch (e) {} recPausedRef.current = true; setRecPaused(true); }
      else if (!document.hidden && r.recorder.state === "paused") { try { r.recorder.resume(); } catch (e) {} recPausedRef.current = false; setRecPaused(false); }
    };
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ""; return ""; };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("beforeunload", onBeforeUnload); };
  }, [recOn]);
  useEffect(() => {
    (async () => {
      const v = await storageGet(STORAGE_KEY);
      let loaded = false;
      if (v) {
        try {
          const raw = JSON.parse(v);
          const lib = migrateLibrary(raw);
          if ((raw.v || 1) < 2) {
            // 1ª abertura após a atualização: guarda uma cópia intacta dos dados antigos
            // e grava a versão migrada (músicas com id próprio).
            storageSet(STORAGE_KEY + ":v1-backup", v);
            storageSet(STORAGE_KEY, JSON.stringify(lib));
          }
          setLibrary(lib); loaded = true;
        } catch (e) {}
      }
      if (!loaded) {
        // Primeiro acesso neste aparelho (sem dados salvos): o app abre vazio.
        // Nenhuma cifra vem embutida no pacote (direitos autorais); o repertório
        // entra por Importar ou Restaurar backup.
        const seed = emptyLibrary();
        setLibrary(seed);
        storageSet(STORAGE_KEY, JSON.stringify(seed));
      }
      setStorageOK(storageWorks());
      setReady(true);
    })();
  }, []);

  const commit = useCallback((next) => { const lib = ensureSongIds(next); setLibrary(lib); storageSet(STORAGE_KEY, JSON.stringify(lib)); }, []);
  // ---- ações do acervo da banda
  const libRef = useRef(library); libRef.current = library;
  const bandRun = async (label, fn) => {
    setBandBusy(label); setBandErr(""); setBandMsg("");
    try { await fn(); } catch (e) { setBandErr(e && e.message ? e.message : String(e)); } finally { setBandBusy(""); }
  };
  const bandToken = async (interactive) => savedToken() || (interactive ? signIn({ hint: band.email }) : null);
  const publishAcervo = (interactive = true) => bandRun("Publicando…", async () => {
    const token = await bandToken(interactive); if (!token) return;
    const lib = libRef.current;
    const folderId = band.folderId || await ensureFolder(token);
    const res = await saveJson(token, { fileId: band.fileId, folderId, name: ACERVO_NAME, data: buildAcervo(lib, userName || band.name || "") });
    setBand((b) => ({ ...b, folderId, fileId: res.id, publishedHash: acervoHash(lib), publishedAt: Date.now() }));
    setBandMsg("Acervo publicado. A banda recebe na próxima vez que abrir o app.");
  });
  const becomeOwner = () => bandRun("Entrando…", async () => {
    const token = await signIn();
    const me = await whoAmI(token);
    const folderId = await ensureFolder(token);
    const lib = libRef.current;
    const res = await saveJson(token, { folderId, name: ACERVO_NAME, data: buildAcervo(lib, userName || me.name) });
    setBand({ role: "owner", email: me.email, name: me.name, folderId, fileId: res.id, publishedHash: acervoHash(lib), publishedAt: Date.now() });
    if (!userName && me.name) setUserName(me.name.split(" ")[0]);
    setReaders([]);
    setBandMsg("Pronto! Agora adicione o e-mail de cada pessoa da banda.");
  });
  const loadReaders = () => bandRun("", async () => { const token = savedToken(); if (!token || !band.fileId) return; setReaders(await listReaders(token, band.fileId)); });
  const addReader = () => bandRun("Compartilhando…", async () => {
    const email = newReader.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Digite um e-mail válido.");
    const token = await bandToken(true);
    await shareWith(token, band.fileId, email);
    setNewReader(""); setReaders(await listReaders(token, band.fileId));
    setBandMsg(`${email} recebeu acesso. Mande o link do app para essa pessoa.`);
  });
  const removeReader = (perm) => bandRun("Removendo…", async () => {
    const token = await bandToken(true);
    await unshare(token, band.fileId, perm.id);
    setReaders(await listReaders(token, band.fileId));
  });
  const applyAcervo = (data) => {
    if (!isAcervo(data)) throw new Error("Esse arquivo não é um acervo do MyStage. Escolha o mystage-acervo.json.");
    commit(mergeAcervo(libRef.current, data));
    return data;
  };
  const becomeMember = () => bandRun("Entrando…", async () => {
    const token = await signIn();
    const me = await whoAmI(token);
    const picked = await pickAcervo(token);
    if (!picked) return;
    const meta = await fileMeta(token, picked.id);
    const data = applyAcervo(await readJson(token, picked.id));
    setBand({ role: "member", email: me.email, name: me.name, fileId: picked.id, fileName: picked.name, ownerName: data.by || "", remoteModified: meta.modifiedTime, syncedAt: Date.now() });
    if (!userName && me.name) setUserName(me.name.split(" ")[0]);
    setBandMsg(`Acervo recebido: ${countSongs(data)} músicas.`);
  });
  const syncAcervo = (interactive) => bandRun(interactive ? "Atualizando…" : "", async () => {
    const token = await bandToken(interactive); if (!token) return;
    const meta = await fileMeta(token, band.fileId);
    if (meta.modifiedTime !== band.remoteModified) {
      const data = applyAcervo(await readJson(token, band.fileId));
      setBand((b) => ({ ...b, ownerName: data.by || b.ownerName, remoteModified: meta.modifiedTime, syncedAt: Date.now() }));
      if (interactive) setBandMsg(`Acervo atualizado: ${countSongs(data)} músicas.`);
    } else {
      setBand((b) => ({ ...b, syncedAt: Date.now() }));
      if (interactive) setBandMsg("Você já está com a versão mais recente.");
    }
  });
  const leaveBand = () => { forgetToken(); setBand({}); setReaders(null); setBandMsg(""); setBandErr(""); };
  // quem é da banda: ao abrir o app, atualiza sozinho se o login ainda vale e há internet
  useEffect(() => {
    if (band.role === "member" && band.fileId && savedToken() && (typeof navigator === "undefined" || navigator.onLine !== false)) syncAcervo(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const isMobileNow = () => window.innerWidth < 760;

  const favSet = useMemo(() => new Set(library.favorites || []), [library]);
  const songIndex = useMemo(() => buildSongIndex(library), [library]);
  // chave persistente de uma música = seu id (favoritos, ajustes, setlists, sessões)
  const favKey = (albumId, idx) => { const al = library.albums.find((a) => a.id === albumId); const s = al && al.songs[idx]; return s ? s.id : null; };
  const toActive = (e) => ({ albumId: e.albumId, idx: e.idx, sid: e.song.id, title: e.song.title, body: e.song.body, sync: e.song.sync || null, link: e.song.link || "" });

  // músicas ativas (álbum normal, favoritos ou setlist)
  const activeSongs = useMemo(() => {
    if (typeof currentAlbumId === "string" && currentAlbumId.startsWith("set:")) {
      const sl = (library.setlists || []).find((s) => s.id === currentAlbumId.slice(4));
      const out = [];
      if (sl) for (const part of [(sl.parts && sl.parts[0]) || [], (sl.parts && sl.parts[1]) || []]) for (const r of part) {
        const e = songIndex.get(r.s); if (e) out.push(toActive(e));
      }
      return out;
    }
    if (currentAlbumId === "__fav__") {
      const out = [];
      for (const key of library.favorites || []) { const e = songIndex.get(key); if (e) out.push(toActive(e)); }
      return out;
    }
    const al = library.albums.find((a) => a.id === currentAlbumId);
    return al ? al.songs.map((s, i) => toActive({ albumId: al.id, idx: i, song: s })) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, songIndex, currentAlbumId]);

  // lista exibida na barra lateral: favoritas primeiro (preservando a ordem do álbum em cada grupo)
  const isFavView = currentAlbumId === "__fav__";
  const isSetlistCtx = typeof currentAlbumId === "string" && currentAlbumId.startsWith("set:");
  const listEditable = !isFavView && !isSetlistCtx;       // reordenar/apagar só em álbuns reais
  const displaySongs = useMemo(() => {
    const list = activeSongs.map((s, ai) => ({ ...s, ai, fav: favSet.has(s.sid) }));
    if (isFavView || isSetlistCtx) return list;            // favoritos e setlist mantêm a própria ordem
    return [...list.filter((s) => s.fav), ...list.filter((s) => !s.fav)];
  }, [activeSongs, favSet, isFavView, isSetlistCtx]);

  // ranking de músicas mais tocadas (agregado de todas as sessões)
  const ranking = useMemo(() => {
    const agg = {};
    for (const ses of library.sessions || []) for (const s of ses.songs || []) {
      const k = s.sid || s.title;
      const e = agg[k] || (agg[k] = { title: s.title, secs: 0, plays: 0 });
      e.secs += s.secs || 0; e.plays += 1;
    }
    return Object.values(agg).sort((a, b) => b.secs - a.secs);
  }, [library.sessions]);

  // todas as músicas carregadas, em ordem alfabética (para montar setlists)
  const allSongsList = useMemo(() => {
    const out = [];
    for (const al of library.albums) (al.songs || []).forEach((s, i) => out.push({ albumId: al.id, idx: i, sid: s.id, title: s.title, album: al.name, dur: songDurSec(s) }));
    out.sort((a, b) => (a.title || "").localeCompare(b.title || "", "pt", { sensitivity: "base" }));
    return out;
  }, [library.albums]);

  const currentAlbumName = currentAlbumId === "__fav__" ? "Favoritos" : isSetlistCtx ? (((library.setlists || []).find((s) => s.id === currentAlbumId.slice(4)) || {}).name || "Setlist") : (library.albums.find((a) => a.id === currentAlbumId) || {}).name || "";
  const selectedSong = selected != null && activeSongs[selected] ? activeSongs[selected] : null;

  const selKey = selectedSong ? selectedSong.sid : null;

  // carrega tom/capo/velocidade salvos ao abrir uma música
  useEffect(() => {
    if (!selKey) return;
    const st = (library.settings && library.settings[selKey]) || {};
    setTranspose(st.transpose || 0);
    setCapo(st.capo || 0);
    setSpeed(snapSpeed(st.speed));
    setPlaying(false); accRef.current = 0; setPopovers([]);
    stopSmart(); setSmart((m) => ({ ...m, pos: -1, error: "" }));
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey]);

  // salva os ajustes da música atual (limpa quando volta ao padrão)
  const persistSetting = (patch) => {
    if (!selKey) return;
    const settings = { ...(library.settings || {}) };
    const merged = { ...(settings[selKey] || {}), ...patch };
    if (!merged.transpose && !merged.capo && (merged.speed === DEFAULT_SPEED || merged.speed == null)) delete settings[selKey];
    else settings[selKey] = merged;
    commit({ ...library, settings });
  };
  const changeTranspose = (v) => { setTranspose(v); persistSetting({ transpose: v }); };
  const changeCapo = (v) => { setCapo(v); persistSetting({ capo: v }); };
  const changeSpeed = (v) => { setSpeed(v); persistSetting({ speed: v }); };
  const resetToneCapo = () => { setTranspose(0); setCapo(0); persistSetting({ transpose: 0, capo: 0 }); };

  const displayShift = transpose - capo;
  const renderedLines = useMemo(() => {
    if (!selectedSong) return [];
    return selectedSong.body.split("\n").map((line, i) => {
      const raw = normalizeTimes(line);   // mantém [mm:ss] (usado pelo Modo Jogo)
      const text = stripTimes(raw);        // versão limpa (exibição)
      const tab = isTabOrStrum(text) || /^\s*\[tab\b/i.test(text) || /^\s*parte\s+\d+\s+de\s+\d+\s*$/i.test(text);
      return { key: i, raw, text, kind: classifyLine(text), tab };
    });
  }, [selectedSong]);

  // sincronização karaokê (tempos de palavra/linha) da música selecionada
  const karSync = useMemo(() => {
    const s = selectedSong && selectedSong.sync;
    if (!s || !Array.isArray(s.words) || !s.words.length) return null;
    const wordsByLine = {};
    for (const w of s.words) { (wordsByLine[w.li] = wordsByLine[w.li] || []).push(w); }
    Object.values(wordsByLine).forEach((arr) => arr.sort((a, b) => a.wi - b.wi));
    const anchors = (s.lines || []).slice().sort((a, b) => a.t0 - b.t0);
    const flat = s.words.slice().sort((a, b) => a.t - b.t);
    return { wordsByLine, anchors, flat };
  }, [selectedSong]);

  // tamanho da letra: a linha mais larga cabe na tela; abaixo do mínimo legível o app
  // quebra as linhas (mantendo cada acorde sobre a sílaba) em vez de encolher mais.
  const shownLines = useMemo(() => (hideTabs ? filterPerformance(renderedLines) : renderedLines), [renderedLines, hideTabs]);
  const wrapOn = mode === "free";                 // karaokê e jogo precisam das linhas originais
  const innerW = Math.max(0, Math.min(containerW || 0, 900) - 52);   // largura útil (padding da cifra = 26 + 26)
  const fitFs = useMemo(() => fitFontSize(innerW, widestLine(shownLines), wrapOn ? MIN_FIT : MIN_FONT), [innerW, shownLines, wrapOn]);
  const effFs = finalFontSize(fitFs, fontScale);
  const cols = colsFor(innerW, effFs);
  const displayLines = useMemo(() => (wrapOn && innerW ? wrapLines(shownLines, cols) : shownLines), [wrapOn, innerW, shownLines, cols]);
  // ---- rolagem inteligente ----
  // som esperado = cifra transposta (o capotraste muda só o formato dos acordes, não o som)
  const chordSeq = useMemo(() => buildChordSequence(renderedLines, transpose), [renderedLines, transpose]);
  const smartKey = smart.on && smart.pos >= 0 && chordSeq.seq[smart.pos] ? chordSeq.seq[smart.pos].key : null;
  useEffect(() => { if (followerRef.current) followerRef.current.update(chordSeq); }, [chordSeq]);
  const stopSmart = () => {
    if (followerRef.current) { followerRef.current.stop(); followerRef.current = null; }
    smartTargetRef.current = null;
    setSmart((m) => ({ ...m, on: false, status: "idle", hear: null }));
    if (levelRef.current) levelRef.current.style.width = "0%";
  };
  const startSmart = async () => {
    if (followerRef.current || smart.status === "starting") return;
    if (!micSupported()) { setSmart((m) => ({ ...m, status: "error", error: "Este navegador não permite usar o microfone." })); return; }
    if (!chordSeq.seq.length) { setSmart((m) => ({ ...m, status: "error", error: "Esta música não tem acordes para acompanhar." })); return; }
    setPlaying(false);
    setSmart({ on: false, status: "starting", pos: -1, hear: null, error: "" });
    try {
      const f = await startFollower({
        vocab: chordSeq.vocab, seq: chordSeq.seq, startPos: -1,
        onPos: (pos) => setSmart((m) => ({ ...m, pos })),
        onHear: (hear) => setSmart((m) => ({ ...m, hear })),
        onLevel: (rms, gate) => { if (levelRef.current) levelRef.current.style.width = Math.min(100, (rms / Math.max(gate * 4, 0.04)) * 100) + "%"; },
      });
      followerRef.current = f;
      setSmart({ on: true, status: "listening", pos: -1, hear: null, error: "" });
    } catch (e) {
      setSmart({ on: false, status: "error", pos: -1, hear: null, error: "Microfone bloqueado — precisa de https e da permissão do navegador." });
    }
  };
  // toque numa linha = "estou aqui": reposiciona (pode voltar atrás)
  const smartJumpToLine = (ln) => {
    if (!smart.on || !followerRef.current) return;
    const L = ln.ok != null ? ln.ok : ln.key;
    const from = ln.kind === "chord" ? L : L - 1;
    const idx = chordSeq.seq.findIndex((c) => c.key >= from);
    if (idx < 0) return;
    followerRef.current.jump(idx); smartBackRef.current = true; smartHoldRef.current = 0;
    setSmart((m) => ({ ...m, pos: idx }));
  };
  const smartReset = () => {
    if (followerRef.current) followerRef.current.jump(-1);
    smartBackRef.current = true; smartHoldRef.current = 0; smartTargetRef.current = 0;
    setSmart((m) => ({ ...m, pos: -1 }));
  };
  // alvo da rolagem: a linha do acorde atual fica a ~30% da altura da tela
  useEffect(() => {
    if (!smart.on || smart.pos < 0) return;
    const el = scrollRef.current, it = chordSeq.seq[smart.pos];
    if (!el || !it) return;
    const node = el.querySelector(`[data-lk="${it.key}"]`);
    if (!node) return;
    const y = node.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    smartTargetRef.current = Math.max(0, y - el.clientHeight * 0.3);
  }, [smart.on, smart.pos, chordSeq, effFs, cols, displayLines]);
  useEffect(() => {
    if (!smart.on) return;
    let raf = 0;
    const tick = () => {
      const el = scrollRef.current, t = smartTargetRef.current;
      if (el && t != null && performance.now() > smartHoldRef.current) {
        const cur = el.scrollTop, d = t - cur;
        if (d > 1) el.scrollTop = Math.ceil(cur + Math.max(1.5, d * 0.1));       // só avança (ceil: o celular arredonda para baixo)
        else if (d < -1 && smartBackRef.current) el.scrollTop = cur + Math.min(-1, d * 0.2);   // volta só após toque/reinício
        else if (Math.abs(d) <= 1) smartBackRef.current = false;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [smart.on]);
  useEffect(() => () => { if (followerRef.current) { followerRef.current.stop(); followerRef.current = null; } }, []);

  // pinça (2 dedos) na cifra -> muda o tamanho da fonte
  const pinchDist = (m) => { const p = [...m.values()]; return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); };
  const onCifraDown = (e) => { smartHoldRef.current = performance.now() + 2500; cifraPtrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (cifraPtrs.current.size === 2) cifraPinch.current = { d0: pinchDist(cifraPtrs.current), s0: fontScale }; };
  const onCifraMove = (e) => {
    if (!cifraPtrs.current.has(e.pointerId)) return;
    cifraPtrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (cifraPtrs.current.size >= 2 && cifraPinch.current) {
      e.preventDefault();
      const ns = cifraPinch.current.s0 * (pinchDist(cifraPtrs.current) / (cifraPinch.current.d0 || 1));
      setFontScale(Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, ns)) * 20) / 20);
    }
  };
  const onCifraUp = (e) => { cifraPtrs.current.delete(e.pointerId); if (cifraPtrs.current.size < 2) cifraPinch.current = null; };

  useEffect(() => {
    const el = scrollRef.current; if (!el) return;
    setContainerW(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => { for (const e of entries) setContainerW(e.contentRect.width); });
    ro.observe(el); return () => ro.disconnect();
  }, [view, currentAlbumId, selected]);

  useEffect(() => {
    if (!playing) return;
    const el = scrollRef.current; if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) el.scrollTop = 0;
    // posição em ponto flutuante: a parte inteira vai no scrollTop e a fração num
    // translate da cifra (GPU) → movimento contínuo mesmo em velocidade baixa
    const inner = el.firstElementChild;
    // pos = posição desejada (fracionária); back = o scrollTop que o navegador aceitou
    // (no celular ele arredonda para o pixel da tela, ex.: 4,95 em vez de 5 → nunca
    // usar esse valor para recalcular pos, senão a rolagem trava)
    let last = performance.now(), pos = el.scrollTop, back = el.scrollTop, want = -1;
    const step = (now) => {
      const dt = Math.min(100, now - last); last = now;
      if (Math.abs(el.scrollTop - back) > 2) { pos = el.scrollTop; want = -1; }   // a pessoa rolou com o dedo
      back = el.scrollTop;
      pos += (speed * 28 * dt) / 1000;
      const ip = Math.floor(pos);
      if (ip !== want) { want = ip; el.scrollTop = ip; back = el.scrollTop; }
      if (inner) inner.style.transform = `translate3d(0,${-Math.max(-2, Math.min(3, pos - back)).toFixed(3)}px,0)`;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) { setPlaying(false); return; }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(rafRef.current); if (inner) inner.style.transform = ""; };
  }, [playing, speed]);

  /* palco: tela sempre acesa e teclas de pedal Bluetooth */
  const inSong = view === "album" && !!selectedSong;
  const curSid = inSong ? selectedSong.sid : null;
  useEffect(() => {
    if (!curSid) return undefined;
    setLastSong(curSid); try { localStorage.setItem("palco:lastSong", curSid); } catch (e) {}
    let pending = 0, open = 0, counted = false;
    const flush = () => { if (pending > 0) { const p = pending; pending = 0; setUsage((u) => addTime(u, p)); } };
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      pending += 5; open += 5;
      if (!counted && open >= MIN_PLAY_SECS) { counted = true; setUsage((u) => addPlay(u, curSid)); }
      if (pending >= 30) flush();
    }, 5000);
    return () => { clearInterval(t); flush(); };
  }, [curSid]);
  const anyModal = !!(tunerOpen || metroOpen || rename || mediasAllOpen || confirmAlbumDel || pickerOpen);
  // tela acesa enquanto a cifra está aberta, ou durante apresentação/gravação
  useEffect(() => {
    if (!inSong && !session && !recOn) return;
    return keepScreenAwake();
  }, [inSong, session, recOn]);
  // pedal: próxima/anterior = rola uma "página"; espaço/enter = liga/pausa a rolagem
  const pedalRef = useRef(null);
  pedalRef.current = { inSong, anyModal, mode };
  useEffect(() => {
    const onKey = (e) => {
      const st = pedalRef.current;
      if (!st.inSong || st.anyModal || st.mode !== "free" || isTyping(e.target)) return;
      const act = pedalAction(e); if (!act) return;
      e.preventDefault();
      if (act === "toggle") { setPlaying((v) => !v); return; }
      const el = scrollRef.current; if (!el) return;
      const page = Math.max(120, el.clientHeight * 0.8) * (act === "next" ? 1 : -1);
      setPlaying(false); accRef.current = 0;
      el.scrollBy({ top: page, behavior: "smooth" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* navegação */
  // cifra aberta direto da Início/busca/mais tocadas: voltar leva para a Início (sem passar pela lista do álbum)
  const directOpenRef = useRef(false);
  const openAlbum = (id) => { directOpenRef.current = false; setCurrentAlbumId(id); setSelected(isMobileNow() ? null : 0); setView("album"); resetSongState(); };
  const openSong = (idx) => { directOpenRef.current = false; setSelected(idx); resetSongState(); };
  const openSongRef = (albumId, idx) => { directOpenRef.current = true; setCurrentAlbumId(albumId); setView("album"); setQuery(""); setSearchFocused(false); setTimeout(() => setSelected(idx), 0); resetSongState(); };
  const resetSongState = () => { setPlaying(false); accRef.current = 0; setPopovers([]); if (scrollRef.current) scrollRef.current.scrollTop = 0; };
  const leaveSong = () => { if (directOpenRef.current) { directOpenRef.current = false; backToAlbums(); } else backToSongs(); };
  const backToSongs = () => { setPlaying(false); setSelected(null); setPopovers([]); };
  const backToAlbums = () => {
    setPlaying(false); setSelected(null); setPopovers([]);
    if (isSetlistCtx) { setOpenSetId(currentAlbumId.slice(4)); setCurrentAlbumId(null); setView("setlist"); }
    else { setCurrentAlbumId(null); setView("albums"); }
  };
  const openSetlistSong = (slId, sid) => {
    directOpenRef.current = false; setCurrentAlbumId("set:" + slId); setView("album"); setQuery(""); resetSongState();
    const sl = (library.setlists || []).find((s) => s.id === slId);
    let pos = 0, k = 0;
    if (sl) for (const part of [(sl.parts && sl.parts[0]) || [], (sl.parts && sl.parts[1]) || []]) for (const r of part) {
      if (songIndex.has(r.s)) { if (r.s === sid) pos = k; k++; }
    }
    setTimeout(() => setSelected(pos), 0);
  };
  const resetScroll = () => { setPlaying(false); accRef.current = 0; if (scrollRef.current) scrollRef.current.scrollTo({ top: 0, behavior: "smooth" }); };
  // força buscar a versão mais nova (burla o cache do navegador trocando a query da URL)
  const forceUpdate = () => { try { location.replace(location.origin + location.pathname + "?v=" + Date.now()); } catch (e) { location.reload(); } };
  // mídias: tocar / baixar / apagar
  const playMedia = (m) => {
    if (mediaUrl) { try { URL.revokeObjectURL(mediaUrl.url); } catch (e) {} }
    if (mediaUrl && mediaUrl.id === m.id) { setMediaUrl(null); return; } // toggle
    try { setMediaUrl({ id: m.id, url: URL.createObjectURL(m.blob) }); } catch (e) {}
  };
  const canShare = typeof navigator !== "undefined" && !!navigator.share && !!navigator.canShare;
  const shareMedia = async (m) => {
    try {
      const stamp = new Date(m.ts).toISOString().slice(0, 16).replace("T", "_").replace(":", "h");
      const file = new File([m.blob], `${m.name}-${stamp}.${m.ext}`, { type: (m.mime || "").split(";")[0] });
      if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: m.name });
      else downloadMedia(m);
    } catch (e) { /* cancelado pelo usuário */ }
  };
  const downloadMedia = (m) => {
    try {
      const url = URL.createObjectURL(m.blob);
      const stamp = new Date(m.ts).toISOString().slice(0, 16).replace("T", "_").replace(":", "h");
      const a = document.createElement("a"); a.href = url; a.download = `${m.name}-${stamp}.${m.ext}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (e) {}
  };
  const deleteMedia = (id) => {
    if (mediaUrl && mediaUrl.id === id) { try { URL.revokeObjectURL(mediaUrl.url); } catch (e) {} setMediaUrl(null); }
    setMedias((m) => m.filter((x) => x.id !== id)); setPendingMediaDel(null);
    idbDeleteRec(id).catch(() => {});
  };
  const mediaItemView = (m) => (
    <div key={m.id} style={S.mediaItem}>
      <div style={S.mediaRow}>
        <span style={S.mediaIcon}>{m.kind === "video" ? <Video size={16} color={C.amber} strokeWidth={2} /> : <Mic size={16} color={C.amber} strokeWidth={2} />}</span>
        <span style={S.mediaMeta}><span style={S.mediaName}>{m.name}</span><span style={S.mediaSub}>{new Date(m.ts).toLocaleDateString("pt-BR")} {new Date(m.ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · {fmtMMSS(m.durSec)} · {fmtBytes(m.size)}</span></span>
        <div style={S.mediaActions}>
          <button className="palco-btn palco-icon" style={S.mediaBtn} onClick={() => playMedia(m)} title="Reproduzir">{mediaUrl && mediaUrl.id === m.id ? <Square size={14} strokeWidth={2.3} /> : <Play size={15} strokeWidth={2.2} fill="currentColor" />}</button>
          {canShare && <button className="palco-btn palco-icon" style={S.mediaBtn} onClick={() => shareMedia(m)} title="Compartilhar (WhatsApp…)"><Share2 size={15} strokeWidth={2.1} /></button>}
          <button className="palco-btn palco-icon" style={S.mediaBtn} onClick={() => downloadMedia(m)} title="Baixar"><Download size={15} strokeWidth={2.1} /></button>
          {pendingMediaDel === m.id ? (
            <>
              <button className="palco-btn" style={S.confirmYes} onClick={() => deleteMedia(m.id)} title="Confirmar exclusão"><Check size={13} strokeWidth={2.6} /></button>
              <button className="palco-btn" style={S.confirmNo} onClick={() => setPendingMediaDel(null)} title="Cancelar"><X size={13} strokeWidth={2.6} /></button>
            </>
          ) : (
            <button className="palco-btn palco-icon palco-trash" style={S.mediaBtn} onClick={() => setPendingMediaDel(m.id)} title="Apagar"><Trash2 size={14} strokeWidth={2} /></button>
          )}
        </div>
      </div>
      {mediaUrl && mediaUrl.id === m.id && (
        m.kind === "video"
          ? <video src={mediaUrl.url} controls autoPlay playsInline style={S.mediaPlayerVideo} />
          : <audio src={mediaUrl.url} controls autoPlay style={S.mediaPlayerAudio} />
      )}
    </div>
  );

  // --- Voltar do celular (gesto/botão): navega dentro do app em vez de fechar ---
  const navRef = useRef({});
  navRef.current = { view, selected, isSetlistCtx, openSetId, tunerOpen, rename, coverFor, popovers, editSet, recOn };
  const doPopBack = () => {
    const st = navRef.current;
    if (st.popovers && st.popovers.length) { setPopovers([]); return; }
    if (st.tunerOpen) { setTunerOpen(false); return; }
    if (st.rename) { setRename(null); return; }
    if (st.coverFor) { setCoverFor(null); return; }
    if (st.view === "album") { if (st.selected != null) leaveSong(); else backToAlbums(); return; }
    if (st.view === "setlist") { setOpenSetId(null); setView("albums"); return; }
    if (st.view === "setlist-edit") { setEditSet(null); setView(st.openSetId ? "setlist" : "albums"); return; }
    if (st.view === "sessions" || st.view === "import") { setView("albums"); return; }
  };
  const canPopBack = () => {
    const st = navRef.current;
    if (st.popovers && st.popovers.length) return true;
    if (st.tunerOpen || st.rename || st.coverFor) return true;
    return st.view === "album" || st.view === "setlist" || st.view === "setlist-edit" || st.view === "sessions" || st.view === "import";
  };
  useEffect(() => {
    try { window.history.pushState({ palco: true }, ""); } catch (e) {}
    const onPop = () => {
      if (canPopBack()) { doPopBack(); try { window.history.pushState({ palco: true }, ""); } catch (e) {} }
      else if (navRef.current.recOn) { setConfirmLeaveRec(true); try { window.history.pushState({ palco: true }, ""); } catch (e) {} } // gravando: segura e pergunta
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /* importação */
  const goImport = () => { setView("import"); setPreview(null); setImportErr(""); setLibMsg(""); };
  const onPdfFile = async (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    setPdfBusy(true); setImportErr(""); setPreview(null);
    try {
      const text = await extractPdfText(file);
      const cleaned = cleanCifraClub(text);
      if (!cleaned.replace(/^Título:.*$/m, "").trim()) throw new Error("vazio");
      setRaw(cleaned);
    } catch (err) {
      setImportErr("Não consegui ler o PDF (o leitor precisa de internet, ou o arquivo é uma imagem). Tente colar o texto.");
    }
    setPdfBusy(false);
    if (pdfInputRef.current) pdfInputRef.current.value = "";
  };
  const normalizeLink = (u) => {
    u = (u || "").trim();
    if (/github\.com\/.+\/blob\//.test(u)) return u.replace("github.com", "raw.githubusercontent.com").replace("/blob/", "/");
    if (/dropbox\.com/.test(u)) return u.includes("dl=") ? u.replace(/dl=0/, "dl=1") : u + (u.includes("?") ? "&" : "?") + "dl=1";
    return u;
  };
  const importFromLink = async () => {
    const url = normalizeLink(linkUrl);
    if (!/^https?:\/\//i.test(url)) { setImportErr("Cole um link http(s) válido para um arquivo de texto."); return; }
    setLinkBusy(true); setImportErr(""); setPreview(null);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("http " + res.status);
      const text = await res.text();
      if (!text.trim()) throw new Error("vazio");
      setRaw(text);
      const parsed = parseSongs(text);
      if (!parsed.length) setImportErr("Baixei o arquivo, mas não achei cifras no formato esperado (use 'Título:' e '---' entre as músicas).");
      else { setPreview(parsed); if (!albumName.trim()) setAlbumName(`Álbum ${library.albums.length + 1}`); }
    } catch (err) {
      setImportErr("Não consegui baixar esse link (provável bloqueio de CORS do site). Funciona bem com GitHub Gist (botão Raw), GitHub raw e Dropbox. Google Drive não abre por link direto.");
    }
    setLinkBusy(false);
  };
  const processImport = () => {
    const parsed = parseSongs(raw);
    if (!parsed.length) { setImportErr("Não encontrei nenhuma música. Confira se cada bloco começa com 'Título:' ou tem 'Tuning:' (Ultimate Guitar)."); setPreview(null); return; }
    setImportErr(""); setPreview(parsed);
    if (!albumName.trim()) setAlbumName(`Álbum ${library.albums.length + 1}`);
  };
  const saveNewAlbum = () => {
    if (!preview) return;
    const album = { id: `al_${Date.now()}`, name: albumName.trim() || `Álbum ${library.albums.length + 1}`, createdAt: Date.now(), songs: preview.map((s) => ({ id: newSongId(), title: s.title, body: s.body })) };
    commit({ ...library, albums: [...library.albums, album] });
    setRaw(""); setPreview(null); setAlbumName(""); setCurrentAlbumId(album.id); setSelected(isMobileNow() ? null : 0); setView("album"); resetSongState();
  };
  const appendToAlbum = (id) => {
    if (!preview) return;
    const next = { ...library, albums: library.albums.map((a) => a.id === id ? { ...a, songs: [...a.songs, ...preview.map((s) => ({ id: newSongId(), title: s.title, body: s.body }))] } : a) };
    commit(next); setRaw(""); setPreview(null); setAlbumName(""); setCurrentAlbumId(id); setSelected(isMobileNow() ? null : 0); setView("album"); resetSongState();
  };
  const deleteAlbum = (id) => {
    const al = library.albums.find((a) => a.id === id);
    const ids = al ? (al.songs || []).map((s) => s.id).filter(Boolean) : [];
    commit(dropSongRefs({ ...library, albums: library.albums.filter((a) => a.id !== id) }, ids));
    setPendingDelete(null); if (currentAlbumId === id) backToAlbums();
  };

  /* favoritos */
  const toggleFav = (albumId, idx) => {
    const k = favKey(albumId, idx);
    const has = (library.favorites || []).includes(k);
    const favs = has ? library.favorites.filter((x) => x !== k) : [...(library.favorites || []), k];
    commit({ ...library, favorites: favs });
  };

  /* backup */
  const exportLibrary = () => {
    try {
      const blob = new Blob([JSON.stringify(library, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `palco-biblioteca-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
      setLibMsg("Backup gerado — guarde o arquivo .json.");
    } catch (e) { setLibMsg("Não consegui gerar o backup."); }
  };
  const triggerImport = () => fileInputRef.current && fileInputRef.current.click();
  const importLibraryFile = (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawParsed = JSON.parse(reader.result);
        if (!rawParsed || !Array.isArray(rawParsed.albums)) throw new Error();
        const parsed = migrateLibrary(rawParsed);
        const byId = new Map(library.albums.map((a) => [a.id, a]));
        for (const a of parsed.albums) if (a && a.id && Array.isArray(a.songs)) byId.set(a.id, a);
        const favs = Array.from(new Set([...(library.favorites || []), ...((parsed.favorites) || [])]));
        const settings = { ...(library.settings || {}), ...(parsed.settings || {}) };
        const sessById = new Map((library.sessions || []).map((s) => [s.id, s]));
        for (const s of parsed.sessions || []) if (s && s.id) sessById.set(s.id, s);
        const sessions = [...sessById.values()].sort((a, b) => (b.start || 0) - (a.start || 0));
        const slById = new Map((library.setlists || []).map((s) => [s.id, s]));
        for (const s of parsed.setlists || []) if (s && s.id) slById.set(s.id, s);
        const setlists = [...slById.values()];
        commit({ ...emptyLibrary(), albums: [...byId.values()], favorites: favs, settings, sessions, setlists });
        setLibMsg(`Biblioteca restaurada — ${parsed.albums.length} ${parsed.albums.length === 1 ? "álbum" : "álbuns"}.`);
      } catch (err) { setLibMsg("Arquivo inválido. Use um backup .json do Palco."); }
      if (fileInputRef.current) fileInputRef.current.value = "";
    };
    reader.readAsText(file);
  };

  /* clique no acorde -> abre mais um diagrama (vários ao mesmo tempo) */
  const onChordTap = (name, e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(8, Math.min(window.innerWidth - 130, r.left + r.width / 2 - 59));
    const y = Math.max(56, Math.min(window.innerHeight - 190, r.bottom + 6));
    const id = "pop_" + Date.now() + "_" + Math.round(Math.random() * 1e6);
    setPopovers((p) => [...p, { id, name, x, y }]);
  };
  const closePopover = (id) => setPopovers((p) => p.filter((q) => q.id !== id));
  const movePopover = (id, x, y) => setPopovers((p) => p.map((q) => (q.id === id ? { ...q, x, y } : q)));

  /* busca */
  // busca: todas as cifras (mais recentes primeiro); ao digitar, mostra as que começam com o texto
  const results = useMemo(() => {
    const all = [];
    for (const al of library.albums) (al.songs || []).forEach((s, i) => all.push({ albumId: al.id, albumName: al.name, idx: i, title: s.title, created: al.createdAt || 0 }));
    all.sort((a, b) => (b.created - a.created) || (b.idx - a.idx));
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 250);
    const starts = (t) => { const tl = (t || "").toLowerCase(); return tl.startsWith(q) || tl.split(/\s+/).some((w) => w.startsWith(q)); };
    return all.filter((s) => starts(s.title) || (s.albumName || "").toLowerCase().startsWith(q)).slice(0, 120);
  }, [query, library.albums]);

  /* ===================== Modo Karaokê: controle ===================== */
  const stopKar = () => {
    if (karRafRef.current) { cancelAnimationFrame(karRafRef.current); karRafRef.current = null; }
    try { if (audioElRef.current) audioElRef.current.pause(); } catch (e) {}
    try { if (ytRef.current && ytRef.current.pauseVideo) ytRef.current.pauseVideo(); } catch (e) {}
  };
  const teardownKar = () => {
    stopKar();
    try { if (ytRef.current && ytRef.current.destroy) ytRef.current.destroy(); } catch (e) {}
    ytRef.current = null;
    try { if (ytDivRef.current) ytDivRef.current.innerHTML = ""; } catch (e) {}
    try { if (audioElRef.current) { audioElRef.current.removeAttribute("src"); audioElRef.current.load(); } } catch (e) {}
    if (karObjUrl.current) { try { URL.revokeObjectURL(karObjUrl.current); } catch (e) {} karObjUrl.current = null; }
  };
  const switchMode = (m) => {
    if (m === mode) return;
    setTunerOpen(false); setPlaying(false); stopKar();
    setMode(m);
  };

  // "relógio" da fonte ativa (YouTube tem prioridade se existir)
  const karClock = () => {
    const yt = ytRef.current;
    if (yt && yt.getCurrentTime) { try { return { t: yt.getCurrentTime(), dur: yt.getDuration() || 0 }; } catch (e) { return { t: 0, dur: 0 }; } }
    const a = audioElRef.current;
    if (a && a.duration) return { t: a.currentTime, dur: a.duration };
    return { t: 0, dur: 0 };
  };
  // mede a posição Y de cada linha sincronizada (p/ rolagem que segue as linhas)
  const measureKarLines = () => {
    const el = scrollRef.current; if (!el || !karSync) return;
    const cTop = el.getBoundingClientRect().top, base = el.scrollTop;
    const ys = {};
    for (const a of karSync.anchors) {
      const node = lineEls.current[a.li];
      if (node) ys[a.li] = node.getBoundingClientRect().top - cTop + base;
    }
    lineYRef.current = ys;
  };
  // sincroniza a rolagem da cifra ao tempo da música
  const startKarLoop = () => {
    cancelAnimationFrame(karRafRef.current);
    if (karSync) requestAnimationFrame(() => measureKarLines());
    let lastUI = -1;
    const loop = () => {
      const { t, dur } = karClock();
      const el = scrollRef.current;
      if (el) {
        const max = el.scrollHeight - el.clientHeight;
        if (max > 0) {
          let target = null;
          const ys = lineYRef.current, an = karSync && karSync.anchors;
          if (an && an.length && ys) {
            const H = el.clientHeight * 0.40;
            if (t <= an[0].t0) target = (ys[an[0].li] || 0) - H;
            else if (t >= an[an.length - 1].t0) target = (ys[an[an.length - 1].li] || 0) - H;
            else {
              let k = 0; while (k < an.length - 1 && an[k + 1].t0 <= t) k++;
              const y0 = ys[an[k].li] || 0, y1 = ys[an[k + 1].li] != null ? ys[an[k + 1].li] : y0;
              const span = (an[k + 1].t0 - an[k].t0) || 1;
              const p = Math.max(0, Math.min(1, (t - an[k].t0) / span));
              target = y0 + (y1 - y0) * p - H;
            }
          } else if (dur > 0) {
            target = (t / dur) * max;
          }
          if (target != null) el.scrollTop = Math.max(0, Math.min(max, target));
        }
      }
      if (Math.abs(t - lastUI) >= 0.08) { lastUI = t; setKar((k) => ({ ...k, time: t, dur: dur || k.dur })); }
      karRafRef.current = requestAnimationFrame(loop);
    };
    karRafRef.current = requestAnimationFrame(loop);
  };
  const karApplyAudio = () => {
    try { if (audioElRef.current) { audioElRef.current.muted = karMuted; audioElRef.current.volume = karVol; } } catch (e) {}
    try { if (ytRef.current && ytRef.current.setVolume) { karMuted ? ytRef.current.mute() : ytRef.current.unMute(); ytRef.current.setVolume(Math.round(karVol * 100)); } } catch (e) {}
  };

  // ---- fonte: arquivo local ----
  const pickAudioFile = () => audioFileRef.current && audioFileRef.current.click();
  const onAudioFileChange = (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    teardownKar(); setKarError("");
    const url = URL.createObjectURL(file); karObjUrl.current = url;
    setKar((k) => ({ ...k, src: "file", url: "", fileName: file.name, ready: false, playing: false, dur: 0, time: 0 }));
    requestAnimationFrame(() => { const a = audioElRef.current; if (a) { a.src = url; a.muted = karMuted; a.volume = karVol; a.load(); } });
    if (audioFileRef.current) audioFileRef.current.value = "";
  };

  // ---- fonte: YouTube ----
  const persistYoutube = (url) => {
    if (!selKey) return;
    const settings = { ...(library.settings || {}) };
    settings[selKey] = { ...(settings[selKey] || {}), youtube: url };
    commit({ ...library, settings });
  };
  const loadYoutube = async (rawUrl) => {
    const id = ytId(rawUrl);
    if (!id) { setKarError("Link do YouTube inválido. Cole a URL completa do vídeo."); return; }
    teardownKar(); setKarError("");
    setKar((k) => ({ ...k, src: "youtube", url: rawUrl, fileName: "", ready: false, playing: false, dur: 0, time: 0 }));
    persistYoutube(rawUrl);
    try {
      const YT = await loadYTApi();
      requestAnimationFrame(() => {
        if (!ytDivRef.current) return;
        ytDivRef.current.innerHTML = "";
        const host = document.createElement("div");
        host.style.width = "100%"; host.style.height = "100%";
        ytDivRef.current.appendChild(host);
        ytRef.current = new YT.Player(host, {
          videoId: id, width: "100%", height: "100%",
          playerVars: { rel: 0, playsinline: 1, modestbranding: 1 },
          events: {
            onReady: (ev) => { try { karMuted ? ev.target.mute() : ev.target.unMute(); ev.target.setVolume(Math.round(karVol * 100)); } catch (e) {} setKar((k) => ({ ...k, ready: true, dur: ev.target.getDuration() || 0 })); },
            onStateChange: (ev) => {
              if (ev.data === 1) { setKar((k) => ({ ...k, playing: true })); startKarLoop(); }
              else if (ev.data === 2 || ev.data === 0) { setKar((k) => ({ ...k, playing: false })); if (ev.data === 0) cancelAnimationFrame(karRafRef.current); }
            },
          },
        });
      });
    } catch (e) { setKarError("Não consegui carregar o player do YouTube (precisa de internet)."); }
  };

  // ---- transporte do karaokê ----
  const karToggle = () => {
    if (ytRef.current && ytRef.current.playVideo) { kar.playing ? ytRef.current.pauseVideo() : ytRef.current.playVideo(); return; }
    const a = audioElRef.current; if (!a) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  };
  const karSeek = (frac) => {
    const { dur } = karClock(); const d = dur || kar.dur || 0; const target = frac * d;
    if (ytRef.current && ytRef.current.seekTo) ytRef.current.seekTo(target, true);
    else if (audioElRef.current) audioElRef.current.currentTime = target;
    const el = scrollRef.current;
    if (el) { const max = el.scrollHeight - el.clientHeight; if (max > 0) el.scrollTop = Math.max(0, Math.min(max, frac * max)); }
    setKar((k) => ({ ...k, time: target }));
  };
  const changeKarSource = () => { teardownKar(); setKar((k) => ({ ...k, src: "none", ready: false, playing: false, time: 0, dur: 0 })); };

  // ---- editar/renomear (música ou álbum) / importar cifra ----
  const patchSong = (albumId, idx, patch) => {
    commit({ ...library, albums: library.albums.map((a) => a.id === albumId ? { ...a, songs: a.songs.map((s, i) => i === idx ? { ...s, ...patch } : s) } : a) });
  };
  const patchAlbum = (albumId, patch) => {
    commit({ ...library, albums: library.albums.map((a) => a.id === albumId ? { ...a, ...patch } : a) });
  };
  const commitRename = () => {
    if (!rename) return;
    const name = (rename.value || "").trim();
    if (!name) { setRename(null); return; }
    if (rename.kind === "album") patchAlbum(rename.albumId, { name });
    else patchSong(rename.albumId, rename.idx, { title: name });
    setRename(null);
  };
  // troca duas músicas de posição (favorito, ajustes e setlists seguem a música pelo id)
  const swapSongs = (albumId, i, j) => {
    const al = library.albums.find((a) => a.id === albumId); if (!al) return;
    if (i < 0 || j < 0 || i >= al.songs.length || j >= al.songs.length || i === j) return;
    const songs = al.songs.slice(); const tmp = songs[i]; songs[i] = songs[j]; songs[j] = tmp;
    const albums = library.albums.map((a) => a.id === albumId ? { ...a, songs } : a);
    commit({ ...library, albums });
    setSelected((sel) => (sel === i ? j : sel === j ? i : sel));
  };
  const moveSong = (di, dir) => {
    const a = displaySongs[di], b = displaySongs[di + dir];
    if (!a || !b || a.fav !== b.fav) return;     // reordena só dentro do mesmo grupo (favoritas/restante)
    swapSongs(a.albumId, a.idx, b.idx);
  };
  const deleteSong = (albumId, idx) => {
    const al = library.albums.find((x) => x.id === albumId); if (!al) return;
    const albums = library.albums.map((x) => x.id === albumId ? { ...x, songs: x.songs.filter((_, i) => i !== idx) } : x);
    // mantém setlists e sessões (antes eram descartados ao apagar uma música)
    const gone = al.songs[idx] && al.songs[idx].id;
    commit(dropSongRefs({ ...library, albums }, gone ? [gone] : []));
    setPendingSongDel(null);
    setSelected((sel) => (sel == null ? sel : sel === idx ? null : sel > idx ? sel - 1 : sel));
  };
  const importIntoSong = () => {
    if (!selectedSong || !songImportRaw.trim()) return;
    const raw = songImportRaw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const multi = (raw.match(/^\s*tuning\s*:\s*eb/gim) || []).length >= 2;
    let body, t = null;
    if (multi) body = parseSongs(raw).map((p) => p.body).filter(Boolean).join("\n\n");
    else if (isCifraClub(raw)) { const p = parseSimple(cleanCifraClubText(raw))[0]; body = p ? p.body : ""; t = p ? p.title : null; }
    else { body = cleanUGSong(raw); t = ugTitle(raw); }
    if (!body || !body.trim()) body = raw.trim();
    const patch = { body };
    if (t) patch.title = t;                     // auto-renomeia com o nome real da música
    patchSong(selectedSong.albumId, selectedSong.idx, patch);
    setSongImportRaw("");
  };

  // ---- sessões de apresentação (cronômetro + registro do setlist) ----
  // grava áudio (microfone) ou vídeo (câmera+microfone); best-effort, não interrompe a navegação
  const startRecording = async (kind = "audio") => {
    if (recRef.current) return;                 // já há uma gravação em curso
    setRecError("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") { setRecError("Gravação não suportada neste navegador."); return; }
    const wantVideo = kind === "video";
    try {
      // áudio vem do microfone compartilhado (o mesmo da rolagem inteligente e do afinador)
      const mic = await acquireMic();
      let cam = null, stream = mic;
      if (wantVideo) {
        try {
          cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } } });
        } catch (err) { releaseMic(); throw err; }
        stream = new MediaStream([...mic.getAudioTracks(), ...cam.getVideoTracks()]);
      }
      const cands = wantVideo
        ? ["video/mp4;codecs=h264,aac", "video/mp4", "video/webm;codecs=h264,opus", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
        : ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"];
      let mime = "";
      for (const m of cands) { if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { mime = m; break; } }
      const opts = mime ? { mimeType: mime } : {};
      if (wantVideo) opts.videoBitsPerSecond = 2500000; // leve o bastante para o WhatsApp
      const recorder = new MediaRecorder(stream, opts);
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.start(1000);
      recRef.current = { stream, cam, recorder, chunks, mime: recorder.mimeType || mime || (wantVideo ? "video/webm" : "audio/webm"), kind, startMs: Date.now() };
      recPausedRef.current = false; setRecPaused(false);
      setRecKind(kind); setRecSec(0); setRecOn(true);
    } catch (e) { setRecError(wantVideo ? "Câmera/microfone bloqueados — precisa de https e permissão." : "Microfone bloqueado — segue sem gravar (precisa de https/permissão)."); }
  };
  const stopRecordingAndSave = (nm) => {
    const r = recRef.current; recRef.current = null; setRecOn(false); setRecKind(null); recPausedRef.current = false; setRecPaused(false);
    if (r && recPreviewRef.current) { try { recPreviewRef.current.srcObject = null; } catch (e) {} }
    if (!r) return;
    const stopStream = () => { try { if (r.cam) r.cam.getTracks().forEach((t) => t.stop()); } catch (e) {} releaseMic(); };
    if (r.recorder && r.recorder.state !== "inactive") {
      r.recorder.onstop = () => {
        try {
          const blob = new Blob(r.chunks, { type: r.mime });
          if (blob.size > 0) {
            const ext = r.kind === "video" ? (r.mime.includes("mp4") ? "mp4" : "webm") : (r.mime.includes("mp4") ? "m4a" : r.mime.includes("ogg") ? "ogg" : "webm");
            const prefix = r.kind === "video" ? "video" : "gravacao";
            const clean = ((nm || "apresentacao").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "apresentacao");
            const ts = Date.now();
            const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "h");
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a"); a.href = url; a.download = `${prefix}-${clean}-${stamp}.${ext}`;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 3000);
            // guarda também nas Mídias (dentro do app)
            const rec = { id: "rec_" + ts, name: `${prefix}-${clean}`, kind: r.kind, mime: r.mime, ext, ts, durSec: Math.round((ts - (r.startMs || ts)) / 1000), size: blob.size, blob };
            idbSaveRec(rec).then(() => setMedias((m) => [rec, ...m])).catch(() => {});
          }
        } catch (e) {}
        stopStream();
      };
      try { r.recorder.stop(); } catch (e) { stopStream(); }
    } else stopStream();
  };

  const startSession = () => {
    const name = (sessionName || "").trim() || "Apresentação";
    sessionRef.current = { songStart: Date.now(), curKey: selKey, curMeta: selectedSong ? { albumId: selectedSong.albumId, idx: selectedSong.idx, sid: selectedSong.sid, title: selectedSong.title } : null, songs: {} };
    setSession({ name, startMs: Date.now() });
    setClockRun(true); setClockSec(0);
    startRecording();
  };
  const endSession = () => {
    if (!session) { setClockRun(false); stopRecordingAndSave(null); return; }
    const r = sessionRef.current, now = Date.now();
    if (r.curKey != null && r.curMeta) {
      const e = r.songs[r.curKey] || (r.songs[r.curKey] = { ...r.curMeta, secs: 0 });
      e.secs += (now - r.songStart) / 1000;
    }
    const songs = Object.values(r.songs).map((s) => ({ albumId: s.albumId, idx: s.idx, sid: s.sid, title: s.title, secs: Math.round(s.secs) })).filter((s) => s.secs > 0).sort((a, b) => b.secs - a.secs);
    const rec = { id: "ses_" + now, name: session.name, start: session.startMs, end: now, durSec: Math.round((now - session.startMs) / 1000), songs };
    commit({ ...library, sessions: [rec, ...(library.sessions || [])] });
    sessionRef.current = { songStart: 0, curKey: null, curMeta: null, songs: {} };
    stopRecordingAndSave(session.name);
    setSession(null); setClockRun(false); setClockSec(0); setSessionName("");
  };
  const deleteSession = (id) => commit({ ...library, sessions: (library.sessions || []).filter((s) => s.id !== id) });

  // ---- setlists (organização da apresentação em 2 partes) ----
  const setlists = library.setlists || [];
  const resolveRef = (r) => { const e = r && songIndex.get(r.s); return e ? { albumId: e.albumId, idx: e.idx, sid: e.song.id, title: e.song.title, album: e.album.name, dur: songDurSec(e.song) } : null; };
  const partDur = (refs) => (refs || []).reduce((sum, r) => { const x = resolveRef(r); return sum + (x ? x.dur : 0); }, 0);
  const setlistDur = (sl) => partDur(sl.parts && sl.parts[0]) + partDur(sl.parts && sl.parts[1]);
  const setlistCount = (sl) => ((sl.parts && sl.parts[0]) ? sl.parts[0].length : 0) + ((sl.parts && sl.parts[1]) ? sl.parts[1].length : 0);
  const resetHist = () => { editHist.current = { past: [], future: [] }; setHistVer(0); };
  const newSetlist = () => { resetHist(); setEditSet({ id: "set_" + Date.now(), name: "", parts: [[], []] }); setEditPart(0); setView("setlist-edit"); };
  const editSetlist = (sl) => { resetHist(); setEditSet({ id: sl.id, name: sl.name, parts: [(sl.parts && sl.parts[0]) ? [...sl.parts[0]] : [], (sl.parts && sl.parts[1]) ? [...sl.parts[1]] : []] }); setEditPart(0); setView("setlist-edit"); };
  const saveSetlist = () => {
    if (!editSet) return;
    const rec = { id: editSet.id, name: (editSet.name || "").trim() || "Setlist", parts: editSet.parts };
    const exists = setlists.some((s) => s.id === editSet.id);
    commit({ ...library, setlists: exists ? setlists.map((s) => s.id === editSet.id ? rec : s) : [...setlists, rec] });
    setEditSet(null); setOpenSetId(rec.id); setView("setlist");
  };
  const deleteSetlist = (id) => { commit({ ...library, setlists: setlists.filter((s) => s.id !== id) }); setView("albums"); };
  // histórico do editor (undo/redo)
  const snapEdit = (e) => { editHist.current.past.push(e); if (editHist.current.past.length > 60) editHist.current.past.shift(); editHist.current.future = []; setHistVer((v) => v + 1); };
  const mutateEdit = (producer) => setEditSet((e) => { if (!e) return e; snapEdit(e); return producer(e); });
  const undoEdit = () => setEditSet((e) => { const h = editHist.current; if (!h.past.length) return e; h.future.push(e); setHistVer((v) => v + 1); return h.past.pop(); });
  const redoEdit = () => setEditSet((e) => { const h = editHist.current; if (!h.future.length) return e; h.past.push(e); setHistVer((v) => v + 1); return h.future.pop(); });
  const addToPart = (ref) => mutateEdit((e) => { const parts = e.parts.map((p) => [...p]); parts[editPart] = [...parts[editPart], { s: ref.sid }]; return { ...e, parts }; });
  const removeFromPart = (pi, i) => mutateEdit((e) => { const parts = e.parts.map((p) => [...p]); parts[pi].splice(i, 1); return { ...e, parts }; });
  const moveInPart = (pi, i, dir) => mutateEdit((e) => { const parts = e.parts.map((p) => [...p]); const j = i + dir; if (j < 0 || j >= parts[pi].length) return e; const t = parts[pi][i]; parts[pi][i] = parts[pi][j]; parts[pi][j] = t; return { ...e, parts }; });
  const togglePlayed = (key) => setPlayed((p) => { const n = new Set(p); n.has(key) ? n.delete(key) : n.add(key); return n; });
  // arrastar para reordenar dentro de uma parte
  const reorderEdit = (pi, from, to) => setEditSet((e) => { if (!e) return e; const parts = e.parts.map((p) => [...p]); const arr = parts[pi]; if (from < 0 || from >= arr.length || to < 0 || to >= arr.length) return e; const [it] = arr.splice(from, 1); arr.splice(to, 0, it); return { ...e, parts }; });
  const startDrag = (e, i) => {
    e.preventDefault();
    editHist.current.past.push(editSet); if (editHist.current.past.length > 60) editHist.current.past.shift(); editHist.current.future = []; setHistVer((v) => v + 1);
    dragRef.current = { from: i, pi: editPart };
    setDragIdx(i);
    const move = (ev) => {
      if (!dragRef.current) return;
      const y = ev.clientY, els = editRowEls.current.filter(Boolean);
      let target = els.length - 1;
      for (let k = 0; k < els.length; k++) { const r = els[k].getBoundingClientRect(); if (y < r.top + r.height / 2) { target = k; break; } }
      const from = dragRef.current.from;
      if (target !== from) { reorderEdit(dragRef.current.pi, from, target); dragRef.current.from = target; setDragIdx(target); }
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); dragRef.current = null; setDragIdx(-1); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // ---- capa do álbum (upload redimensionado ou link) ----
  const onCoverFile = (e) => {
    const file = e.target.files && e.target.files[0]; if (!file || !coverFor) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 400, scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        try { patchAlbum(coverFor, { cover: canvas.toDataURL("image/jpeg", 0.82) }); } catch (err) {}
        setCoverFor(null);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    if (coverFileRef.current) coverFileRef.current.value = "";
  };
  const setCoverFromUrl = () => { if (coverFor && coverUrl.trim()) { patchAlbum(coverFor, { cover: coverUrl.trim() }); setCoverFor(null); setCoverUrl(""); } };
  const removeCover = () => { if (coverFor) { patchAlbum(coverFor, { cover: "" }); setCoverFor(null); setCoverUrl(""); } };
  // acumula o tempo de exibição de cada música enquanto a sessão está ativa
  useEffect(() => {
    if (!session) return;
    const r = sessionRef.current, now = Date.now();
    if (r.curKey != null && r.curMeta) {
      const e = r.songs[r.curKey] || (r.songs[r.curKey] = { ...r.curMeta, secs: 0 });
      e.secs += (now - r.songStart) / 1000;
    }
    r.curKey = selKey;
    r.curMeta = selectedSong ? { albumId: selectedSong.albumId, idx: selectedSong.idx, sid: selectedSong.sid, title: selectedSong.title } : null;
    r.songStart = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey]);

  // aplica volume/mudo quando mudam
  useEffect(() => { karApplyAudio(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [karMuted, karVol]);
  // limpeza ao desmontar e ao trocar de música (não interfere no Modo Livre)
  useEffect(() => () => teardownKar(), []);
  useEffect(() => {
    teardownKar(); setMode("free"); setKarError(""); setSongImportRaw("");
    const saved = (library.settings && library.settings[selKey] && library.settings[selKey].youtube) || "";
    setKar({ src: "none", url: saved, fileName: "", ready: false, playing: false, dur: 0, time: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey]);

  if (!ready) {
    return (
      <div className="palco-root" style={{ ...S.page, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <style>{CSS}</style>
        <div style={{ display: "flex", alignItems: "center", gap: 12, color: C.textFaint }}>
          <Disc3 size={22} strokeWidth={1.8} /><span style={{ fontFamily: FONT_UI, fontSize: 15 }}>Carregando biblioteca…</span>
        </div>
      </div>
    );
  }

  // modal de renomear (música ou álbum) — usado em mais de uma tela
  const renameModal = rename != null ? (
    <div style={S.tunerOverlay} onClick={() => setRename(null)}>
      <div style={S.renameCard} onClick={(e) => e.stopPropagation()}>
        <div style={S.tunerHead}><span style={S.tunerTitle}>{rename.kind === "album" ? "Renomear álbum" : "Renomear música"}</span><button className="palco-btn palco-icon" style={S.popClose} onClick={() => setRename(null)}><X size={16} strokeWidth={2.3} /></button></div>
        <input className="palco-input" style={{ ...S.input, marginTop: 10 }} value={rename.value} autoFocus onChange={(e) => setRename((r) => ({ ...r, value: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setRename(null); }} />
        <div style={{ display: "flex", gap: 10, marginTop: 14, justifyContent: "flex-end" }}>
          <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => setRename(null)}>Cancelar</button>
          <button className="palco-btn palco-primary" style={S.btnPrimary} onClick={commitRename}>Salvar</button>
        </div>
      </div>
    </div>
  ) : null;

  const coverModal = coverFor != null ? (
    <div style={S.tunerOverlay} onClick={() => setCoverFor(null)}>
      <div style={S.renameCard} onClick={(e) => e.stopPropagation()}>
        <div style={S.tunerHead}><span style={S.tunerTitle}>Capa do álbum</span><button className="palco-btn palco-icon" style={S.popClose} onClick={() => setCoverFor(null)}><X size={16} strokeWidth={2.3} /></button></div>
        <input ref={coverFileRef} type="file" accept="image/*" onChange={onCoverFile} style={{ display: "none" }} />
        <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, width: "100%", justifyContent: "center", marginTop: 12 }} onClick={() => coverFileRef.current && coverFileRef.current.click()}><Upload size={16} strokeWidth={2.2} /> Enviar imagem do aparelho</button>
        <div style={{ fontSize: 12, color: C.textFaint, textAlign: "center", margin: "12px 0 6px" }}>ou cole o link de uma imagem (capa da internet)</div>
        <input className="palco-input" style={S.input} value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} placeholder="https://.../capa.jpg" onKeyDown={(e) => { if (e.key === "Enter") setCoverFromUrl(); }} />
        <div style={{ display: "flex", gap: 10, marginTop: 14, justifyContent: "space-between" }}>
          <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={removeCover}>Remover capa</button>
          <button className="palco-btn palco-primary" style={S.btnPrimary} onClick={setCoverFromUrl}>Usar link</button>
        </div>
      </div>
    </div>
  ) : null;

  const confirmDelModal = confirmAlbumDel != null ? (
    <div style={S.tunerOverlay} onClick={() => setConfirmAlbumDel(null)}>
      <div style={S.renameCard} onClick={(e) => e.stopPropagation()}>
        <div style={S.tunerHead}><span style={S.tunerTitle}>Apagar álbum</span><button className="palco-btn palco-icon" style={S.popClose} onClick={() => setConfirmAlbumDel(null)}><X size={16} strokeWidth={2.3} /></button></div>
        <p style={{ fontSize: 14, color: C.textDim, lineHeight: 1.55, margin: "12px 0 0" }}>Apagar o álbum <strong style={{ color: C.text }}>"{confirmAlbumDel.name}"</strong>? Isso remove {confirmAlbumDel.count} {confirmAlbumDel.count === 1 ? "música" : "músicas"} e não pode ser desfeito.</p>
        <div style={{ display: "flex", gap: 10, marginTop: 18, justifyContent: "flex-end" }}>
          <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => setConfirmAlbumDel(null)}>Cancelar</button>
          <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, background: C.red, color: "#fff" }} onClick={() => { deleteAlbum(confirmAlbumDel.id); setConfirmAlbumDel(null); }}><Trash2 size={16} strokeWidth={2.2} /> Apagar</button>
        </div>
      </div>
    </div>
  ) : null;

  // cronômetro de palco — só aparece com uma apresentação em curso; discreto, fixo, em todas as telas
  const clkLabel = (() => { const h = Math.floor(clockSec / 3600), m = Math.floor((clockSec % 3600) / 60), s = clockSec % 60; const p = (n) => String(n).padStart(2, "0"); return (h ? p(h) + ":" : "") + p(m) + ":" + p(s); })();
  const stageClock = session ? (
    <div style={S.stageClockFixed}>
      <span className="neon-pulse" style={S.sessionDot} />
      <span style={S.sessionPillName}>{session.name}</span>
      <span style={{ fontFamily: FONT_MONO, fontSize: 12.5, fontWeight: 700, color: C.text, minWidth: 46, textAlign: "center" }}>{clkLabel}</span>
      <button className="palco-btn" style={{ ...S.stageClockBtn, color: C.red }} onClick={endSession} title="Encerrar apresentação"><Square size={11} strokeWidth={2.6} fill="currentColor" /></button>
    </div>
  ) : null;
  // badge de gravação — fixo no canto, visível em todas as telas enquanto grava
  const recBadge = recOn ? (
    <div style={{ ...S.recBadgeFixed, background: recPaused ? "#7a6a2e" : C.red }}>
      {recPaused ? <span style={{ fontWeight: 800, fontSize: 11 }}>❚❚</span> : recKind === "video" ? <Video size={13} strokeWidth={2.3} className="neon-pulse" /> : <Circle size={11} strokeWidth={0} fill="#fff" className="neon-pulse" />}
      <span style={{ fontWeight: 700, letterSpacing: 0.5 }}>{recPaused ? "PAUSADO" : "REC"}</span>
      <span style={{ fontFamily: FONT_MONO, fontSize: 12.5, fontWeight: 700, minWidth: 42, textAlign: "center" }}>{fmtMMSS(recSec)}</span>
      <button className="palco-btn" style={S.recBadgeBtn} onClick={() => stopRecordingAndSave(selectedSong?.title || (session && session.name) || "cifra")} title="Parar e salvar gravação"><Square size={11} strokeWidth={2.6} fill="currentColor" /></button>
    </div>
  ) : null;
  const recPreviewDown = (e) => {
    const el = e.currentTarget; try { el.setPointerCapture(e.pointerId); } catch (er) {}
    recDragRef.current = { dx: e.clientX - recPos.x, dy: e.clientY - recPos.y, moved: false };
  };
  const recPreviewMove = (e) => {
    const d = recDragRef.current; if (!d) return; d.moved = true;
    const w = 84, h = 112, pad = 6;
    const x = Math.max(pad, Math.min(window.innerWidth - w - pad, e.clientX - d.dx));
    const y = Math.max(pad, Math.min(window.innerHeight - h - pad, e.clientY - d.dy));
    setRecPos({ x, y });
  };
  const recPreviewUp = (e) => { const el = e.currentTarget; try { el.releasePointerCapture(e.pointerId); } catch (er) {} recDragRef.current = null; };
  const recPreview = recOn && recKind === "video" ? (
    <div style={{ ...S.recPreviewWrap, left: recPos.x, top: recPos.y }} onPointerDown={recPreviewDown} onPointerMove={recPreviewMove} onPointerUp={recPreviewUp} title="Arraste para posicionar">
      <video ref={recPreviewRef} autoPlay muted playsInline style={S.recPreview} />
    </div>
  ) : null;
  const recLeaveModal = confirmLeaveRec ? (
    <div style={S.tunerOverlay} onClick={() => setConfirmLeaveRec(false)}>
      <div style={{ ...S.tunerCard, maxWidth: 340 }} onClick={(e) => e.stopPropagation()}>
        <div style={S.tunerHead}><div style={{ display: "flex", alignItems: "center", gap: 9 }}><Circle size={14} strokeWidth={0} fill={C.red} className="neon-pulse" /><span style={S.tunerTitle}>Gravação em andamento</span></div></div>
        <p style={{ ...S.tunerMsg, textAlign: "left", margin: "4px 0 16px" }}>Você está gravando {recKind === "video" ? "vídeo" : "áudio"} ({fmtMMSS(recSec)}). Se sair sem finalizar, a gravação é perdida. Deseja finalizar e salvar agora?</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, background: C.red, color: "#fff", justifyContent: "center" }} onClick={() => { stopRecordingAndSave(selectedSong?.title || (session && session.name) || "cifra"); setConfirmLeaveRec(false); }}><Square size={15} strokeWidth={2.4} fill="#fff" /> Finalizar e salvar</button>
          <button className="palco-btn palco-ghost" style={{ ...S.btnGhost, justifyContent: "center" }} onClick={() => setConfirmLeaveRec(false)}>Continuar gravando</button>
        </div>
      </div>
    </div>
  ) : null;
  const overlays = <>{stageClock}{recBadge}{recPreview}{recLeaveModal}</>;

  /* --------------------------- SESSÕES ----------------------------- */
  if (view === "sessions") {
    return (
      <div className="palco-root" style={S.page}>
        <style>{CSS}</style>
        <div style={S.glow} />
        {overlays}
        <div className="palco-scroll" style={S.albumsWrap}>
          <button className="palco-btn palco-icon" style={S.importBack} onClick={() => setView("albums")}><ChevronLeft size={18} strokeWidth={2.2} /><span style={{ marginLeft: 4 }}>Início</span></button>
          <h1 style={S.importTitle}>Sessões & Ranking</h1>

          <div style={S.sessionSecTitle}><BarChart3 size={16} color={C.amber} strokeWidth={2.2} /> Músicas mais tocadas</div>
          {ranking.length === 0 ? (
            <p style={S.emptySub}>Ainda não há dados. Inicie uma apresentação no início e toque algumas músicas.</p>
          ) : (
            <div style={{ marginTop: 8 }}>
              {ranking.slice(0, 30).map((r, i) => (
                <div key={i} style={S.rankRow}>
                  <span style={{ ...S.rankPos, color: i < 3 ? C.amber : C.textFaint }}>{i + 1}</span>
                  <span style={S.rankTitle}>{r.title}</span>
                  <span style={S.rankMeta}>{fmtDur(r.secs)} · {r.plays}×</span>
                </div>
              ))}
            </div>
          )}

          <div style={{ ...S.sessionSecTitle, marginTop: 30 }}><Clock size={16} color={C.amber} strokeWidth={2.2} /> Histórico de sessões</div>
          {(library.sessions || []).length === 0 ? (
            <p style={S.emptySub}>Nenhuma apresentação registrada ainda.</p>
          ) : (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 12 }}>
              {(library.sessions || []).map((ses) => (
                <div key={ses.id} style={S.sesCard}>
                  <div style={S.sesHead}>
                    <div style={{ minWidth: 0 }}><div style={S.sesName}>{ses.name}</div><div style={S.sesDate}>{fmtDateBR(ses.start)} · {(ses.songs || []).length} {(ses.songs || []).length === 1 ? "música" : "músicas"}</div></div>
                    <div style={S.sesDur}>{fmtDur(ses.durSec)}</div>
                    <button className="palco-btn palco-trash" style={S.songActBtn} onClick={() => deleteSession(ses.id)} title="Apagar registro"><Trash2 size={14} strokeWidth={2.1} /></button>
                  </div>
                  {(ses.songs || []).length > 0 && (
                    <div style={S.sesSetlist}>
                      {ses.songs.map((s, i) => (<div key={i} style={S.sesSong}><span style={S.sesSongTitle}>{s.title}</span><span style={S.sesSongTime}>{fmtDur(s.secs)}</span></div>))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        {renameModal}
      </div>
    );
  }

  /* --------------------------- SETLIST (ver) ----------------------- */
  if (view === "setlist") {
    const sl = setlists.find((s) => s.id === openSetId);
    const renderPart = (pi, label, base) => (
      <div>
        <div style={S.setlistPartHead}>{label} · {(sl.parts[pi] || []).length} {(sl.parts[pi] || []).length === 1 ? "música" : "músicas"} · ~{fmtDur(partDur(sl.parts[pi]))}</div>
        {(sl.parts[pi] || []).map((r, i) => { const x = resolveRef(r); if (!x) return null; const key = x.sid; const done = played.has(key); return (
          <div key={i} className="palco-song palco-btn" style={{ ...S.setlistSong, opacity: done ? 0.5 : 1 }} onClick={() => openSetlistSong(sl.id, x.sid)} role="button" tabIndex={0}>
            <button className="palco-btn" style={done ? S.checkOn : S.checkOff} onClick={(e) => { e.stopPropagation(); togglePlayed(key); }} title={done ? "Desmarcar" : "Marcar como tocada"}>{done && <Check size={12} strokeWidth={3} color="#1a140a" />}</button>
            <span style={S.songMeta}><span style={{ ...S.songTitle, color: C.text, textDecoration: done ? "line-through" : "none" }}>{x.title}</span><span style={S.songSub}>{x.album}</span></span>
            <span style={S.setlistSongDur}>~{fmtDur(x.dur)}</span>
          </div>
        ); })}
        {(sl.parts[pi] || []).length === 0 && <p style={{ ...S.emptySub, padding: "6px 4px" }}>Parte vazia.</p>}
      </div>
    );
    return (
      <div className="palco-root" style={S.page}>
        <style>{CSS}</style>
        <div style={S.glow} />
        {overlays}
        <div className="palco-scroll" style={S.albumsWrap}>
          <button className="palco-btn palco-icon" style={S.importBack} onClick={() => setView("albums")}><ChevronLeft size={18} strokeWidth={2.2} /><span style={{ marginLeft: 4 }}>Início</span></button>
          {!sl ? <p style={S.emptySub}>Setlist não encontrado.</p> : (<>
            <div style={S.setlistViewHead}>
              <div style={{ minWidth: 0 }}><h1 style={{ ...S.importTitle, margin: 0 }}>{sl.name}</h1><div style={{ ...S.albumCount, marginTop: 4 }}>{setlistCount(sl)} músicas · tempo aproximado <strong style={{ color: C.amber }}>~{fmtDur(setlistDur(sl))}</strong></div></div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                {played.size > 0 && <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => setPlayed(new Set())} title="Limpar marcações">Limpar</button>}
                <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => editSetlist(sl)}><Pencil size={16} strokeWidth={2.1} /> Editar</button>
              </div>
            </div>
            <div style={{ marginTop: 18 }}>{renderPart(0, "Parte 1", 0)}</div>
            <div style={S.setlistInterval}>— intervalo —</div>
            <div>{renderPart(1, "Parte 2", (sl.parts[0] || []).length)}</div>
          </>)}
        </div>
        {renameModal}
      </div>
    );
  }

  /* --------------------------- SETLIST (editar) -------------------- */
  if (view === "setlist-edit" && editSet) {
    const refs = editSet.parts[editPart] || [];
    const inSet = new Set([...(editSet.parts[0] || []), ...(editSet.parts[1] || [])].map((r) => r.s));
    const canUndo = editHist.current.past.length > 0;
    const canRedo = editHist.current.future.length > 0;
    return (
      <div className="palco-root" style={S.page}>
        <style>{CSS}</style>
        <div style={S.glow} />
        {overlays}
        <div className="palco-scroll" style={S.importWrap}>
          <div style={S.setlistViewHead}>
            <button className="palco-btn palco-icon" style={S.importBack} onClick={() => { setEditSet(null); setView(openSetId ? "setlist" : "albums"); }}><ChevronLeft size={18} strokeWidth={2.2} /><span style={{ marginLeft: 4 }}>Voltar</span></button>
            <div style={{ display: "flex", gap: 6, marginLeft: "auto", alignItems: "center" }}>
              <button className="palco-btn palco-icon" style={{ ...S.ugTool, opacity: canUndo ? 1 : 0.35 }} disabled={!canUndo} onClick={undoEdit} title="Desfazer"><RotateCcw size={15} strokeWidth={2.2} /></button>
              <button className="palco-btn palco-icon" style={{ ...S.ugTool, opacity: canRedo ? 1 : 0.35 }} disabled={!canRedo} onClick={redoEdit} title="Refazer"><RotateCw size={15} strokeWidth={2.2} /></button>
              <button className="palco-btn palco-primary" style={S.btnPrimary} onClick={saveSetlist}><Check size={16} strokeWidth={2.4} /> Salvar</button>
            </div>
          </div>
          <input className="palco-input" style={{ ...S.input, marginTop: 14, fontSize: 17, fontWeight: 600 }} value={editSet.name} onChange={(e) => setEditSet({ ...editSet, name: e.target.value })} placeholder="Nome do setlist (ex: Show acústico)" />
          <div style={S.partTabs}>
            {[0, 1].map((pi) => (
              <button key={pi} className="palco-btn" style={editPart === pi ? S.partTabActive : S.partTab} onClick={() => setEditPart(pi)}>Parte {pi + 1} <span style={S.partTabMeta}>{(editSet.parts[pi] || []).length} · ~{fmtDur(partDur(editSet.parts[pi]))}</span></button>
            ))}
          </div>
          <div style={{ marginTop: 12 }}>
            {refs.length === 0 && <p style={S.emptySub}>Nenhuma música nesta parte. Use "Adicionar músicas".</p>}
            {refs.map((r, i) => { const x = resolveRef(r); return (
              <div key={i} ref={(el) => { editRowEls.current[i] = el; }} style={{ ...S.setlistEditSong, opacity: dragIdx === i ? 0.5 : 1, borderColor: dragIdx === i ? C.amber : C.borderSoft }}>
                <button className="palco-btn" style={S.dragHandle} onPointerDown={(e) => startDrag(e, i)} title="Arraste para reordenar"><GripVertical size={16} strokeWidth={2} /></button>
                <span style={S.setlistSongNum}>{i + 1}</span>
                <span style={S.songMeta}><span style={{ ...S.songTitle, color: C.text }}>{x ? x.title : "—"}</span><span style={S.songSub}>{x ? x.album : "(removida)"} · ~{x ? fmtDur(x.dur) : "?"}</span></span>
                <div style={S.songActions}>
                  <button className="palco-btn palco-icon" style={{ ...S.songActBtn, opacity: i === 0 ? 0.3 : 1 }} disabled={i === 0} onClick={() => moveInPart(editPart, i, -1)}><ChevronUp size={15} strokeWidth={2.3} /></button>
                  <button className="palco-btn palco-icon" style={{ ...S.songActBtn, opacity: i === refs.length - 1 ? 0.3 : 1 }} disabled={i === refs.length - 1} onClick={() => moveInPart(editPart, i, 1)}><ChevronDown size={15} strokeWidth={2.3} /></button>
                  <button className="palco-btn palco-trash" style={S.songActBtn} onClick={() => removeFromPart(editPart, i)}><X size={14} strokeWidth={2.2} /></button>
                </div>
              </div>
            ); })}
          </div>
          <button className="palco-btn palco-ghost" style={{ ...S.btnGhost, marginTop: 14, width: "100%", justifyContent: "center" }} onClick={() => { setPickerQuery(""); setPickerOpen(true); }}><Plus size={16} strokeWidth={2.4} /> Adicionar músicas à Parte {editPart + 1}</button>
          <div style={S.setlistTotal}>Tempo total aproximado do show: <strong style={{ color: C.amber }}>~{fmtDur(partDur(editSet.parts[0]) + partDur(editSet.parts[1]))}</strong></div>
          {setlists.some((s) => s.id === editSet.id) && <button className="palco-btn" style={{ ...S.btnGhost, marginTop: 18, color: C.red, borderColor: "rgba(224,104,60,.4)" }} onClick={() => deleteSetlist(editSet.id)}><Trash2 size={15} strokeWidth={2.1} /> Apagar setlist</button>}
        </div>
        {pickerOpen && (
          <div style={S.tunerOverlay} onClick={() => setPickerOpen(false)}>
            <div style={S.pickerCard} onClick={(e) => e.stopPropagation()}>
              <div style={S.tunerHead}><span style={S.tunerTitle}>Adicionar à Parte {editPart + 1}</span><button className="palco-btn palco-icon" style={S.popClose} onClick={() => setPickerOpen(false)}><X size={16} strokeWidth={2.3} /></button></div>
              <div style={{ ...S.searchWrap, margin: "10px 0" }}><Search size={16} color={C.textFaint} strokeWidth={2} /><input className="palco-input" style={S.searchInput} value={pickerQuery} onChange={(e) => setPickerQuery(e.target.value)} placeholder="Buscar música ou artista…" /></div>
              <div className="palco-scroll" style={S.pickerList}>
                {allSongsList.length === 0 && <p style={S.emptySub}>Nenhuma música carregada. Importe álbuns primeiro.</p>}
                {allSongsList.filter((s) => !pickerQuery.trim() || (s.title + " " + s.album).toLowerCase().includes(pickerQuery.trim().toLowerCase())).map((s) => { const added = inSet.has(s.sid); return (
                  <button key={s.sid} className="palco-btn palco-song" style={{ ...S.pickerRow, opacity: added ? 0.45 : 1, cursor: added ? "default" : "pointer" }} disabled={added} onClick={() => { if (!added) addToPart(s); }}>
                    <span style={S.songMeta}><span style={{ ...S.songTitle, color: C.text, textDecoration: added ? "line-through" : "none" }}>{s.title}</span><span style={S.songSub}>{s.album} · ~{fmtDur(s.dur)}{added ? " · já no setlist" : ""}</span></span>
                    {added ? <Check size={16} color={C.teal} strokeWidth={2.4} /> : <Plus size={16} color={C.amber} strokeWidth={2.4} />}
                  </button>
                ); })}
              </div>
              <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, width: "100%", justifyContent: "center", marginTop: 10 }} onClick={() => setPickerOpen(false)}>Concluir</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ----------------------------- ALBUMS ---------------------------- */
  if (view === "albums") {
    const favCount = (library.favorites || []).filter((k) => songIndex.has(k)).length;
    const pubHash = band.role === "owner" ? acervoHash(library) : "";
    const fmtAgo = (t) => { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return "agora"; if (m < 60) return `há ${m} min`; const h = Math.round(m / 60); if (h < 24) return `há ${h} h`; return "em " + new Date(t).toLocaleDateString("pt-BR"); };
    const hour = new Date().getHours();
    const greet = hour < 5 ? "Boa noite" : hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
    const last = lastSong ? songIndex.get(lastSong) : null;
    const lastSet = last ? (library.settings || {})[lastSong] || {} : {};
    const sum = monthSummary(usage, monthKey());
    const prev = monthSummary(usage, prevMonthKey(monthKey()));
    const diff = sum.secs - prev.secs;
    const maxW = Math.max(1, ...sum.weeks);
    const tops = sum.top.map((t) => ({ ...t, e: songIndex.get(t.id) })).filter((t) => t.e).slice(0, 5);
    const maxTop = tops.length ? tops[0].n : 1;
    const monthName = new Date().toLocaleDateString("pt-BR", { month: "long" });
    const tabsDef = [["home", "Início", Home], ["lib", "Biblioteca", Library], ["stage", "Palco", MicVocal], ["tools", "Ferramentas", Wrench]];
    const goTab = (t) => { setTab(t); setQuery(""); setSearchFocused(false); try { tabScrollRef.current && (tabScrollRef.current.scrollTop = 0); } catch (e) {} };
    const songRow = (r, key, right) => (
      <button key={key} className="ms-lift" style={S.cardRow} onMouseDown={(e) => e.preventDefault()} onClick={() => openSongRef(r.albumId, r.idx)}>
        <Music2 size={16} color={C.amber} strokeWidth={2} />
        <span style={S.resultMeta}><span style={{ ...S.resultTitle, fontWeight: 600 }}>{r.title}</span><span style={S.resultAlbum}>{r.albumName}</span></span>
        {right || <ChevronLeft size={16} color={C.textFaint} style={{ transform: "rotate(180deg)" }} />}
      </button>
    );
    const searchBox = (
      <label style={S.search2}>
        <Search size={18} color={C.textDim} strokeWidth={2} />
        <span style={{ position: "absolute", left: -9999 }}>Buscar música</span>
        <input className="palco-input" style={{ ...S.searchInput, padding: 0 }} value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => setSearchFocused(true)} onBlur={() => setTimeout(() => setSearchFocused(false), 180)} placeholder="Buscar música (toque para ver todas)" />
        {(query || searchFocused) && <button className="palco-btn palco-icon" style={S.searchClear} aria-label="Limpar busca" onMouseDown={(e) => e.preventDefault()} onClick={() => { setQuery(""); setSearchFocused(false); }}><X size={15} strokeWidth={2.2} /></button>}
      </label>
    );
    const searching = searchFocused || query.trim();
    const searchResults = results.length === 0
      ? <div style={S.emptyAlbums}><p style={S.emptySub}>{query.trim() ? `Nenhuma música começando com "${query.trim()}".` : "Nenhuma cifra importada ainda."}</p></div>
      : <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{!query.trim() && <div style={S.searchListHead}>Todas as cifras · mais recentes primeiro</div>}{results.map((r) => songRow(r, r.albumId + ":" + r.idx))}</div>;

    const homeTab = (
      <>
        <div style={S.topRow}>
          <div><p style={S.hello}>{greet}</p><h1 style={S.h1}>{userName ? `Olá, ${userName}` : "Olá!"}</h1></div>
          <button className="ms-lift" style={S.avatar} onClick={() => setProfileOpen(true)} aria-label="Perfil, importar e backup">{userName ? userName.trim()[0].toUpperCase() : <User size={18} strokeWidth={2.2} />}</button>
        </div>
        <button className="palco-btn" onClick={() => setProfileOpen(true)} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.textDim, marginTop: -6, background: "none", border: 0, padding: "4px 0", textAlign: "left", fontFamily: FONT_UI, cursor: "pointer", minHeight: 32 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, background: bandErr ? C.red : !storageOK ? C.red : band.role === "owner" && band.publishedHash !== pubHash ? C.amber : C.green }} />
          {bandBusy ? bandBusy
            : band.role === "member" ? `Acervo da banda${band.ownerName ? ` (${band.ownerName})` : ""} · atualizado ${band.syncedAt ? fmtAgo(band.syncedAt) : "—"}${savedToken() ? "" : " · toque para atualizar"}`
            : band.role === "owner" ? (band.publishedHash !== pubHash ? "Há alterações não publicadas para a banda · toque para publicar" : `Publicado para a banda ${fmtAgo(band.publishedAt)}`)
            : storageOK ? "Salvo neste aparelho" : "Este navegador não está guardando os dados — faça backup"}
        </button>

        {last ? (
          <div style={S.card}>
            <p style={S.kicker}>Continuar tocando</p>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ ...S.bigTitle, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{last.song.title}</p>
                <p style={S.sub}>{last.album.name}{lastSet.transpose ? ` · Tom ${lastSet.transpose > 0 ? "+" : ""}${lastSet.transpose}` : ""}{lastSet.capo ? ` · Capo ${lastSet.capo}` : ""}</p>
              </div>
              <button className="ms-glow ms-lift" style={S.playBig} onClick={() => openSongRef(last.albumId, last.idx)} aria-label={`Abrir ${last.song.title}`}><Play size={22} fill="currentColor" strokeWidth={0} /></button>
            </div>
          </div>
        ) : library.albums.length === 0 ? (
          <div style={S.card}>
            <p style={S.kicker}>Comece por aqui</p>
            <p style={S.bigTitle}>Importe suas cifras</p>
            <p style={S.sub}>Cole do Cifra Club ou Ultimate-Guitar, envie um PDF ou restaure um backup.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="ms-glow ms-lift" style={S.primary2} onClick={goImport}><FolderPlus size={18} /> Importar</button>
              <button className="ms-lift" style={{ ...S.primary2, background: C.surface2, color: C.text }} onClick={triggerImport}><Upload size={18} /> Restaurar backup</button>
            </div>
          </div>
        ) : null}

        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
            <div>
              <p style={S.kicker}>Seu mês · {monthName}</p>
              <p style={S.statBig}>{fmtHours(sum.secs)} <span style={{ fontSize: 14, fontWeight: 600, color: C.textDim }}>tocando</span></p>
              {prev.secs > 0 && <p style={{ margin: "6px 0 0", fontSize: 12, fontWeight: 700, color: diff >= 0 ? C.green : C.textDim }}>{diff >= 0 ? "+" : "−"}{fmtHours(Math.abs(diff))} {diff >= 0 ? "a mais" : "a menos"} que no mês passado</p>}
            </div>
            <div role="img" aria-label="Tempo tocando por semana" style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 64 }}>
              {sum.weeks.map((w, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                  <div style={{ width: 14, height: Math.max(4, Math.round(w / maxW * 46)), borderRadius: 6, background: w === maxW && w > 0 ? C.amber : "#5a4a32" }} />
                  <span style={{ fontSize: 10, color: C.textDim }}>S{i + 1}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, borderTop: "1px solid rgba(255,236,200,.08)", paddingTop: 12 }}>
            <div><p style={S.statNum}>{sum.days}</p><p style={S.statLbl}>dias de uso</p></div>
            <div><p style={S.statNum}>{(library.sessions || []).filter((x) => x.start && monthKey(new Date(x.start)) === monthKey()).length}</p><p style={S.statLbl}>apresentações</p></div>
            <div><p style={S.statNum}>{sum.songs}</p><p style={S.statLbl}>músicas tocadas</p></div>
          </div>
        </div>

        <p style={S.kickerDim}>Acesso rápido</p>
        <div style={S.quickGrid}>
          {[["Afinador", Mic, () => setTunerOpen(true)], ["Metrônomo", Timer, () => setMetroOpen(true)], ["Importar", FolderPlus, goImport], ["Gravações", Video, () => goTab("stage")]].map(([label, Ic, fn]) => (
            <button key={label} className="ms-lift" style={S.quickBtn} onClick={fn}><span style={S.quickIcon}><Ic size={22} strokeWidth={2} /></span>{label}</button>
          ))}
        </div>

        <p style={S.kickerDim}>Mais tocadas no mês</p>
        {tops.length === 0 ? (
          <p style={{ ...S.sub, marginTop: -6 }}>Abra uma cifra e toque por pelo menos 20 segundos — ela entra aqui.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tops.map((t, i) => (
              <button key={t.id} className="ms-lift" style={S.cardRow} onClick={() => openSongRef(t.e.albumId, t.e.idx)}>
                <span style={S.rank}>{i + 1}</span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ ...S.resultTitle, display: "block", fontWeight: 600 }}>{t.e.song.title}</span><span style={S.barTrack}><span style={{ ...S.barFill, width: `${Math.round(t.n / maxTop * 100)}%` }} /></span></span>
                <span style={{ fontSize: 13, fontWeight: 700, width: 44, textAlign: "right" }}>{t.n}×</span>
              </button>
            ))}
          </div>
        )}
      </>
    );

    const libTab = (
      <>
        <div style={S.topRow}><h1 style={S.h1}>Biblioteca</h1><button className="ms-lift" style={{ ...S.primary2, height: 44, fontSize: 14 }} onClick={goImport}><FolderPlus size={17} /> Importar</button></div>
        {searchBox}
        {libMsg && <div style={S.libMsg}>{libMsg}</div>}
        {searching ? searchResults : library.albums.length === 0 ? (
          <div style={S.emptyAlbums}>
            <div style={S.emptyIcon}><Disc3 size={28} color={C.textFaint} strokeWidth={1.5} /></div>
            <p style={S.emptyTitle}>Nenhum álbum ainda</p>
            <p style={S.emptySub}>Importe um álbum colando as cifras. Ele fica salvo aqui.</p>
          </div>
        ) : (
          <>
            <div style={S.albumGrid2}>
              {favCount > 0 && (
                <button className="ms-lift" style={{ ...S.albumCard2, borderColor: "rgba(240,168,51,.45)" }} onClick={() => openAlbum("__fav__")}>
                  <span style={{ ...S.albumCover2, background: "rgba(240,168,51,.14)" }}><Star size={34} color={C.amber} fill={C.amber} strokeWidth={1.4} /></span>
                  <span><span style={S.albumName2}>Favoritos</span><span style={S.albumCount2}>{favCount} {favCount === 1 ? "música" : "músicas"}</span></span>
                </button>
              )}
              {library.albums.map((a) => (
                <div key={a.id} style={{ position: "relative" }}>
                  <button className="ms-lift" style={{ ...S.albumCard2, width: "100%", height: "100%" }} onClick={() => openAlbum(a.id)} onContextMenu={(e) => { e.preventDefault(); setAlbumMenu(a.id); }}>
                    <span style={S.albumCover2}>{a.cover ? <img src={a.cover} alt="" style={S.albumCoverImg} /> : <Disc3 size={34} color={C.textFaint} strokeWidth={1.4} />}</span>
                    <span><span style={S.albumName2}>{a.name}</span><span style={S.albumCount2}>{a.songs.length} {a.songs.length === 1 ? "música" : "músicas"}</span></span>
                  </button>
                  <button className="palco-btn" style={{ ...S.albumMore, top: 12, right: 12 }} onClick={() => setAlbumMenu(a.id)} aria-label={`Opções de ${a.name}`}><MoreHorizontal size={17} strokeWidth={2.4} /></button>
                </div>
              ))}
            </div>
            <p style={{ ...S.sub, textAlign: "center", fontSize: 12 }}>Toque em ⋯ (ou segure a pasta) para trocar a capa, renomear ou apagar.</p>
          </>
        )}
      </>
    );

    const stageTab = (
      <>
        <div style={S.topRow}><h1 style={S.h1}>Palco</h1><button className="ms-lift" style={{ ...S.primary2, height: 44, fontSize: 14, background: C.surface2, color: C.text }} onClick={() => setView("sessions")}><BarChart3 size={17} /> Ranking</button></div>
        <div style={S.card}>
          <p style={{ ...S.kicker, color: C.red }}>Apresentação ao vivo</p>
          {session ? (
            <>
              <p style={S.bigTitle}><span className="neon-pulse" style={{ ...S.sessionDot, display: "inline-block", marginRight: 8 }} />{session.name}</p>
              <p style={{ ...S.statBig, fontFamily: FONT_MONO, fontSize: 30 }}>{clkLabel}</p>
              {recOn && <div style={S.recRow}><span className="neon-pulse" style={S.recDot} /> Gravando áudio…</div>}
              {recError && <div style={S.recWarn}>{recError}</div>}
              <button className="ms-lift" style={{ ...S.primary2, background: C.red, color: "#fff" }} onClick={endSession}><Square size={16} fill="#fff" strokeWidth={0} /> Encerrar apresentação</button>
            </>
          ) : (
            <>
              <input className="palco-input" style={S.input} value={sessionName} onChange={(e) => setSessionName(e.target.value)} placeholder="Nome da apresentação (ex: Bar do Zé)" onKeyDown={(e) => { if (e.key === "Enter") startSession(); }} />
              <button className="ms-glow ms-lift" style={S.primary2} onClick={startSession}><Play size={17} fill="currentColor" strokeWidth={0} /> Iniciar apresentação</button>
              <p style={{ ...S.sub, fontSize: 12 }}>Cronômetro nas telas e gravação de áudio automática. Ao encerrar, os tempos vão para o Ranking.</p>
            </>
          )}
        </div>

        <div style={S.topRow}><p style={S.kickerDim}>Setlists</p><button className="palco-btn" style={{ ...S.iconGhost, minHeight: 36 }} onClick={newSetlist}><Plus size={15} strokeWidth={2.4} /> Novo setlist</button></div>
        {setlists.length === 0 ? (
          <p style={{ ...S.sub, marginTop: -6 }}>Monte a ordem do show em 2 partes, com o tempo aproximado total.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {setlists.map((sl) => (
              <button key={sl.id} className="ms-lift" style={S.cardRow} onClick={() => { setPlayed(new Set()); setOpenSetId(sl.id); setView("setlist"); }}>
                <ListMusic size={18} color={C.teal} strokeWidth={2} />
                <span style={S.resultMeta}><span style={{ ...S.resultTitle, fontWeight: 600 }}>{sl.name}</span><span style={S.resultAlbum}>{setlistCount(sl)} músicas · ~{fmtDur(setlistDur(sl))}</span></span>
                <ChevronLeft size={16} color={C.textFaint} style={{ transform: "rotate(180deg)" }} />
              </button>
            ))}
          </div>
        )}

        <div style={S.topRow}><p style={S.kickerDim}>Gravações</p>{medias.length > 0 && <span style={{ fontSize: 12, color: C.textFaint }}>{medias.length} · {fmtBytes(medias.reduce((s2, m) => s2 + (m.size || 0), 0))}</span>}</div>
        {medias.length === 0 ? (
          <p style={{ ...S.sub, marginTop: -6 }}>Grave áudio ou vídeo dentro da cifra. As gravações ficam neste aparelho e dá para compartilhar no WhatsApp.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {medias.slice(0, 3).map(mediaItemView)}
            {medias.length > 3 && <button className="palco-btn" style={S.mediaMore} onClick={() => setMediasAllOpen(true)}><MoreHorizontal size={18} strokeWidth={2.2} /> Ver todas as {medias.length} gravações</button>}
          </div>
        )}
      </>
    );

    const toolsTab = (
      <>
        <h1 style={S.h1}>Ferramentas</h1>
        <Tuner inline />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          {[["Metrônomo", "Tempo e compasso", Timer, () => setMetroOpen(true)], ["Acordes", "Diagramas e posições", Music, () => setView("chords")], ["Importar cifra", "Colar, PDF ou link", FolderPlus, goImport], ["Backup", "Salvar e restaurar", Download, () => setProfileOpen(true)]].map(([label, hint, Ic, fn]) => (
            <button key={label} className="ms-lift" style={{ ...S.card, padding: "16px 14px", gap: 8, textAlign: "left", color: C.text, cursor: "pointer", minHeight: 96, fontFamily: FONT_UI }} onClick={fn}>
              <Ic size={22} color={C.amber} strokeWidth={2} />
              <span style={{ fontSize: 14, fontWeight: 700 }}>{label}</span>
              <span style={{ fontSize: 12, color: C.textDim }}>{hint}</span>
            </button>
          ))}
        </div>
        <div style={S.buildFooter}>MyStage · versão {__BUILD__} · <button className="palco-btn" style={S.buildLink} onClick={forceUpdate}>Atualizar app</button></div>
      </>
    );

    const menuAlbum = albumMenu ? library.albums.find((a) => a.id === albumMenu) : null;
    return (
      <div className="palco-root" style={S.page}>
        <style>{CSS}</style>
        <div style={S.glow} />
        {overlays}
        <input ref={fileInputRef} type="file" accept="application/json,.json" onChange={importLibraryFile} style={{ display: "none" }} />
        <div ref={tabScrollRef} className="palco-scroll" style={S.tabsWrap}>
          {newVersion && <button className="ms-lift" style={{ ...S.primary2, height: 48, fontSize: 14, flexShrink: 0 }} onClick={forceUpdate}><RotateCw size={17} /> Nova versão disponível — toque para atualizar</button>}
          {tab === "home" ? homeTab : tab === "lib" ? libTab : tab === "stage" ? stageTab : toolsTab}
        </div>
        <nav style={S.tabBar} aria-label="Navegação principal">
          {tabsDef.map(([id, label, Ic]) => (
            <button key={id} className="ms-tab" style={{ ...S.tabBtn, color: tab === id ? C.amber : C.textDim }} onClick={() => goTab(id)} aria-current={tab === id ? "page" : undefined}>
              <Ic size={22} strokeWidth={2} />{label}
            </button>
          ))}
        </nav>

        {profileOpen && (
          <div style={S.tunerOverlay} onClick={() => setProfileOpen(false)}>
            <div className="palco-scroll" style={{ ...S.pickerCard, display: "flex", flexDirection: "column", gap: 10, maxHeight: "calc(100dvh - 40px)", overflowY: "auto", overscrollBehavior: "contain" }} onClick={(e) => e.stopPropagation()}>
              <div style={S.tunerHead}><div style={{ display: "flex", alignItems: "center", gap: 9 }}><User size={17} color={C.amber} strokeWidth={2.2} /><span style={S.tunerTitle}>Perfil</span></div><button className="palco-btn palco-icon" style={S.popClose} onClick={() => setProfileOpen(false)} aria-label="Fechar"><X size={17} strokeWidth={2.2} /></button></div>
              <label style={{ ...S.fieldLabel, marginTop: 0 }}>Seu nome</label>
              <input className="palco-input" style={S.input} value={userName} onChange={(e) => setUserName(e.target.value)} placeholder="Como quer ser chamado" />
              <button className="ms-lift" style={S.sheetRow} onClick={() => { setProfileOpen(false); goImport(); }}><FolderPlus size={18} color={C.amber} /> Importar álbum</button>
              <button className="ms-lift" style={S.sheetRow} onClick={exportLibrary}><Download size={18} color={C.amber} /> Fazer backup (baixar arquivo)</button>
              <button className="ms-lift" style={S.sheetRow} onClick={triggerImport}><Upload size={18} color={C.amber} /> Restaurar backup</button>
              <button className="ms-lift" style={S.sheetRow} onClick={forceUpdate}><RotateCw size={18} color={C.amber} /> Atualizar app</button>
              {libMsg && <div style={S.libMsg}>{libMsg}</div>}
              <div style={{ ...S.card, background: "rgba(121,183,166,.07)", padding: 14, gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Users size={17} color={C.teal} /><span style={{ fontWeight: 700 }}>Banda (Google Drive)</span></div>
                {!googleConfigured() ? (
                  <p style={{ ...S.sub, margin: 0, fontSize: 12 }}>O login com Google ainda não foi configurado neste app.</p>
                ) : !band.role ? (
                  <>
                    <p style={{ ...S.sub, margin: 0, fontSize: 12 }}>Compartilhe o acervo com a banda pela sua conta Google. Só quem publica edita; a banda só lê. Favoritos, tom e gravações continuam pessoais.</p>
                    <button className="ms-lift" style={S.sheetRow} disabled={!!bandBusy} onClick={becomeOwner}><Cloud size={18} color={C.amber} /> Sou o dono: publicar meu acervo</button>
                    <button className="ms-lift" style={S.sheetRow} disabled={!!bandBusy} onClick={becomeMember}><Users size={18} color={C.amber} /> Sou da banda: abrir o acervo</button>
                  </>
                ) : band.role === "owner" ? (
                  <>
                    <p style={{ ...S.sub, margin: 0, fontSize: 12 }}>Conectado como {band.email}. {band.publishedAt ? `Última publicação ${fmtAgo(band.publishedAt)}.` : ""}</p>
                    <button className="ms-glow ms-lift" style={S.primary2} disabled={!!bandBusy} onClick={() => publishAcervo(true)}><Upload size={18} /> {band.publishedHash !== pubHash ? "Publicar alterações" : "Publicar de novo"}</button>
                    <label style={{ ...S.fieldLabel, marginTop: 4 }}>Quem tem acesso</label>
                    {readers == null ? (
                      <button className="palco-btn" style={{ ...S.iconGhost, alignSelf: "flex-start" }} onClick={() => (savedToken() ? loadReaders() : bandRun("Entrando…", async () => { await signIn({ hint: band.email }); setReaders(await listReaders(savedToken(), band.fileId)); }))}>Ver lista</button>
                    ) : readers.length === 0 ? (
                      <p style={{ ...S.sub, margin: 0, fontSize: 12 }}>Ninguém ainda.</p>
                    ) : readers.map((r) => (
                      <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}><span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{r.displayName || r.emailAddress}</span><button className="palco-btn palco-trash" style={S.songActBtn} onClick={() => removeReader(r)} aria-label={`Tirar acesso de ${r.emailAddress}`}><X size={14} /></button></div>
                    ))}
                    <div style={{ display: "flex", gap: 8 }}>
                      <input className="palco-input" style={{ ...S.input, flex: 1, minWidth: 0 }} type="email" value={newReader} onChange={(e) => setNewReader(e.target.value)} placeholder="e-mail de quem é da banda" onKeyDown={(e) => { if (e.key === "Enter") addReader(); }} />
                      <button className="ms-lift" style={{ ...S.primary2, height: 48, fontSize: 14 }} disabled={!!bandBusy} onClick={addReader}>Dar acesso</button>
                    </div>
                    <p style={{ ...S.sub, margin: 0, fontSize: 12 }}>Depois mande para a pessoa o link do app: andersonlima-bigboss.github.io/Palco</p>
                  </>
                ) : (
                  <>
                    <p style={{ ...S.sub, margin: 0, fontSize: 12 }}>Recebendo o acervo{band.ownerName ? ` de ${band.ownerName}` : ""} como {band.email}. Atualizado {band.syncedAt ? fmtAgo(band.syncedAt) : "—"}.</p>
                    <button className="ms-glow ms-lift" style={S.primary2} disabled={!!bandBusy} onClick={() => syncAcervo(true)}><RotateCw size={18} /> Atualizar agora</button>
                    <button className="ms-lift" style={S.sheetRow} disabled={!!bandBusy} onClick={becomeMember}><Users size={18} color={C.amber} /> Escolher outro acervo</button>
                  </>
                )}
                {bandBusy && <p style={{ ...S.sub, margin: 0, fontSize: 12, color: C.amber }}>{bandBusy}</p>}
                {bandMsg && <div style={S.libMsg}>{bandMsg}</div>}
                {bandErr && <div style={S.errorBox}>{bandErr}</div>}
                {band.role && <button className="palco-btn" style={{ ...S.iconGhost, alignSelf: "flex-start" }} onClick={leaveBand}>Sair da conta Google</button>}
              </div>
              <p style={{ ...S.sub, fontSize: 12 }}>Versão {__BUILD__}.</p>
            </div>
          </div>
        )}
        {menuAlbum && (
          <div style={S.tunerOverlay} onClick={() => setAlbumMenu(null)}>
            <div className="palco-scroll" style={{ ...S.pickerCard, display: "flex", flexDirection: "column", gap: 10, maxHeight: "calc(100dvh - 40px)", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
              <div style={S.tunerHead}><span style={S.tunerTitle}>{menuAlbum.name}</span><button className="palco-btn palco-icon" style={S.popClose} onClick={() => setAlbumMenu(null)} aria-label="Fechar"><X size={17} strokeWidth={2.2} /></button></div>
              {menuAlbum.shared && <p style={{ ...S.sub, margin: 0, fontSize: 13 }}>Álbum do acervo da banda. Mudanças aqui são trocadas pela versão do dono na próxima atualização.</p>}
              <button className="ms-lift" style={S.sheetRow} onClick={() => { setAlbumMenu(null); setCoverUrl(typeof menuAlbum.cover === "string" && !menuAlbum.cover.startsWith("data:") ? menuAlbum.cover : ""); setCoverFor(menuAlbum.id); }}><ImageIcon size={18} color={C.amber} /> Trocar capa</button>
              <button className="ms-lift" style={S.sheetRow} onClick={() => { setAlbumMenu(null); setRename({ kind: "album", albumId: menuAlbum.id, value: menuAlbum.name }); }}><Pencil size={18} color={C.amber} /> Renomear</button>
              <button className="ms-lift" style={{ ...S.sheetRow, color: C.red }} onClick={() => { setAlbumMenu(null); setConfirmAlbumDel({ id: menuAlbum.id, name: menuAlbum.name, count: menuAlbum.songs.length }); }}><Trash2 size={18} /> Apagar álbum</button>
            </div>
          </div>
        )}
        {tunerOpen && <Tuner onClose={() => setTunerOpen(false)} />}
        {metroOpen && <Metronome onClose={() => setMetroOpen(false)} />}
        {renameModal}
        {coverModal}
        {confirmDelModal}
        {mediasAllOpen && (
          <div style={S.tunerOverlay} onClick={() => setMediasAllOpen(false)}>
            <div style={S.pickerCard} onClick={(e) => e.stopPropagation()}>
              <div style={S.tunerHead}><div style={{ display: "flex", alignItems: "center", gap: 9 }}><Video size={17} color={C.amber} strokeWidth={2.2} /><span style={S.tunerTitle}>Gravações ({medias.length})</span></div><button className="palco-btn palco-icon" style={S.popClose} onClick={() => setMediasAllOpen(false)} aria-label="Fechar"><X size={17} strokeWidth={2.2} /></button></div>
              <div className="palco-scroll" style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: "62vh", overflowY: "auto", marginTop: 6 }}>
                {medias.map(mediaItemView)}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ----------------------- BIBLIOTECA DE ACORDES -------------------- */
  if (view === "chords") {
    const QUALS = [
      { label: "Maior", suf: "" }, { label: "Menor", suf: "m" }, { label: "7", suf: "7" }, { label: "m7", suf: "m7" },
      { label: "Maj7", suf: "maj7" }, { label: "6", suf: "6" }, { label: "sus4", suf: "sus4" }, { label: "sus2", suf: "sus2" },
      { label: "9", suf: "9" }, { label: "dim", suf: "dim" }, { label: "aug", suf: "aug" }, { label: "add9", suf: "add9" },
    ];
    const chName = chordRoot + chordQual;
    let voicings = chordVariations(chName);
    if (!voicings.length) { const d = chordDiagram(chName); if (d) voicings = [{ frets: d.frets, approx: d.approx }]; }
    return (
      <div className="palco-root" style={S.page}>
        <style>{CSS}</style>
        <div style={S.glow} />
        {overlays}
        <div className="palco-scroll" style={S.importWrap}>
          <button className="palco-btn palco-icon" style={S.importBack} onClick={() => setView("albums")}><ChevronLeft size={18} strokeWidth={2.2} /><span style={{ marginLeft: 4 }}>Início</span></button>
          <h1 style={S.importTitle}>Biblioteca de acordes</h1>
          <p style={S.tagline}>Escolha a tônica e a qualidade para ver as formas no braço (violão · destro). Toque num acorde da cifra também abre o diagrama.</p>
          <div style={S.chordPickRow}>{SHARP.map((n) => <button key={n} className="palco-btn" style={n === chordRoot ? S.chordPickOn : S.chordPick} onClick={() => setChordRoot(n)}>{n}</button>)}</div>
          <div style={{ ...S.chordPickRow, marginTop: 8 }}>{QUALS.map((q) => <button key={q.suf} className="palco-btn" style={q.suf === chordQual ? S.chordPickOn : S.chordPick} onClick={() => setChordQual(q.suf)}>{q.label}</button>)}</div>
          <div style={S.chordLibTitle}>{chName}{voicings[0] && voicings[0].approx ? <span style={{ fontSize: 13, color: C.textFaint, fontWeight: 500 }}> · forma aproximada</span> : null}</div>
          {voicings.length ? (
            <div style={S.chordGrid}>
              {voicings.slice(0, 6).map((v, i) => (
                <div key={i} style={S.chordCard}>
                  <ChordDiagram frets={v.frets} />
                  <div style={S.chordCardLabel}>{i === 0 ? "posição base" : `posição ${i + 1}`}</div>
                </div>
              ))}
            </div>
          ) : <p style={S.tunerMsg}>Diagrama indisponível para esse acorde.</p>}
        </div>
      </div>
    );
  }

  /* ----------------------------- IMPORT ---------------------------- */
  if (view === "import") {
    return (
      <div className="palco-root" style={S.page}>
        <style>{CSS}</style>
        <div style={S.glow} />
        {overlays}
        <div className="palco-scroll" style={S.importWrap}>
          <button className="palco-btn palco-icon" style={S.importBack} onClick={() => (library.albums.length ? backToAlbums() : null)}><ChevronLeft size={18} strokeWidth={2.2} /><span style={{ marginLeft: 4 }}>Álbuns</span></button>
          <h1 style={S.importTitle}>Importar álbum</h1>
          <p style={S.tagline}>Cole as cifras de um álbum inteiro, ou o texto bruto do <strong>Ultimate Guitar</strong> / <strong>CifraClub</strong>, ou suba um <strong>PDF do CifraClub</strong>. Reconheço também o formato manual (<code style={S.code}>Título:</code> / <code style={S.code}>---</code>).</p>
          {!preview ? (
            <>
              <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" onChange={onPdfFile} style={{ display: "none" }} />
              <div style={S.importPdfRow}>
                <button className="palco-btn palco-ghost neon" style={{ ...S.btnGhost, opacity: pdfBusy ? 0.6 : 1 }} onClick={() => pdfInputRef.current && pdfInputRef.current.click()} disabled={pdfBusy}><Upload size={17} strokeWidth={2} /> {pdfBusy ? "Lendo PDF…" : "Subir PDF (CifraClub)"}</button>
                <span style={S.importPdfHint}>ou importe de um link / cole abaixo</span>
              </div>
              <div style={S.importLinkRow}>
                <input className="palco-input" style={{ ...S.input, flex: 1, minWidth: 170 }} value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="Cole um link .txt (GitHub Gist raw, Dropbox…)" onKeyDown={(e) => { if (e.key === "Enter") importFromLink(); }} />
                <button className="palco-btn palco-ghost" style={{ ...S.btnGhost, opacity: linkBusy || !linkUrl.trim() ? 0.5 : 1 }} onClick={importFromLink} disabled={linkBusy || !linkUrl.trim()}><LinkIcon size={16} strokeWidth={2.1} /> {linkBusy ? "Baixando…" : "Importar link"}</button>
              </div>
              <p style={S.importLinkHint}>Guarde suas cifras num arquivo <code style={S.code}>.txt</code> (com <code style={S.code}>Título:</code> e <code style={S.code}>---</code> entre as músicas) no seu Drive/Dropbox/GitHub e cole o link público aqui. Cada um é responsável pelas próprias cifras.</p>
              <textarea className="palco-textarea" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={"Cole o álbum aqui…\n\nTítulo: Minha música\n[Intro] C  G  Am  F\n\nC           G\nLetra..."} style={S.textarea} spellCheck={false} />
              {importErr && <div style={S.errorBox}>{importErr}</div>}
              <div style={S.importActions}>
                <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, opacity: raw.trim() ? 1 : 0.45, cursor: raw.trim() ? "pointer" : "not-allowed" }} onClick={processImport} disabled={!raw.trim()}><ListMusic size={18} strokeWidth={2.2} /> Processar</button>
                <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => setRaw(SAMPLE)}><FileText size={17} strokeWidth={2} /> Usar exemplo</button>
              </div>
            </>
          ) : (
            <>
              <div style={S.previewHead}><Check size={16} color={C.teal} strokeWidth={2.6} /><span>{preview.length} {preview.length === 1 ? "música encontrada" : "músicas encontradas"}</span></div>
              <div className="palco-scroll" style={S.previewList}>
                {preview.map((s, i) => (<div key={i} style={S.previewItem}><span style={S.previewNum}>{String(i + 1).padStart(2, "0")}</span><span style={S.previewTitle}>{s.title}</span></div>))}
              </div>
              <label style={S.fieldLabel}>Nome do álbum</label>
              <input className="palco-input" style={S.input} value={albumName} onChange={(e) => setAlbumName(e.target.value)} placeholder="Ex.: MTV Unplugged in New York" />
              <div style={S.importActions}>
                <button className="palco-btn palco-primary" style={S.btnPrimary} onClick={saveNewAlbum}><FolderPlus size={18} strokeWidth={2.2} /> Salvar como novo álbum</button>
                <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => setPreview(null)}>Editar texto</button>
              </div>
              {library.albums.length > 0 && (
                <div style={S.appendRow}><span style={S.appendLabel}>ou adicionar a:</span>
                  <div style={S.chipWrap}>{library.albums.map((a) => (<button key={a.id} className="palco-btn palco-chip" style={S.chip} onClick={() => appendToAlbum(a.id)}><Disc3 size={14} strokeWidth={2} /> {a.name}</button>))}</div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  /* ----------------------------- ALBUM + PLAYER -------------------- */
  const showSidebar = !isMobile || selected === null;
  const showMain = !isMobile || selected !== null;
  const isFav = selectedSong ? favSet.has(favKey(selectedSong.albumId, selectedSong.idx)) : false;
  const needsImport = !!selectedSong && !String(selectedSong.body || "").trim();

  return (
    <div className="palco-root" style={S.page}>
      <style>{CSS}</style>
      {overlays}
      <div style={S.appShell}>
        {showSidebar && (
          <aside style={{ ...S.sidebar, width: isMobile ? "100%" : 320, borderRight: isMobile ? "none" : `1px solid ${C.borderSoft}` }}>
            <div style={S.sidebarHead}>
              <button className="palco-btn palco-icon" style={S.sideBack} onClick={backToAlbums}><ChevronLeft size={17} strokeWidth={2.2} /><span style={{ marginLeft: 3 }}>Álbuns</span></button>
              <button className="palco-btn palco-ghost" style={S.newBtn} onClick={goImport}><Plus size={16} strokeWidth={2.4} /> Importar</button>
            </div>
            <div style={S.repHeader}><span style={S.albumNameSide}>{currentAlbumName}</span><span style={S.repCount}>{activeSongs.length} {activeSongs.length === 1 ? "música" : "músicas"}</span></div>
            <div className="palco-scroll" style={S.songList}>
              {activeSongs.length === 0 && <div style={{ padding: "20px 14px", color: C.textFaint, fontSize: 13.5 }}>{currentAlbumId === "__fav__" ? "Nenhum favorito ainda. Toque na estrela de uma música." : "Álbum vazio."}</div>}
              {displaySongs.map((s, di) => {
                const active = s.ai === selected;
                const key = s.sid;
                const confirming = pendingSongDel === key;
                const canUp = listEditable && di > 0 && displaySongs[di - 1].fav === s.fav;
                const canDown = listEditable && di < displaySongs.length - 1 && displaySongs[di + 1].fav === s.fav;
                return (
                  <div key={key} className="palco-song palco-btn" style={{ ...S.songItem, background: active ? C.surface2 : "transparent", borderColor: active ? C.border : "transparent" }} onClick={() => openSong(s.ai)} role="button" tabIndex={0}>
                    <span style={{ ...S.songNum, color: active ? C.amber : C.textFaint, borderColor: active ? C.amberDeep : C.borderSoft }}>{String(di + 1).padStart(2, "0")}</span>
                    <span style={S.songMeta}><span style={{ ...S.songTitle, color: active ? C.text : C.textDim }}>{s.title}</span><span style={S.songSub}>{(s.body ? s.body.split("\n").filter((l) => l.trim()).length : 0)} linhas</span></span>
                    <div style={S.songActions} onClick={(e) => e.stopPropagation()}>
                      {confirming ? (
                        <>
                          <button className="palco-btn" style={S.confirmYes} onClick={() => deleteSong(s.albumId, s.idx)} title="Confirmar exclusão"><Check size={13} strokeWidth={2.6} /></button>
                          <button className="palco-btn" style={S.confirmNo} onClick={() => setPendingSongDel(null)} title="Cancelar"><X size={13} strokeWidth={2.6} /></button>
                        </>
                      ) : (
                        <>
                          <button className="palco-btn palco-star" style={{ ...S.songActBtn, color: s.fav ? C.amber : C.textFaint }} onClick={() => toggleFav(s.albumId, s.idx)} title={s.fav ? "Remover dos favoritos" : "Favoritar"}><Star size={15} fill={s.fav ? C.amber : "none"} strokeWidth={2} /></button>
                          {listEditable && <button className="palco-btn palco-icon" style={{ ...S.songActBtn, opacity: canUp ? 1 : 0.28, cursor: canUp ? "pointer" : "default" }} disabled={!canUp} onClick={() => moveSong(di, -1)} title="Mover para cima"><ChevronUp size={15} strokeWidth={2.3} /></button>}
                          {listEditable && <button className="palco-btn palco-icon" style={{ ...S.songActBtn, opacity: canDown ? 1 : 0.28, cursor: canDown ? "pointer" : "default" }} disabled={!canDown} onClick={() => moveSong(di, 1)} title="Mover para baixo"><ChevronDown size={15} strokeWidth={2.3} /></button>}
                          {listEditable && <button className="palco-btn palco-trash" style={S.songActBtn} onClick={() => setPendingSongDel(key)} title="Apagar música"><Trash2 size={14} strokeWidth={2.1} /></button>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {showMain && (
          <main style={selectedSong ? { ...S.main, background: K.bg, borderLeftColor: K.line } : S.main}>
            {!selectedSong ? (
              <div style={S.empty}><div style={S.emptyIcon}><Music2 size={26} color={C.textFaint} strokeWidth={1.6} /></div><p style={S.emptyTitle}>Selecione uma música</p><p style={S.emptySub}>Escolha um título na lista para abrir a cifra.</p></div>
            ) : (
              <>
                <header style={S.viewerHead}>
                  <button className="palco-btn palco-icon" style={S.backBtn} onClick={isMobile ? leaveSong : resetScroll} title={isMobile ? "Voltar à lista" : "Voltar ao topo"}><ArrowLeft size={18} strokeWidth={2.2} /><span style={{ marginLeft: 7 }}>{isMobile ? "Lista" : "Topo"}</span></button>
                  <h1 style={S.viewerTitle}>{selectedSong.title}</h1>
                  <button className="palco-btn palco-icon" style={S.headStar} onClick={() => setRename({ kind: "song", albumId: selectedSong.albumId, idx: selectedSong.idx, value: selectedSong.title })} title="Renomear música"><Pencil size={16} strokeWidth={2.1} /></button>
                  <button className="palco-btn palco-star" style={{ ...S.headStar, color: isFav ? C.amber : C.textDim }} onClick={() => toggleFav(selectedSong.albumId, selectedSong.idx)} title={isFav ? "Remover dos favoritos" : "Favoritar"}><Star size={18} fill={isFav ? C.amber : "none"} strokeWidth={2} /></button>
                  <div style={S.headControls}>
                    <div style={S.fontControls} title="Tamanho da letra (o app já ajusta sozinho à tela)">
                      <button className="palco-btn palco-icon" style={S.fontBtn} onClick={() => setFontScale((v) => Math.max(MIN_SCALE, Math.round((v - 0.1) * 20) / 20))} aria-label="Diminuir letra"><Minus size={14} strokeWidth={2.4} /></button>
                      <button className="palco-btn" style={S.fontVal} onClick={() => setFontScale(1)} title="Voltar ao tamanho automático">{Math.round(fontScale * 100)}%</button>
                      <button className="palco-btn palco-icon" style={S.fontBtn} onClick={() => setFontScale((v) => Math.min(MAX_SCALE, Math.round((v + 0.1) * 20) / 20))} aria-label="Aumentar letra"><Plus size={14} strokeWidth={2.4} /></button>
                    </div>
                  </div>
                </header>

                {needsImport ? (
                  <div className="palco-scroll" style={S.importPane}>
                    <p style={S.importPaneTitle}>Cifra ainda não importada</p>
                    {selectedSong.link && <a href={selectedSong.link} target="_blank" rel="noreferrer" style={S.ugLink}><FileText size={15} strokeWidth={2.1} /> Abrir no Ultimate-Guitar</a>}
                    <p style={S.importPaneHint}>Abra o link, selecione e copie a cifra (Ctrl+A, Ctrl+C) e cole abaixo. O Palco limpa o texto do Ultimate-Guitar automaticamente.</p>
                    <textarea className="palco-textarea" value={songImportRaw} onChange={(e) => setSongImportRaw(e.target.value)} placeholder={"Cole aqui a cifra copiada do Ultimate-Guitar…"} style={S.importPaneArea} spellCheck={false} />
                    <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, alignSelf: "flex-start", opacity: songImportRaw.trim() ? 1 : 0.45, cursor: songImportRaw.trim() ? "pointer" : "not-allowed" }} onClick={importIntoSong} disabled={!songImportRaw.trim()}><Check size={17} strokeWidth={2.4} /> Importar nesta música</button>
                  </div>
                ) : (<>
                {/* barra de ferramentas: transpor / capo / afinador */}
                <div className="palco-scroll" style={S.toolsBar}>
                  <div style={S.modeSeg}>
                    <button className="palco-btn" style={mode === "free" ? S.segActive : S.seg} onClick={() => switchMode("free")}>Palco</button>
                    <button className="palco-btn" style={mode === "karaoke" ? S.segActive : S.seg} onClick={() => switchMode("karaoke")}>Karaokê</button>
                  </div>
                  <button className="palco-btn" style={hideTabs ? S.tabToggleOn : S.tabToggle} onClick={() => setHideTabs((v) => !v)} title={hideTabs ? "Mostrar solos e tablaturas" : "Ocultar solos/tablaturas (só letra e acordes)"}>{hideTabs ? <Eye size={15} strokeWidth={2.1} /> : <EyeOff size={15} strokeWidth={2.1} />} Solos</button>
                  {mode === "free" && <button className="palco-btn palco-ghost" style={S.tunerIcon} onClick={() => setTunerOpen(true)} title="Afinador"><Mic size={16} strokeWidth={2.1} /></button>}
                  {mode === "free" && <button className="palco-btn palco-ghost" style={S.tunerIcon} onClick={() => setMetroOpen(true)} title="Metrônomo"><Timer size={16} strokeWidth={2.1} /></button>}
                  {recOn ? (
                    <button className="palco-btn" style={S.recBtnOn} onClick={() => stopRecordingAndSave(selectedSong?.title || (session && session.name) || "cifra")} title="Parar e salvar gravação">{recKind === "video" ? <Video size={14} strokeWidth={2.2} /> : <Square size={14} strokeWidth={2.4} fill="#fff" />} <span style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>{fmtMMSS(recSec)}</span> ■</button>
                  ) : (<>
                    <button className="palco-btn" style={S.recBtn} onClick={() => startRecording("audio")} title="Gravar áudio desta cifra"><Circle size={14} strokeWidth={0} fill={C.red} /> Áudio</button>
                    <button className="palco-btn" style={S.recBtn} onClick={() => startRecording("video")} title="Gravar vídeo (câmera) — a cifra continua aberta"><Video size={14} strokeWidth={2.1} /> Vídeo</button>
                  </>)}
                  <div style={S.toolGroup}>
                    <span style={S.toolLabel}>Tom</span>
                    <button className="palco-btn palco-icon" style={S.toolBtn} onClick={() => changeTranspose(Math.max(-11, transpose - 1))}><Minus size={14} strokeWidth={2.5} /></button>
                    <span style={{ ...S.toolVal, color: transpose ? C.amber : C.textDim }}>{transpose > 0 ? "+" : ""}{transpose}</span>
                    <button className="palco-btn palco-icon" style={S.toolBtn} onClick={() => changeTranspose(Math.min(11, transpose + 1))}><Plus size={14} strokeWidth={2.5} /></button>
                  </div>
                  <div style={S.toolGroup}>
                    <span style={S.toolLabel}>Capo</span>
                    <button className="palco-btn palco-icon" style={S.toolBtn} onClick={() => changeCapo(Math.max(0, capo - 1))}><Minus size={14} strokeWidth={2.5} /></button>
                    <span style={{ ...S.toolVal, color: capo ? C.amber : C.textDim }}>{capo === 0 ? "—" : `${capo}ª`}</span>
                    <button className="palco-btn palco-icon" style={S.toolBtn} onClick={() => changeCapo(Math.min(11, capo + 1))}><Plus size={14} strokeWidth={2.5} /></button>
                  </div>
                  {(transpose !== 0 || capo !== 0) && <button className="palco-btn palco-icon" style={S.toolReset} onClick={resetToneCapo} title="Zerar tom e capo"><RotateCcw size={13} strokeWidth={2.3} /></button>}
                  {selectedSong.link && <a href={selectedSong.link} target="_blank" rel="noreferrer" style={{ ...S.ugTool, marginLeft: "auto" }} title="Abrir cifra no Ultimate-Guitar"><FileText size={14} strokeWidth={2.1} /></a>}
                </div>

                {capo > 0 && (
                  <div style={S.stageBar}>
                    <div className="neon-pulse" style={S.capoBanner}><AlertTriangle size={15} strokeWidth={2.6} /> CAPO NA {capo}ª CASA</div>
                  </div>
                )}

                <div style={S.cifraWrap}>
                  <div ref={scrollRef} className="palco-scroll" style={{ ...S.cifraScroll, touchAction: "pan-x pan-y" }} onPointerDown={onCifraDown} onPointerMove={onCifraMove} onPointerUp={onCifraUp} onPointerCancel={onCifraUp}>
                    <div style={{ ...S.cifra, fontSize: effFs, lineHeight: 1.5, willChange: playing ? "transform" : "auto" }}>
                      {(() => {
                        const kON = mode === "karaoke" && karSync;
                        let activeKey = null;
                        if (kON) { for (const w of karSync.flat) { if (w.t <= kar.time) activeKey = w.li + ":" + w.wi; else break; } }
                        const setRef = (li) => (el) => { lineEls.current[li] = el; };
                        const smartOnLines = smart.on && wrapOn;
                        return displayLines.map((ln) => {
                          const lk = ln.ok != null ? ln.ok : ln.key;
                          const hl = smartKey != null && lk === smartKey ? S.smartLine : null;
                          const lineProps = smartOnLines ? { "data-lk": lk, onClick: () => smartJumpToLine(ln) } : { "data-lk": lk };
                          if (ln.kind === "blank") return <div key={ln.key} ref={kON ? setRef(ln.key) : undefined} style={{ height: effFs * 0.7 }} />;
                          if (ln.kind === "section") return <div key={ln.key} {...lineProps} ref={kON ? setRef(ln.key) : undefined} style={{ color: K.section, fontWeight: 700, whiteSpace: "pre" }}>{ln.text}</div>;
                          if (ln.kind === "chord") return <div key={ln.key} {...lineProps} ref={kON ? setRef(ln.key) : undefined} style={{ color: K.chord, fontWeight: 700, whiteSpace: "pre", ...(ln.tab ? S.tabLine : null), ...hl }}>{renderChordLine(ln.text, displayShift, onChordTap, simplify)}</div>;
                          if (kON && karSync.wordsByLine[ln.key]) return <div key={ln.key} ref={setRef(ln.key)} style={{ whiteSpace: "pre" }}>{renderKaraokeLyric(ln.text, karSync.wordsByLine[ln.key], kar.time, ln.key, activeKey)}</div>;
                          return <div key={ln.key} {...lineProps} ref={kON ? setRef(ln.key) : undefined} style={{ color: K.lyric, fontWeight: 500, whiteSpace: "pre", ...(ln.tab ? S.tabLine : null) }}>{ln.text || " "}</div>;
                        });
                      })()}
                      <div style={{ height: 160 }} />
                    </div>
                  </div>
                  {mode === "gighero" && <div style={S.hitLine} />}
                  {mode === "gighero" && <div className="neon-text" style={S.gigFloat}>Boa!</div>}
                </div>

                {mode === "free" ? (
                  <div style={S.transportZone}>
                    <div style={S.scrollSeg}>
                      <button className="palco-btn" style={scrollMode === "std" ? S.segActive : S.seg} onClick={() => { if (scrollMode !== "std") { stopSmart(); setScrollMode("std"); } }}>Padrão</button>
                      <button className="palco-btn" style={scrollMode === "smart" ? S.segActive : S.seg} onClick={() => { if (scrollMode !== "smart") { setPlaying(false); setScrollMode("smart"); } }}><Mic size={12} strokeWidth={2.4} style={{ marginRight: 4, verticalAlign: "-1px" }} />Inteligente</button>
                    </div>
                    {scrollMode === "smart" ? (
                      <div style={S.smartPanel}>
                        <div style={S.smartTop}>
                          <button className="palco-btn palco-play" style={{ ...S.playBtn, background: smart.on ? C.amber : C.surface2, color: smart.on ? "#1a140a" : C.amber, borderColor: smart.on ? C.amber : C.border }} onClick={smart.on ? stopSmart : startSmart} title={smart.on ? "Parar de ouvir" : "Começar a ouvir"}>{smart.on ? <Square size={20} strokeWidth={2.4} fill="#1a140a" /> : <Mic size={22} strokeWidth={2.2} />}</button>
                          <div style={S.smartInfo}>
                            <div style={S.smartStatus}>
                              {smart.status === "starting" ? "Abrindo o microfone…"
                                : smart.status === "error" ? smart.error
                                : !smart.on ? "Toque no microfone e comece a tocar. A tela espera a introdução."
                                : smart.pos < 0 ? "Ouvindo… toque o primeiro acorde"
                                : smart.hear ? <span>Ouvindo <strong style={{ color: C.amber }}>{smart.hear}</strong></span> : "Ouvindo…"}
                            </div>
                            <div style={S.levelTrack}><div ref={levelRef} style={S.levelBar} /></div>
                          </div>
                          <button className="palco-btn palco-icon" style={S.resetBtn} onClick={smartReset} title="Voltar ao início da música"><RotateCcw size={18} strokeWidth={2.2} /></button>
                        </div>
                        {chordSeq.seq.length > 0 && (
                          <div style={S.chordStrip} data-pos={smart.pos}>
                            {chordSeq.seq.slice(Math.max(0, smart.pos), Math.max(0, smart.pos) + 6).map((c, i) => (
                              <span key={Math.max(0, smart.pos) + i} style={i === 0 && smart.pos >= 0 ? S.chordChipOn : S.chordChip}>{c.label}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                    <div style={S.transport}>
                      <button className="palco-btn palco-play" style={{ ...S.playBtn, background: playing ? C.amber : C.surface2, color: playing ? "#1a140a" : C.amber, borderColor: playing ? C.amber : C.border }} onClick={() => setPlaying((p) => !p)} title={playing ? "Pausar" : "Tocar"}>{playing ? <Pause size={22} strokeWidth={2.4} fill="#1a140a" /> : <Play size={22} strokeWidth={2.2} fill={C.amber} style={{ marginLeft: 2 }} />}</button>
                      <div style={S.speedBlock}>
                        <div style={S.speedTop}><span style={S.speedLabel}>Velocidade</span><span style={S.speedVal}>{speed}</span></div>
                        <input className="palco-range" type="range" min={0} max={SPEEDS.length - 1} step={1} value={Math.max(0, SPEEDS.indexOf(speed))} onChange={(e) => changeSpeed(SPEEDS[Number(e.target.value)])} style={{ width: "100%" }} />
                        <div style={S.speedScale}><span>Lento</span><span>Rápido</span></div>
                      </div>
                      <button className="palco-btn palco-icon" style={S.resetBtn} onClick={resetScroll} title="Voltar ao início"><RotateCcw size={18} strokeWidth={2.2} /></button>
                    </div>
                    )}
                  </div>
                ) : mode === "karaoke" ? (
                  <div style={S.transportZone}>
                    <div style={S.karPanel}>
                      <input ref={audioFileRef} type="file" accept="audio/*" onChange={onAudioFileChange} style={{ display: "none" }} />
                      {kar.src === "youtube" && <div style={S.ytWrap} ref={ytDivRef} />}
                      <audio ref={audioElRef}
                        onLoadedMetadata={(e) => setKar((k) => ({ ...k, ready: true, dur: e.target.duration || 0 }))}
                        onPlay={() => { setKar((k) => ({ ...k, playing: true })); startKarLoop(); }}
                        onPause={() => { setKar((k) => ({ ...k, playing: false })); cancelAnimationFrame(karRafRef.current); }}
                        onEnded={() => { setKar((k) => ({ ...k, playing: false })); cancelAnimationFrame(karRafRef.current); }}
                        style={{ display: "none" }} />
                      {kar.src === "none" ? (
                        <div style={S.karSourceRow}>
                          <span style={S.karHint}>Escolha a música para a cifra acompanhar:</span>
                          <div style={S.karBtns}>
                            <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={pickAudioFile}><Upload size={16} strokeWidth={2.1} /> Áudio do aparelho</button>
                            <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => setKar((k) => ({ ...k, src: "ytinput" }))}><Youtube size={16} strokeWidth={2.1} /> YouTube</button>
                          </div>
                        </div>
                      ) : kar.src === "ytinput" ? (
                        <div style={S.karSourceRow}>
                          <input ref={ytInputRef} className="palco-input" style={S.input} defaultValue={kar.url} placeholder="Cole o link do YouTube…" onKeyDown={(e) => { if (e.key === "Enter") loadYoutube(e.target.value); }} />
                          <div style={S.karBtns}>
                            <button className="palco-btn palco-primary" style={S.btnPrimary} onClick={() => loadYoutube(ytInputRef.current ? ytInputRef.current.value : "")}>Carregar</button>
                            <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={() => setKar((k) => ({ ...k, src: "none" }))}>Voltar</button>
                          </div>
                        </div>
                      ) : (
                        <div style={S.karControls}>
                          <button className="palco-btn palco-play" style={{ ...S.playBtn, background: kar.playing ? C.amber : C.surface2, color: kar.playing ? "#1a140a" : C.amber, borderColor: kar.playing ? C.amber : C.border }} onClick={karToggle} title={kar.playing ? "Pausar" : "Tocar"}>{kar.playing ? <Pause size={22} strokeWidth={2.4} fill="#1a140a" /> : <Play size={22} strokeWidth={2.2} fill={C.amber} style={{ marginLeft: 2 }} />}</button>
                          <div style={S.karMid}>
                            <div style={S.karSeekRow}>
                              <span style={S.karTime}>{fmtMMSS(kar.time)}</span>
                              <input className="palco-range" type="range" min={0} max={1000} value={kar.dur ? Math.round((kar.time / kar.dur) * 1000) : 0} onChange={(e) => karSeek(Number(e.target.value) / 1000)} style={{ flex: 1 }} />
                              <span style={S.karTime}>{fmtMMSS(kar.dur)}</span>
                            </div>
                            <div style={S.karVolRow}>
                              <button className="palco-btn palco-icon" style={S.karIcon} onClick={() => setKarMuted((v) => !v)} title={karMuted ? "Ativar som" : "Mudo"}>{karMuted ? <VolumeX size={16} strokeWidth={2.1} /> : <Volume2 size={16} strokeWidth={2.1} />}</button>
                              <input className="palco-range" type="range" min={0} max={100} value={Math.round(karVol * 100)} onChange={(e) => setKarVol(Number(e.target.value) / 100)} style={{ width: 90 }} />
                              <span style={S.karTag}>{kar.src === "youtube" ? "YouTube" : kar.fileName}</span>
                              <button className="palco-btn palco-icon" style={S.karIcon} onClick={changeKarSource} title="Trocar fonte"><X size={16} strokeWidth={2.1} /></button>
                            </div>
                          </div>
                        </div>
                      )}
                      {karError && <div style={S.karErr}>{karError}</div>}
                    </div>
                  </div>
                ) : (
                  <div style={S.transportZone}>
                    <div style={S.gigPanel}>
                      <div style={S.gigHud}>
                        <div style={S.gigStat}><span style={S.gigStatLabel}>Pontos</span><span style={S.gigScore}>0</span></div>
                        <div style={S.gigStat}><span style={S.gigStatLabel}>Combo</span><span style={S.gigCombo}>x1</span></div>
                        <div style={S.gigFeedback}>Pronto?</div>
                      </div>
                      <button className="palco-btn palco-primary neon" style={{ ...S.btnPrimary, opacity: 0.6, cursor: "not-allowed" }} disabled><Play size={17} strokeWidth={2.2} fill="#1a140a" /> Iniciar GigHero</button>
                      <p style={S.gigHint}>Validação pelo afinador chega no próximo update — a estrutura (linha do tempo, placar, combo e feedback) já está pronta.</p>
                    </div>
                  </div>
                )}
                </>)}
              </>
            )}
          </main>
        )}
      </div>

      {popovers.map((p) => <ChordPopover key={p.id} data={p} onClose={() => closePopover(p.id)} onMove={(x, y) => movePopover(p.id, x, y)} />)}
      {popovers.length >= 1 && <button className="palco-btn palco-ghost neon" style={S.popClearAll} onClick={() => setPopovers([])}><EyeOff size={15} strokeWidth={2.3} /> Ocultar acordes ({popovers.length})</button>}
      {tunerOpen && <Tuner onClose={() => setTunerOpen(false)} />}
      {metroOpen && <Metronome onClose={() => setMetroOpen(false)} />}
      {renameModal}
    </div>
  );
}
