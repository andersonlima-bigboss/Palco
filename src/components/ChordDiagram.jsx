import React, { useState, useRef, useMemo } from "react";
import { ChevronLeft, X, ChevronRight } from "lucide-react";
import { chordDiagram, chordVariations, computeFingering } from "../lib/music.js";
import { C, FONT_MONO, FONT_UI, NEON_GREEN, S } from "../lib/theme.js";

/* ------------------------ popover de diagrama --------------------- */
export function ChordPopover({ data, onClose, onMove }) {
  const voicings = useMemo(() => {
    let v = chordVariations(data.name);
    if (!v.length) { const d = chordDiagram(data.name); if (d) v = [{ frets: d.frets, approx: d.approx }]; }
    return v;
  }, [data.name]);
  const [vi, setVi] = useState(0);
  const idx = voicings.length ? ((vi % voicings.length) + voicings.length) % voicings.length : 0;
  const cur = voicings[idx] || null;
  const [scale, setScale] = useState(1);
  const ptrs = useRef(new Map());
  const gest = useRef(null);
  const dist2 = (m) => { const p = [...m.values()]; return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); };
  const onDown = (e) => {
    if (e.target.closest("button")) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (er) {}
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) gest.current = { type: "drag", ox: data.x, oy: data.y, sx: e.clientX, sy: e.clientY };
    else if (ptrs.current.size === 2) gest.current = { type: "pinch", d0: dist2(ptrs.current), s0: scale };
  };
  const onMv = (e) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gest.current; if (!g) return;
    if (g.type === "drag" && ptrs.current.size === 1) onMove(Math.max(2, g.ox + (e.clientX - g.sx)), Math.max(2, g.oy + (e.clientY - g.sy)));
    else if (g.type === "pinch" && ptrs.current.size >= 2) setScale(Math.max(0.55, Math.min(1.8, g.s0 * (dist2(ptrs.current) / (g.d0 || 1)))));
  };
  const onUp = (e) => {
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size === 1) { const pt = [...ptrs.current.values()][0]; gest.current = { type: "drag", ox: data.x, oy: data.y, sx: pt.x, sy: pt.y }; }
    else if (ptrs.current.size === 0) gest.current = null;
  };
  return (
    <div style={{ ...S.popCard, left: data.x, top: data.y, transform: `scale(${scale})`, transformOrigin: "top left", touchAction: "none" }}
      onPointerDown={onDown} onPointerMove={onMv} onPointerUp={onUp} onPointerCancel={onUp}>
      <div style={S.popHead} title="Arraste para mover · pinça para redimensionar">
        <span style={S.popName}>{data.name}</span>
        <button className="palco-btn palco-icon" style={S.popClose} onClick={onClose}><X size={13} strokeWidth={2.6} /></button>
      </div>
      {cur ? (<>
        <ChordDiagram frets={cur.frets} />
        {voicings.length > 1 ? (
          <div style={S.popNav}>
            <button className="palco-btn palco-icon" style={S.popNavBtn} onClick={() => setVi(idx - 1)} title="Posição anterior"><ChevronLeft size={16} strokeWidth={2.4} /></button>
            <span style={S.popNavLabel}>{idx + 1}/{voicings.length}{cur.approx ? " · aprox." : ""}</span>
            <button className="palco-btn palco-icon" style={S.popNavBtn} onClick={() => setVi(idx + 1)} title="Próxima posição"><ChevronRight size={16} strokeWidth={2.4} /></button>
          </div>
        ) : <div style={S.popHint}>{cur.approx ? "forma aproximada" : "violão · destro"}</div>}
      </>) : <div style={S.popNone}>Diagrama indisponível.</div>}
    </div>
  );
}
export function ChordDiagram({ frets }) {
  const positives = frets.filter((f) => f > 0);
  const maxF = positives.length ? Math.max(...positives) : 0;
  const minF = positives.length ? Math.min(...positives) : 0;
  const base = maxF <= 4 ? 1 : minF;
  const { fingers, barre } = computeFingering(frets);
  const W = 124, H = 140, padL = 24, padR = 12, padTop = 26, gridW = W - padL - padR, FRETS = 5;
  const sx = gridW / 5, fy = (H - padTop - 12) / FRETS;
  const stringX = (s) => padL + s * sx;
  const rowY = (f) => padTop + (f - base) * fy + fy / 2;
  const grid = NEON_GREEN, dot = "#FF4D4D", faint = C.textFaint;
  const R = 6.6;
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block" }}>
      {base === 1 && <rect x={padL - 1} y={padTop - 3} width={gridW + 2} height={3.5} fill={grid} rx={1} />}
      {base > 1 && <text x={padL - 7} y={rowY(base) + 3.5} fontSize="12" fill={C.amber} textAnchor="end" fontWeight="700" fontFamily={FONT_MONO}>{base}</text>}
      {Array.from({ length: FRETS + 1 }).map((_, r) => <line key={"h" + r} x1={padL} y1={padTop + r * fy} x2={padL + gridW} y2={padTop + r * fy} stroke={grid} strokeWidth={1} opacity={0.65} />)}
      {Array.from({ length: 6 }).map((_, s) => <line key={"v" + s} x1={stringX(s)} y1={padTop} x2={stringX(s)} y2={padTop + FRETS * fy} stroke={grid} strokeWidth={1} opacity={0.65} />)}
      {/* marcadores de corda solta (○) / abafada (×) acima da pestana */}
      {frets.map((f, s) => {
        const x = stringX(s);
        if (f === -1) return <text key={"x" + s} x={x} y={padTop - 8} fontSize="11" fill={faint} textAnchor="middle" fontWeight="700">×</text>;
        if (f === 0) return <circle key={"o" + s} cx={x} cy={padTop - 11} r={3.4} fill="none" stroke={grid} strokeWidth={1.5} />;
        return null;
      })}
      {/* pestana (barra) */}
      {barre && <rect x={stringX(barre.from) - R} y={rowY(barre.fret) - R} width={stringX(barre.to) - stringX(barre.from) + 2 * R} height={2 * R} rx={R} fill={dot} />}
      {barre && <text x={(stringX(barre.from) + stringX(barre.to)) / 2} y={rowY(barre.fret) + 0.5} fontSize="8.5" fill="#fff" textAnchor="middle" dominantBaseline="central" fontWeight="700" fontFamily={FONT_UI}>1</text>}
      {/* pontos com o número do dedo */}
      {frets.map((f, s) => {
        if (f <= 0) return null;
        if (barre && f === barre.fret && s >= barre.from && s <= barre.to) return null; // já coberto pela pestana
        const x = stringX(s), y = rowY(f);
        return (
          <g key={"d" + s}>
            <circle cx={x} cy={y} r={R} fill={dot} />
            {fingers[s] > 0 && <text x={x} y={y + 0.5} fontSize="8.5" fill="#fff" textAnchor="middle" dominantBaseline="central" fontWeight="700" fontFamily={FONT_UI}>{fingers[s]}</text>}
          </g>
        );
      })}
    </svg>
  );
}
