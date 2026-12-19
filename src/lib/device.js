/* ------------------------------------------------------------------ */
/*  Recursos do aparelho usados no palco                               */
/* ------------------------------------------------------------------ */

// Mantém a tela acesa. Devolve uma função que libera. Sem suporte → não faz nada.
// O navegador solta a trava quando a aba fica oculta; ao voltar, pedimos de novo.
export function keepScreenAwake() {
  if (typeof navigator === "undefined" || !navigator.wakeLock) return () => {};
  let lock = null, stopped = false;
  const request = async () => {
    try {
      if (stopped || document.visibilityState !== "visible") return;
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { lock = null; });
    } catch (e) { /* bateria fraca ou permissão negada: segue sem a trava */ }
  };
  const onVis = () => { if (document.visibilityState === "visible" && !lock) request(); };
  document.addEventListener("visibilitychange", onVis);
  request();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVis);
    if (lock) { try { lock.release(); } catch (e) {} lock = null; }
  };
}

// Pedais Bluetooth de virar página e teclados mandam teclas comuns.
// Devolve "next" | "prev" | "toggle" | null para um KeyboardEvent.
export function pedalAction(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  switch (e.key) {
    case "PageDown": case "ArrowDown": case "ArrowRight": case "MediaTrackNext": return "next";
    case "PageUp": case "ArrowUp": case "ArrowLeft": case "MediaTrackPrevious": return "prev";
    case " ": case "Enter": case "MediaPlayPause": return "toggle";
    default: return null;
  }
}

// o foco está num campo de texto? (não roubar teclas de quem está digitando)
export function isTyping(target) {
  if (!target || !target.tagName) return false;
  const t = target.tagName.toLowerCase();
  return t === "input" || t === "textarea" || t === "select" || target.isContentEditable === true;
}
