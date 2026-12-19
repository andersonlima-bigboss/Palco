import React, { useState, useRef, useEffect } from "react";
import { Play, Plus, Minus, X, Square, Circle, Timer } from "lucide-react";
import { C, FONT_MONO, S } from "../lib/theme.js";

/* ---------------------------- metrônomo --------------------------- */
export function Metronome({ onClose }) {
  const [playing, setPlaying] = useState(false);
  const [bpm, setBpm] = useState(100);
  const [beats, setBeats] = useState(4);
  const [cur, setCur] = useState(-1);
  const ctxRef = useRef(null), timerRef = useRef(null), stRef = useRef({ nextTime: 0, beat: 0 });
  const bpmRef = useRef(bpm), beatsRef = useRef(beats), tapRef = useRef([]);
  bpmRef.current = bpm; beatsRef.current = beats;
  const click = (time, accent) => {
    const ctx = ctxRef.current; if (!ctx) return;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.value = accent ? 1600 : 1050;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(accent ? 0.7 : 0.45, time + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    osc.connect(g); g.connect(ctx.destination); osc.start(time); osc.stop(time + 0.06);
  };
  const scheduler = () => {
    const ctx = ctxRef.current; if (!ctx) return; const st = stRef.current;
    while (st.nextTime < ctx.currentTime + 0.12) {
      const pos = st.beat % beatsRef.current;
      click(st.nextTime, pos === 0);
      const delay = (st.nextTime - ctx.currentTime) * 1000;
      setTimeout(() => setCur(pos), Math.max(0, delay));
      st.nextTime += 60 / bpmRef.current; st.beat++;
    }
  };
  const start = () => {
    const ctx = ctxRef.current || new (window.AudioContext || window.webkitAudioContext)();
    ctxRef.current = ctx; if (ctx.state === "suspended") ctx.resume();
    stRef.current = { nextTime: ctx.currentTime + 0.08, beat: 0 };
    timerRef.current = setInterval(scheduler, 25); setPlaying(true);
  };
  const stop = () => { if (timerRef.current) clearInterval(timerRef.current); timerRef.current = null; setPlaying(false); setCur(-1); };
  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); if (ctxRef.current && ctxRef.current.state !== "closed") ctxRef.current.close(); }, []);
  const tap = () => {
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : new Date().getTime();
    const arr = tapRef.current.filter((t) => now - t < 2500); arr.push(now); tapRef.current = arr;
    if (arr.length >= 2) {
      let sum = 0; for (let i = 1; i < arr.length; i++) sum += arr[i] - arr[i - 1];
      setBpm(Math.max(30, Math.min(300, Math.round(60000 / (sum / (arr.length - 1))))));
    }
  };
  const setB = (v) => setBpm(Math.max(30, Math.min(300, v)));
  return (
    <div style={S.tunerOverlay} onClick={() => { stop(); onClose && onClose(); }}>
      <div style={S.tunerCard} onClick={(e) => e.stopPropagation()}>
        <div style={S.tunerHead}><div style={{ display: "flex", alignItems: "center", gap: 9 }}><Timer size={18} color={C.amber} strokeWidth={2.2} /><span style={S.tunerTitle}>Metrônomo</span></div><button className="palco-btn palco-icon" style={S.popClose} onClick={() => { stop(); onClose && onClose(); }}><X size={16} strokeWidth={2.3} /></button></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "center", padding: "16px 4px 6px" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 46, fontWeight: 700, color: C.text, lineHeight: 1 }}>{bpm}<span style={{ fontSize: 15, color: C.textFaint, fontWeight: 600 }}> BPM</span></div>
          <div style={{ display: "flex", gap: 9 }}>
            {Array.from({ length: beats }).map((_, i) => <span key={i} style={{ width: i === 0 ? 16 : 13, height: i === 0 ? 16 : 13, borderRadius: "50%", background: playing && cur === i ? (i === 0 ? C.amber : C.green) : C.surface2, border: `1px solid ${playing && cur === i ? "transparent" : C.borderSoft}`, transition: "background .05s" }} />)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button className="palco-btn palco-icon" style={S.toolReset} onClick={() => setB(bpm - 5)}><Minus size={15} strokeWidth={2.5} /></button>
            <input className="palco-range" type="range" min={40} max={240} step={1} value={bpm} onChange={(e) => setB(Number(e.target.value))} style={{ width: 180 }} />
            <button className="palco-btn palco-icon" style={S.toolReset} onClick={() => setB(bpm + 5)}><Plus size={15} strokeWidth={2.5} /></button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            <span style={S.toolLabel}>Compasso</span>
            {[2, 3, 4, 6].map((n) => <button key={n} className="palco-btn" style={n === beats ? S.segActive : S.seg} onClick={() => setBeats(n)}>{n}/4</button>)}
            <button className="palco-btn" style={S.tabToggle} onClick={tap} title="Toque no ritmo para definir o BPM"><Circle size={12} strokeWidth={0} fill={C.amber} /> Bater</button>
          </div>
          <button className="palco-btn palco-primary" style={{ ...S.btnPrimary, justifyContent: "center", width: "100%", background: playing ? C.red : C.amberDeep, color: playing ? "#fff" : "#1a140a" }} onClick={() => (playing ? stop() : start())}>{playing ? <><Square size={16} strokeWidth={2.4} fill="#fff" /> Parar</> : <><Play size={17} strokeWidth={2.4} fill="#1a140a" /> Iniciar</>}</button>
        </div>
      </div>
    </div>
  );
}
