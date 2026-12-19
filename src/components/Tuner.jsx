import React, { useState, useRef, useEffect } from "react";
import { Mic, X, Guitar, Square } from "lucide-react";
import { acquireMic, releaseMic } from "../lib/mic.js";
import { SHARP } from "../lib/music.js";
import { autoCorrelate, freqToNote } from "../lib/pitch.js";
import { C, S } from "../lib/theme.js";

/* ----------------------------- afinador --------------------------- */
// agulha analógica longa (estilo app de afinador): mostra o desvio em cents num arco
export function TunerGauge({ note, cents, color }) {
  const cx = 150, cy = 190, L = 156;
  const clamped = Math.max(-50, Math.min(50, cents || 0));
  const ang = (clamped / 50) * 48; // graus a partir da vertical
  const rad = (a) => (a * Math.PI) / 180;
  const tipX = cx + L * Math.sin(rad(ang)), tipY = cy - L * Math.cos(rad(ang));
  const ticks = [];
  for (let c = -50; c <= 50; c += 5) {
    const a = (c / 50) * 48, major = c % 25 === 0, zero = c === 0;
    const Ro = 176, Ri = major ? 148 : 162;
    ticks.push({ x1: cx + Ri * Math.sin(rad(a)), y1: cy - Ri * Math.cos(rad(a)), x2: cx + Ro * Math.sin(rad(a)), y2: cy - Ro * Math.cos(rad(a)), major, zero });
  }
  return (
    <svg viewBox="0 0 300 205" style={{ width: "100%", maxWidth: 360, display: "block", margin: "2px auto 0" }}>
      {ticks.map((t, i) => (
        <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.zero ? C.green : "rgba(255,255,255,.22)"} strokeWidth={t.zero ? 3 : t.major ? 2.2 : 1.3} strokeLinecap="round" />
      ))}
      <text x="8" y="150" fill={C.textFaint} fontSize="22" fontWeight="700">♭</text>
      <text x="276" y="150" fill={C.textFaint} fontSize="22" fontWeight="700">♯</text>
      <line x1={cx} y1={cy} x2={tipX} y2={tipY} stroke={color} strokeWidth={3.2} strokeLinecap="round" style={{ transition: "all .09s linear" }} />
      <circle cx={cx} cy={cy} r={9} fill={color} />
      <circle cx={cx} cy={cy} r={16} fill="none" stroke={color} strokeWidth={2} opacity={0.35} />
    </svg>
  );
}

