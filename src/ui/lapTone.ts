// Clasificación visual de la última vuelta frente a la mejor propia, al estilo
// de los cronos de F1: morado = mejor vuelta, verde = cerca de la mejor,
// ámbar = claramente más lenta. Lógica pura (sin React) para poder testearla.

import { textosDe, type Textos } from '../i18n';
import { fmtDiferencia } from './formatoTiempo';

export type LapTone = 'best' | 'good' | 'slow' | 'neutral';

/** Margen sobre la mejor (en fracción) que todavía cuenta como "buena". */
export const MARGEN_BUENA = 0.02;

export function lapTone(lastMs: number | null, bestMs: number | null): LapTone {
  if (lastMs == null || bestMs == null || bestMs <= 0) return 'neutral';
  if (lastMs <= bestMs) return 'best';
  if (lastMs - bestMs <= bestMs * MARGEN_BUENA) return 'good';
  return 'slow';
}

/** Texto bajo la última vuelta: "Mejor vuelta" o el delta frente a la mejor. */
export function lapDeltaLabel(
  lastMs: number | null,
  bestMs: number | null,
  ui: Textos['ui'] = textosDe('es').ui,
): string | null {
  const tone = lapTone(lastMs, bestMs);
  if (tone === 'neutral' || lastMs == null || bestMs == null) return null;
  if (tone === 'best') return ui.mejorVuelta;
  return ui.vsMejor(fmtDiferencia(lastMs, bestMs));
}
