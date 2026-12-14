// Seguimiento que se guarda en el histórico al terminar una carrera: el que
// tenga la fuente conectada (servidor en carreras por equipos; cálculo local
// en las individuales y con TicTac), solo si es de esa misma carrera.

import type { DataSource, RaceInfo, RaceStatsSnapshot, TrackingData } from './types';

/** Lo más que se espera al seguimiento antes de guardar el histórico sin él. */
export const ESPERA_SEGUIMIENTO_MS = 5_000;

export async function seguimientoParaHistorial(
  snap: Pick<RaceStatsSnapshot, 'raceId'>,
  source: Pick<DataSource, 'getTracking'> | null,
  raceInfo: Pick<RaceInfo, 'raceId'> | null,
  esperaMs = ESPERA_SEGUIMIENTO_MS,
): Promise<TrackingData | null> {
  if (!source?.getTracking) return null;
  // El servidor avisa del final de cualquier carrera: solo vale el de la nuestra.
  if (raceInfo?.raceId != null && String(raceInfo.raceId) !== String(snap.raceId)) return null;
  let espera: ReturnType<typeof setTimeout> | undefined;
  try {
    const datos = await Promise.race([
      source.getTracking(),
      new Promise<null>(resolve => { espera = setTimeout(() => resolve(null), esperaMs); }),
    ]);
    // Sin participante propio no hay nada que comparar.
    return datos && datos.teams.some(t => t.isMe) ? datos : null;
  } catch {
    return null;
  } finally {
    clearTimeout(espera);
  }
}
