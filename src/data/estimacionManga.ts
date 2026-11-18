// Estimación de vueltas de la manga en curso: cuántas vueltas completará el
// piloto en ESTA manga si mantiene su media. Pura, para poder testearla.
//
//   vueltas hechas + tiempo restante ÷ media de la manga
//
// Ej.: 42 vueltas, quedan 3:20 y media de 6,8 s → 42 + 200/6,8 ≈ 71,4.
// La parte entera son las vueltas que caerán; la fracción, la «coma» con la
// que acabaría (lo que cuenta para desempatar).

/** Con menos vueltas la media aún no es fiable y la cifra bailaría mucho. */
export const MIN_VUELTAS_ESTIMACION = 3;

export function estimarVueltasManga(o: {
  lapCount: number;
  remainingMs: number | null;
  avgLapMs: number | null;
}): number | null {
  const { lapCount, remainingMs, avgLapMs } = o;
  if (lapCount < MIN_VUELTAS_ESTIMACION) return null;
  if (remainingMs == null || remainingMs < 0) return null;
  if (avgLapMs == null || !(avgLapMs > 0)) return null;
  return lapCount + remainingMs / avgLapMs;
}

/** Parte entera y coma (un decimal) de la estimación: 71.43 → { enteras: 71, coma: 4 }. */
export function partesEstimacion(v: number): { enteras: number; coma: number } {
  const decimas = Math.floor(v * 10 + 1e-9);
  return { enteras: Math.floor(decimas / 10), coma: decimas % 10 };
}
