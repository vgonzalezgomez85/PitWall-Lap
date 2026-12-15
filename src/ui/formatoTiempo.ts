// Tiempos de vuelta en pantalla: segundos y centésimas TRUNCADAS, como las da
// el cronómetro y como las dice la voz (`speakTime`). Antes cada pantalla
// redondeaba por su cuenta: una vuelta de 7,816 s salía «7.82» en pantalla y
// «7 81» en la voz y en el cronómetro.

/** Centésimas enteras de un tiempo, truncadas: 7816 ms → 781. Es el corte que
 *  ya hacía la voz: lo que se ve es lo mismo que se oye. */
export function centesimas(ms: number): number {
  return Math.floor(Math.abs(ms) / 10) * Math.sign(ms || 1);
}

function texto(cs: number): string {
  const abs = Math.abs(cs);
  return `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** «7.81»; «—» sin tiempo. */
export function fmtTiempo(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  return texto(centesimas(ms));
}

/**
 * Diferencia entre dos tiempos tal como se ven en pantalla, con signo:
 * «+0.23», «−0.05», «0.00». Se resta lo que se ve (centésimas truncadas), no
 * los milisegundos: 7.80 frente a 7.79 es «+0.01» aunque la diferencia real
 * sea de 1 ms.
 */
export function fmtDiferencia(ms: number, referenciaMs: number): string {
  const cs = centesimas(ms) - centesimas(referenciaMs);
  if (cs === 0) return texto(0);
  return (cs > 0 ? '+' : '−') + texto(cs);
}
