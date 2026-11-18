// Persistencia local del seguimiento de rivales (AsyncStorage):
//   • TicTac: el acumulado por carril (laneTracking.ts) y la lista de
//     seguidos, ambos solo en este móvil;
//   • PitWall por equipos: el PIN del equipo para cambiar la lista (la lista
//     y los datos viven en el servidor);
//   • PitWall individual: como TicTac (el servidor no lo da), pero guardado
//     por carrera: no caduca mientras sea la misma carrera.

import AsyncStorage from '@react-native-async-storage/async-storage';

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

/** PitWall individual: el acumulado de esta carrera (null si no hay). */
export async function loadRaceTracker(raceId: number): Promise<LaneTracker | null> {
  try {
    const raw = await AsyncStorage.getItem(RACE_TRACKER_KEY(raceId));
    return raw ? LaneTracker.fromJSON(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export async function saveRaceTracker(raceId: number, t: LaneTracker): Promise<void> {
  try {
    await AsyncStorage.setItem(RACE_TRACKER_KEY(raceId), JSON.stringify(t.toJSON()));
  } catch { /* sin almacenamiento: se pierde al cerrar la app */ }
}

export async function loadRaceRivals(raceId: number): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RACE_RIVALS_KEY(raceId));
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveRaceRivals(raceId: number, names: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(RACE_RIVALS_KEY(raceId), JSON.stringify(names));
  } catch { /* ignore */ }
}
