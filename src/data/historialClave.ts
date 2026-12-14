// Identidad de las carreras guardadas en el histórico.
//
// El número de carrera (`raceId`) no basta para guardarlas: cada PitWall
// numera las suyas, y la 5 del PitWall de casa no es la 5 del club. Antes se
// guardaban por ese número y la segunda borraba a la primera. Ahora cada
// entrada lleva su propia clave:
//   • la de siempre, el número, si está libre (así las ya guardadas valen igual);
//   • si ya hay otra carrera con ese número, «número~2», «número~3»…
//
// Al guardar, una carrera que ya está (la misma que llega otra vez al cerrar
// cada tanda, o la que se reabrió en PitWall Manager y se volvió a cerrar)
// reutiliza su clave en vez de duplicarse.

import { mismaHora, mismosResultados, normNombre } from './carreraEnServidor';
import type { RaceStatsSnapshot } from './types';

type Comparable = Pick<RaceStatsSnapshot, 'raceId' | 'name' | 'startedAt' | 'standings'>;

/**
 * ¿Es `nueva` la misma carrera que la `guardada`? Mismo número y mismo nombre,
 * y además la misma hora de inicio o, si se reabrió (y la hora cambió), los
 * mismos resultados con las vueltas de la guardada o más.
 */
export function esLaMismaCarrera(guardada: Comparable, nueva: Comparable): boolean {
  if (String(guardada.raceId) !== String(nueva.raceId)) return false;
  if (normNombre(guardada.name) !== normNombre(nueva.name)) return false;
  return mismaHora(guardada.startedAt, nueva.startedAt)
    || mismosResultados(guardada.standings, nueva.standings);
}

/** Clave para una carrera nueva: su número si está libre, si no «número~N». */
export function claveNueva(raceId: number | string, ocupadas: Iterable<string>): string {
  const usadas = new Set(ocupadas);
  const base = String(raceId);
  if (!usadas.has(base)) return base;
  for (let n = 2; ; n++) {
    const clave = `${base}~${n}`;
    if (!usadas.has(clave)) return clave;
  }
}

/** La clave, apta para nombre de fichero. */
export function nombreFichero(clave: string): string {
  return clave.replace(/[^A-Za-z0-9._~-]/g, '_');
}

/**
 * ¿Sobra en la lista una carrera del servidor porque ya está en el móvil? Solo
 * si coinciden número y nombre: otra carrera con el mismo número, de otro
 * PitWall, sí se enseña.
 */
export function yaGuardada(
  locales: { raceId: number | string; name: string }[],
  delServidor: { id: number | string; name: string },
): boolean {
  return locales.some(l => String(l.raceId) === String(delServidor.id)
    && normNombre(l.name) === normNombre(delServidor.name));
}
