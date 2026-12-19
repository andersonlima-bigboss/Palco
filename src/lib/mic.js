/* ------------------------------------------------------------------ */
/*  Microfone compartilhado                                            */
/*                                                                     */
/*  Rolagem inteligente, afinador e gravação usam o MESMO microfone,   */
/*  aberto uma vez e em modo "som cru" (sem cancelar eco, sem reduzir  */
/*  ruído, sem ganho automático). Dois getUserMedia ao mesmo tempo     */
/*  podem silenciar um ao outro no celular. O microfone só fecha       */
/*  quando o último usuário libera.                                    */
/* ------------------------------------------------------------------ */

export const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

let stream = null, users = 0, pending = null;

export function micSupported() {
  return typeof navigator !== "undefined" && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export async function acquireMic() {
  if (!micSupported()) throw new Error("sem suporte a microfone");
  users++;
  try {
    if (!stream || !stream.active || stream.getAudioTracks().every((t) => t.readyState === "ended")) {
      if (!pending) pending = navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO });
      try { stream = await pending; } finally { pending = null; }
    }
    return stream;
  } catch (e) {
    users = Math.max(0, users - 1);
    throw e;
  }
}

export function releaseMic() {
  users = Math.max(0, users - 1);
  if (users === 0 && stream) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {} stream = null; }
}

export function micUsers() { return users; }
