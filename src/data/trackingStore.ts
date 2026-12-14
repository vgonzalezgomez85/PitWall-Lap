// Persistencia local del seguimiento de rivales (AsyncStorage):
//   • TicTac: el acumulado por carril (laneTracking.ts) y la lista de
//     seguidos, ambos solo en este móvil;
//   • PitWall por equipos: el PIN del equipo para cambiar la lista (la lista
//     y los datos viven en el servidor);
//   • PitWall individual: como TicTac (el servidor no lo da), pero guardado
//     por carrera: no caduca mientras sea la misma carrera.
//
// «La misma carrera» no es solo el mismo número: cada PitWall numera las
// suyas, y la 7 de casa no es la 7 del club. Lo guardado lleva la firma de la
// carrera (nombre y participantes, ver `firmaCarrera`) y solo se recupera si
// coincide. No se usa la hora de inicio: es null hasta que la carrera empieza
// y cambia si se reabre en PitWall Manager.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { normName } from './infolapRace';
import { LaneTracker } from './laneTracking';

const TRACKER_KEY = '@pitwall/tracking/infolap/data/v1';
const RIVALS_KEY = '@pitwall/tracking/infolap/rivals/v1';
const RACE_TRACKER_KEY = (raceId: number) => `@pitwall/tracking/pitwall/${raceId}/data/v1`;
const RACE_RIVALS_KEY = (raceId: number) => `@pitwall/tracking/pitwall/${raceId}/rivals/v1`;
const PIN_KEY = (raceId: number, team: string) => `@pitwall/tracking/pin/${raceId}/${team}`;

/** El acumulado guardado solo se recupera si hubo vueltas hace menos de esto
 *  (la app se cerró a mitad de carrera); si no, es de otra carrera. */
export const TRACKER_RESTORE_MS = 60 * 60_000;

export async function loadTracker(now = Date.now()): Promise<LaneTracker | null> {
  try {
    const raw = await AsyncStorage.getItem(TRACKER_KEY);
    if (!raw) return null;
    const t = LaneTracker.fromJSON(JSON.parse(raw));
    if (!t || t.lastActivityAt === 0 || now - t.lastActivityAt > TRACKER_RESTORE_MS) return null;
    return t;
  } catch {
    return null;
  }
}

export async function saveTracker(t: LaneTracker): Promise<void> {
  try {
    await AsyncStorage.setItem(TRACKER_KEY, JSON.stringify(t.toJSON()));
  } catch { /* sin almacenamiento: se pierde al cerrar la app */ }
}

export async function loadLocalRivals(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RIVALS_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveLocalRivals(names: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(RIVALS_KEY, JSON.stringify(names));
  } catch { /* ignore */ }
}

export async function loadTeamPin(raceId: number, team: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PIN_KEY(raceId, team));
  } catch {
    return null;
  }
}

export async function saveTeamPin(raceId: number, team: string, pin: string): Promise<void> {
  try {
    await AsyncStorage.setItem(PIN_KEY(raceId, team), pin);
  } catch { /* ignore */ }
}

/** Firma de una carrera: su nombre y sus participantes, sin mayúsculas, espacios
 *  de sobra ni orden. Dos carreras con el mismo número de servidores distintos
 *  casi nunca coinciden en las dos cosas. */
export function firmaCarrera(nombre: string, participantes: string[]): string {
  return [normName(nombre), ...participantes.map(normName).sort()].join('\n');
}

/** Lo guardado de una carrera, con su firma. */
interface ConFirma<T> { firma: string; datos: T }

async function leerConFirma(clave: string, firma: string): Promise<unknown | null> {
  const raw = await AsyncStorage.getItem(clave);
  if (!raw) return null;
  const guardado = JSON.parse(raw) as Partial<ConFirma<unknown>> | unknown[];
  // Sin firma (guardado por una versión anterior) no se sabe de qué carrera es.
  if (Array.isArray(guardado) || guardado.firma !== firma) return null;
  return guardado.datos ?? null;
}

async function escribirConFirma(clave: string, firma: string, datos: unknown): Promise<void> {
  const guardado: ConFirma<unknown> = { firma, datos };
  await AsyncStorage.setItem(clave, JSON.stringify(guardado));
}

/** PitWall individual: el acumulado de esta carrera (null si no hay o es de otra). */
export async function loadRaceTracker(raceId: number, firma: string): Promise<LaneTracker | null> {
  try {
    const datos = await leerConFirma(RACE_TRACKER_KEY(raceId), firma);
    return datos ? LaneTracker.fromJSON(datos) : null;
  } catch {
    return null;
  }
}

export async function saveRaceTracker(raceId: number, firma: string, t: LaneTracker): Promise<void> {
  try {
    await escribirConFirma(RACE_TRACKER_KEY(raceId), firma, t.toJSON());
  } catch { /* sin almacenamiento: se pierde al cerrar la app */ }
}

export async function loadRaceRivals(raceId: number, firma: string): Promise<string[]> {
  try {
    const list = await leerConFirma(RACE_RIVALS_KEY(raceId), firma);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveRaceRivals(raceId: number, firma: string, names: string[]): Promise<void> {
  try {
    await escribirConFirma(RACE_RIVALS_KEY(raceId), firma, names);
  } catch { /* ignore */ }
}
