// «Mi progreso»: cómo vas a lo largo del tiempo, con lo que ya hay en el móvil.
//
//   • Entrenos, por pista: mejor vuelta, media limpia y regularidad de cada
//     stint, y el récord de la pista.
//   • Carreras del histórico: tu posición, mejor vuelta y media en cada una.
//
// Lógica pura.

import type { RaceStatsSnapshot } from './types';
import type { Stint, StintSetup } from './trainingStore';

/** Una vuelta es «limpia» si no pasa de la mejor del stint en más de esto:
 *  por encima son salidas o toques (los mismos umbrales que la tabla vuelta a
 *  vuelta, donde +10 % ya es «muy lenta»). */
export const MARGEN_LIMPIA = 0.10;
/** Con menos vueltas limpias, ni media limpia ni regularidad: no dicen nada. */
export const MIN_VUELTAS_LIMPIAS = 3;

export function vueltasLimpias(lapTimes: number[]): number[] {
  const validas = lapTimes.filter(ms => ms > 0);
  if (validas.length === 0) return [];
  const mejor = Math.min(...validas);
  return validas.filter(ms => ms <= mejor * (1 + MARGEN_LIMPIA));
}

/** Media de las vueltas limpias. */
export function mediaLimpiaMs(lapTimes: number[]): number | null {
  const l = vueltasLimpias(lapTimes);
  if (l.length < MIN_VUELTAS_LIMPIAS) return null;
  return l.reduce((a, b) => a + b, 0) / l.length;
}

/** Regularidad: desviación de las vueltas limpias (menos es más regular). */
export function regularidadMs(lapTimes: number[]): number | null {
  const l = vueltasLimpias(lapTimes);
  if (l.length < MIN_VUELTAS_LIMPIAS) return null;
  const media = l.reduce((a, b) => a + b, 0) / l.length;
  return Math.sqrt(l.reduce((a, b) => a + (b - media) ** 2, 0) / l.length);
}

export interface PuntoPista {
  id: string;
  fecha: string;
  vueltas: number;
  mejorMs: number | null;
  mediaLimpiaMs: number | null;
  regularidadMs: number | null;
  setup: StintSetup;
}

export interface ProgresoPista {
  /** Stints de la pista, del más antiguo al más reciente. */
  puntos: PuntoPista[];
  /** El stint con la mejor vuelta de la pista. */
  record: PuntoPista | null;
  /** El de mejor media limpia. */
  mejorMedia: PuntoPista | null;
}

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

export function progresoPista(stints: Stint[], pista: string): ProgresoPista {
  const puntos: PuntoPista[] = stints
    .filter(s => norm(s.setup.track) === norm(pista))
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
    .map(s => ({
      id: s.id,
      fecha: s.savedAt,
      vueltas: s.lapCount,
      mejorMs: s.bestMs,
      mediaLimpiaMs: mediaLimpiaMs(s.lapTimes),
      regularidadMs: regularidadMs(s.lapTimes),
      setup: s.setup,
    }));
  const minimo = (campo: 'mejorMs' | 'mediaLimpiaMs') => puntos.reduce<PuntoPista | null>(
    (mejor, p) => (p[campo] != null && (mejor == null || p[campo]! < mejor[campo]!) ? p : mejor), null);
  return { puntos, record: minimo('mejorMs'), mejorMedia: minimo('mediaLimpiaMs') };
}

export interface ResultadoCarrera {
  posicion: number;
  total: number;
  nombre: string;
  vueltas: number;
  mejorMs: number | null;
  mediaMs: number | null;
}

/**
 * Tu fila en la clasificación de una carrera guardada: la del nombre que
 * tenías elegido (`yo`) o, en las guardadas antes, la del seguimiento
 * (`isMe`). null si no se sabe cuál eras.
 */
export function miResultado(snap: Pick<RaceStatsSnapshot, 'standings' | 'yo' | 'seguimiento'>): ResultadoCarrera | null {
  const nombre = snap.yo ?? snap.seguimiento?.teams.find(t => t.isMe)?.name ?? null;
  if (!nombre) return null;
  const fila = snap.standings.find(s => norm(s.name) === norm(nombre));
  if (!fila) return null;
  return {
    posicion: fila.position,
    total: snap.standings.length,
    nombre: fila.name,
    vueltas: fila.totalLaps,
    mejorMs: fila.bestLapMs,
    mediaMs: fila.avgLapMs,
  };
}
