// Diferencia de vueltas con cada seguido, para saber si quedará delante o
// detrás de mí. Pura, para poder testearla.
//
//   • ahora: vueltas reales acumuladas (también la manga en curso) según la
//     proyección; sin proyección, las de las mangas terminadas del seguimiento.
//   • final: vueltas proyectadas al final de la carrera (PitWall Manager la
//     manda; con TicTac la calcula el móvil si hay duración de manga).
// Positivo = el rival va (o acabará) por delante de mí.

import { normName } from './infolapRace';
import type { ProjectionRow, TrackingTeam } from './types';

export interface DiferenciaRival {
  /** Vueltas de diferencia ahora (entero). null = sin datos. */
  ahora: number | null;
  /** Vueltas de diferencia proyectadas al final (con decimales). null = sin proyección. */
  final: number | null;
}

/** Por debajo de esto la proyección se da por empate. */
export const EMPATE_VUELTAS = 0.05;

export function diferenciasSeguimiento(
  teams: TrackingTeam[],
  projection: ProjectionRow[] | null | undefined,
): Map<string, DiferenciaRival> {
  const out = new Map<string, DiferenciaRival>();
  const yo = teams.find(t => t.isMe);
  if (!yo) return out;
  const filas = new Map<string, ProjectionRow>();
  for (const r of projection ?? []) filas.set(normName(r.name), r);
  const miFila = filas.get(normName(yo.name));

  for (const t of teams) {
    if (t.isMe) continue;
    const fila = filas.get(normName(t.name));
    const ahora = fila && miFila ? fila.total - miFila.total : t.laps - yo.laps;
    const final = fila?.projectedTotal != null && miFila?.projectedTotal != null
      ? fila.projectedTotal - miFila.projectedTotal
      : null;
    out.set(t.name, { ahora, final });
  }
  return out;
}

/** Dónde queda el rival respecto a mí con esa diferencia. */
export function ladoDiferencia(v: number, empate = 0): 'delante' | 'detras' | 'empate' {
  if (Math.abs(v) <= empate) return 'empate';
  return v > 0 ? 'delante' : 'detras';
}
