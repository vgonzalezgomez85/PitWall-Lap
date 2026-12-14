// ¿Tiene este servidor PitWall la carrera de un histórico guardado?
//
// Cuando no se llega al servidor guardado con la carrera (p. ej. el mismo
// portátil, pero en otra WiFi y con otra IP), se busca la carrera en el
// servidor que haya en la red. El id no basta: cada servidor numera sus
// carreras, y la 82 de uno no es la 82 de otro. Se reconoce por el nombre y la
// hora de inicio (o, si no hay, la de fin), que el servidor guarda tal cual. La
// de inicio primero: el resumen de fin de tanda llega aún sin hora de fin.

import type { RaceStatsSnapshot } from './types';

export interface CarreraListada {
  id: number;
  name: string;
  startedAt?: string | null;
  finishedAt: string | null;
}

const norm = (s: string) => s.trim().toLowerCase();

function mismaHora(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const ta = Date.parse(a), tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return a === b;
  return Math.abs(ta - tb) < 1000;
}

/** La carrera del histórico en la lista de un servidor, o null. */
export function buscarCarrera(
  lista: CarreraListada[],
  snap: Pick<RaceStatsSnapshot, 'raceId' | 'name' | 'startedAt' | 'finishedAt'>,
): CarreraListada | null {
  const candidatas = lista.filter(r => norm(r.name) === norm(snap.name)
    && (mismaHora(r.startedAt, snap.startedAt) || mismaHora(r.finishedAt, snap.finishedAt)));
  // Con dos iguales (copia de la BD en otro servidor…), mejor la del mismo id.
  return candidatas.find(r => String(r.id) === String(snap.raceId)) ?? candidatas[0] ?? null;
}

/** Busca la carrera en las terminadas del servidor. null si no está o no contesta. */
export async function carreraEnServidor(
  baseUrl: string,
  snap: Pick<RaceStatsSnapshot, 'raceId' | 'name' | 'startedAt' | 'finishedAt'>,
  pedir: typeof fetch = fetch,
): Promise<CarreraListada | null> {
  try {
    const res = await pedir(`${baseUrl}/api/mobile/races`);
    if (!res.ok) return null;
    const datos = (await res.json()) as { races?: CarreraListada[] };
    return buscarCarrera(datos.races ?? [], snap);
  } catch {
    return null;
  }
}
