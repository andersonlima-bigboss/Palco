import React from "react";
import { Music2 } from "lucide-react";
import { C, FONT_DISPLAY, FONT_UI } from "../lib/theme.js";

/* --------------------------- wordmark ----------------------------- */
export function Wordmark({ small }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: small ? 9 : 12 }}>
      <div style={{ width: small ? 30 : 42, height: small ? 30 : 42, borderRadius: small ? 9 : 12, background: `linear-gradient(150deg, ${C.amber}, ${C.amberDeep})`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 18px rgba(240,168,51,.55), 0 4px 18px rgba(240,168,51,.30)`, flexShrink: 0 }}>
        <Music2 size={small ? 17 : 23} color="#1a140a" strokeWidth={2.4} />
      </div>
      <div style={{ lineHeight: 1 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: small ? 19 : 28, color: C.text, letterSpacing: "0.01em", textShadow: `0 0 14px rgba(240,168,51,.45)` }}>MyStage</div>
        {!small && <div style={{ fontFamily: FONT_UI, fontSize: 11.5, color: C.amber, letterSpacing: "0.16em", marginTop: 4, textTransform: "uppercase", opacity: 0.85 }}>Seu Assistente de Performance</div>}
      </div>
    </div>
  );
}