export const TUNINGS = [
  { id: "padrao", name: "Padrão", notes: ["E", "A", "D", "G", "B", "E"] },
  { id: "dropd", name: "Drop D", notes: ["D", "A", "D", "G", "B", "E"] },
  { id: "meiotom", name: "½ tom ↓", notes: ["D#", "G#", "C#", "F#", "A#", "D#"] },
  { id: "umtom", name: "1 tom ↓", notes: ["D", "G", "C", "F", "A", "D"] },
  { id: "dadgad", name: "DADGAD", notes: ["D", "A", "D", "G", "A", "D"] },
  { id: "openg", name: "Open G", notes: ["D", "G", "D", "G", "B", "D"] },
  { id: "opend", name: "Open D", notes: ["D", "A", "D", "F#", "A", "D"] },
];
export function Tuner({ onClose, inline }) {
  const [state, setState] = useState("idle"); // idle | listening | denied | unsupported
  const [note, setNote] = useState(null); // {name, octave, cents}
  const [tuningIdx, setTuningIdx] = useState(0);
  const ctxRef = useRef(null), streamRef = useRef(null), rafRef = useRef(null);
  const tuning = TUNINGS[tuningIdx];

  const stop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) { streamRef.current = null; releaseMic(); } // microfone compartilhado: só fecha quando o último usuário libera
    if (ctxRef.current && ctxRef.current.state !== "closed") ctxRef.current.close();
  };
  const stopListening = () => { stop(); rafRef.current = null; streamRef.current = null; ctxRef.current = null; setNote(null); setState("idle"); };
  useEffect(() => () => stop(), []);
  // já autorizado neste aparelho? abre ouvindo direto, sem a tela "Permitir microfone"
  useEffect(() => {
    let alive = true;
    const go = () => { if (alive) start(); };
    try {
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: "microphone" }).then((p) => {
          if (p.state === "granted") go();
          else if (p.state === "prompt" && localStorage.getItem("mystage_mic_ok") === "1") go();
        }).catch(() => { if (localStorage.getItem("mystage_mic_ok") === "1") go(); });
      } else if (localStorage.getItem("mystage_mic_ok") === "1") go();
    } catch (e) {}
    return () => { alive = false; };
  }, []);

  const startingRef = useRef(false);
  const start = async () => {
    if (streamRef.current || startingRef.current) return; // já ouvindo
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setState("unsupported"); return; }
    startingRef.current = true;
    try {
      const stream = await acquireMic();
      try { localStorage.setItem("mystage_mic_ok", "1"); } catch (e) {} // lembra que já autorizou
      streamRef.current = stream;
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser(); analyser.fftSize = 4096;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      setState("listening");
      let lastT = 0, lastGood = 0, ema = null, lastName = null;
      const hist = [];
      const loop = (t) => {
        rafRef.current = requestAnimationFrame(loop);
        if (t - lastT < 55) return; lastT = t;
        analyser.getFloatTimeDomainData(buf);
        const freq = autoCorrelate(buf, ctx.sampleRate);
        if (freq > 0 && freq >= 55 && freq <= 1400) {
          if (t - lastGood > 500) { hist.length = 0; ema = null; lastName = null; } // recomeça após silêncio
          lastGood = t;
          hist.push(freq); if (hist.length > 7) hist.shift();
          const sorted = [...hist].sort((a, b) => a - b);
          const med = sorted[sorted.length >> 1];
          const good = hist.filter((x) => Math.abs(1200 * Math.log2(x / med)) < 55); // descarta erros de oitava/ruído
          const avg = good.reduce((s, x) => s + x, 0) / good.length;
          const n = freqToNote(avg);
          if (n.name !== lastName) { ema = n.cents; lastName = n.name; }            // troca de nota: reinicia a suavização
          else ema = ema == null ? n.cents : ema + (n.cents - ema) * 0.25;          // suaviza os cents → agulha estável
          setNote({ name: n.name, octave: n.octave, cents: Math.round(ema), hz: Math.round(avg * 10) / 10 });
        }
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (e) { try { localStorage.removeItem("mystage_mic_ok"); } catch (er) {} setState("denied"); }
    finally { startingRef.current = false; }
  };

  const cents = note ? note.cents : 0;
  const inTune = note && Math.abs(cents) <= 5;
  const color = !note ? C.textFaint : inTune ? C.green : Math.abs(cents) <= 15 ? C.amber : C.red;
  const tuningPanel = (
    <>
      <div className="palco-scroll" style={S.tuningChips}>
        {TUNINGS.map((tu, i) => <button key={tu.id} className="palco-btn" style={i === tuningIdx ? S.chordPickOn : S.chordPick} onClick={() => setTuningIdx(i)}>{tu.name}</button>)}
      </div>
      <div style={S.tuningTargets}>
        {tuning.notes.map((nm, i) => <span key={i} style={{ ...S.tuningTarget, ...(note && note.name === nm ? { background: color, color: "#141110", borderColor: color } : {}) }}>{nm}</span>)}
      </div>
    </>
  );

  if (inline) {
    const active = state === "listening";
    return (
      <div style={active ? S.tunerSection : S.tunerSectionSlim}>
        <div style={{ ...S.sectionHead, marginBottom: active ? 10 : 0 }}>
          <Mic size={16} color={C.amber} strokeWidth={2.2} /><span style={S.sessionCardTitle}>Afinador</span>
          {active
            ? <button className="palco-btn palco-ghost" style={{ ...S.iconGhost, marginLeft: "auto", color: C.textDim }} onClick={stopListening} title="Parar afinador"><Square size={14} strokeWidth={2.3} /> Parar</button>
            : <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, marginLeft: "auto" }} onClick={start}><Mic size={16} strokeWidth={2.2} /> Afinar</button>}
        </div>
        {active && (
          <div style={S.tunerBody}>
            <div style={{ ...S.tunerNote, color }}>{note ? note.name : "—"}<span style={S.tunerOct}>{note ? note.octave : ""}</span></div>
            <div style={S.tunerHz}>{note ? (note.hz ? `${note.hz.toFixed(1)} Hz` : " ") : "Toque a corda"}</div>
            <TunerGauge note={note} cents={cents} color={color} />
            <div style={S.tunerReadout}>{note ? (inTune ? <span style={{ color: C.green, fontWeight: 800 }}>{"✓ afinado"}</span> : <span style={{ color, fontWeight: 800 }}>{cents > 0 ? "+" : ""}{cents} cents {"·"} {cents > 0 ? "afrouxe a corda" : "aperte a corda"}</span>) : "ouvindo..."}</div>
            <div style={S.tunerStrip}>{SHARP.map((nm) => (<span key={nm} style={{ ...S.tunerStripNote, color: note && note.name === nm ? color : C.textFaint, fontWeight: note && note.name === nm ? 800 : 500, transform: note && note.name === nm ? "scale(1.25)" : "none" }}>{nm}</span>))}</div>
            {tuningPanel}
          </div>
        )}
        {(state === "denied" || state === "unsupported") && (
          <p style={{ ...S.tunerFine, marginTop: 8 }}>{state === "denied" ? "Microfone bloqueado. Autorize o acesso nas permissões do navegador e toque em Afinar de novo." : "Este navegador não dá acesso ao microfone aqui. Hospede em https para usar o afinador."}</p>
        )}
      </div>
    );
  }

  return (
    <div style={S.tunerOverlay} onClick={onClose}>
      <div style={S.tunerCard} onClick={(e) => e.stopPropagation()}>
        <div style={S.tunerHead}><div style={{ display: "flex", alignItems: "center", gap: 9 }}><Mic size={18} color={C.amber} strokeWidth={2.2} /><span style={S.tunerTitle}>Afinador</span></div><button className="palco-btn palco-icon" style={S.popClose} onClick={onClose}><X size={16} strokeWidth={2.3} /></button></div>

        {state === "idle" && (
          <div style={S.tunerBody}>
            <Guitar size={40} color={C.textFaint} strokeWidth={1.4} />
            <p style={S.tunerMsg}>Toque uma corda de cada vez. O afinador mostra a nota e se está alta ou baixa.</p>
            <button className="palco-btn palco-primary" style={S.btnPrimary} onClick={start}><Mic size={17} strokeWidth={2.2} /> Permitir microfone</button>
            <p style={S.tunerFine}>Precisa de permissão do microfone. Em página aberta como arquivo local (file://) o navegador costuma bloquear — funciona ao hospedar em https.</p>
          </div>
        )}
        {(state === "denied" || state === "unsupported") && (
          <div style={S.tunerBody}>
            <p style={S.tunerMsg}>{state === "denied" ? "Microfone bloqueado. Autorize o acesso nas permissões do navegador e tente de novo." : "Este navegador não dá acesso ao microfone aqui (comum em arquivo local). Hospede em https para usar o afinador."}</p>
            <button className="palco-btn palco-ghost" style={S.btnGhost} onClick={start}>Tentar de novo</button>
          </div>
        )}
        {state === "listening" && (
          <div style={S.tunerBody}>
            <div style={{ ...S.tunerNote, color }}>{note ? note.name : "—"}<span style={S.tunerOct}>{note ? note.octave : ""}</span></div>
            <div style={S.tunerHz}>{note && note.hz ? `${note.hz.toFixed(1)} Hz` : " "}</div>
            <TunerGauge note={note} cents={cents} color={color} />
            <div style={S.tunerScale}><span>♭ baixo</span><span style={{ color: inTune ? C.green : C.textFaint, fontWeight: 700 }}>{note ? (inTune ? "✓ afinado" : `${cents > 0 ? "+" : ""}${cents}¢`) : "ouvindo…"}</span><span>alto ♯</span></div>
            {tuningPanel}
          </div>
        )}
      </div>
    </div>
  );
}
