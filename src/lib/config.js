
export const MONO_RATIO = 0.6;
// velocidades de auto-rolagem (sempre avançam): lentas 0.1–0.5, depois normais
export const SPEEDS = [0.1, 0.2, 0.3, 0.4, 0.5, 1, 1.5, 2, 2.5];
export const DEFAULT_SPEED = 0.5;
export function snapSpeed(v) {
  if (v == null) return DEFAULT_SPEED;
  let best = SPEEDS[0], bd = Infinity;
  for (const s of SPEEDS) { const d = Math.abs(s - v); if (d < bd) { bd = d; best = s; } }
  return best;
}
