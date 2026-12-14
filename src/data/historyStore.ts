// Almacén local de carreras pasadas. El servidor PitWall envía un
// snapshot completo (`race:stats-snapshot`) cuando termina una carrera;
// lo persistimos aquí para que el piloto pueda revisar resultados
// aunque el servidor esté apagado.
//
// Cada carrera va en su fichero (`historial/<clave>.json`, en documentos de la
// app) y el índice, pequeño, en AsyncStorage. Antes todo iba en AsyncStorage,
// que en Android tiene un tope de ~6 MB para toda la app: con muchas carreras
// con seguimiento acababa fallando sin avisar. Las guardadas así se pasan a
// fichero la primera vez que se leen.
//
// Las entradas se guardan por su clave (`historialClave.ts`), no por el número
// de carrera, que se repite entre servidores PitWall distintos.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

import { claveNueva, esLaMismaCarrera, nombreFichero } from './historialClave';
import type { RaceStatsSnapshot } from './types';

const INDEX_KEY = '@pitwall/history/index/v1';
/** Donde iban las carreras antes de pasar a fichero (y la clave era el número). */
const ENTRY_KEY = (clave: string) => `@pitwall/history/entry/${clave}`;

export interface HistoryEntryMeta {
  /** Clave de la entrada. Las de antes no la traen: era su número. */
  clave: string;
  raceId: number | string;
  name: string;
  format: 'team' | 'individual';
  finishedAt: string;
  savedAt: string;
}

function directorio(): Directory {
  const dir = new Directory(Paths.document, 'historial');
  if (!dir.exists) dir.create({ idempotent: true });
  return dir;
}

function ficheroDe(clave: string): File {
  return new File(directorio(), `${nombreFichero(clave)}.json`);
}

// Los cambios van de uno en uno: el auto-guardado y las descargas del Excel y
// de la página de resultados leen y reescriben el índice casi a la vez.
let cola: Promise<unknown> = Promise.resolve();
function enCola<T>(tarea: () => Promise<T>): Promise<T> {
  const r = cola.then(tarea, tarea);
  cola = r.catch(() => {});
  return r;
}

// ── Listado de entradas (ordenadas por fecha desc) ──────────────────────

export async function listHistory(): Promise<HistoryEntryMeta[]> {
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as (Omit<HistoryEntryMeta, 'clave'> & { clave?: string })[];
    return list
      .map(e => ({ ...e, clave: e.clave ?? String(e.raceId) }))
      .sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
  } catch {
    return [];
  }
}

async function guardarIndice(lista: HistoryEntryMeta[]): Promise<void> {
  await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(lista));
}

// ── Lectura de una entrada ──────────────────────────────────────────────

export async function getSnapshot(clave: string): Promise<RaceStatsSnapshot | null> {
  try {
    const f = ficheroDe(clave);
    if (f.exists) return { ...(JSON.parse(await f.text()) as RaceStatsSnapshot), claveHistorial: clave };
    // Guardada antes de ir a fichero: se pasa ahora.
    const raw = await AsyncStorage.getItem(ENTRY_KEY(clave));
    if (!raw) return null;
    const snap = { ...(JSON.parse(raw) as RaceStatsSnapshot), claveHistorial: clave };
    try {
      f.write(JSON.stringify(snap));
      await AsyncStorage.removeItem(ENTRY_KEY(clave));
    } catch (e) {
      console.warn('[history] no se pudo pasar a fichero', clave, e);
    }
    return snap;
  } catch {
    return null;
  }
}

/** La entrada guardada de esta misma carrera, si la hay (ver `esLaMismaCarrera`). */
export async function buscarGuardada(snap: RaceStatsSnapshot): Promise<RaceStatsSnapshot | null> {
  for (const e of await listHistory()) {
    if (String(e.raceId) !== String(snap.raceId)) continue;
    const g = await getSnapshot(e.clave);
    if (g && esLaMismaCarrera(g, snap)) return g;
  }
  return null;
}

// ── Guardar / actualizar ─────────────────────────────────────────────────

/**
 * Guarda la carrera: encima de la suya si ya estaba (misma clave o la misma
 * carrera), y si no, como entrada nueva. Devuelve lo guardado, con su clave.
 */
export function saveSnapshot(snapshot: RaceStatsSnapshot): Promise<RaceStatsSnapshot> {
  return enCola(async () => {
    const lista = await listHistory();
    const clave = (snapshot.claveHistorial && lista.some(e => e.clave === snapshot.claveHistorial)
      ? snapshot.claveHistorial
      : (await buscarGuardada(snapshot))?.claveHistorial)
      ?? claveNueva(snapshot.raceId, lista.map(e => e.clave));
    const guardado: RaceStatsSnapshot = { ...snapshot, claveHistorial: clave };
    try {
      ficheroDe(clave).write(JSON.stringify(guardado));
      await guardarIndice([
        {
          clave,
          raceId:     snapshot.raceId,
          name:       snapshot.name,
          format:     snapshot.format,
          finishedAt: snapshot.finishedAt,
          savedAt:    new Date().toISOString(),
        },
        ...lista.filter(e => e.clave !== clave),
      ]);
    } catch (e) {
      console.warn('[history] saveSnapshot failed:', e);
    }
    return guardado;
  });
}

// ── Actualizar campos sueltos de un snapshot (sin tocar el índice) ──────────

export function updateSnapshot(clave: string, patch: Partial<RaceStatsSnapshot>): Promise<void> {
  return enCola(async () => {
    try {
      const snap = await getSnapshot(clave);
      if (!snap) return;
      ficheroDe(clave).write(JSON.stringify({ ...snap, ...patch, claveHistorial: clave }));
    } catch (e) {
      console.warn('[history] updateSnapshot failed:', e);
    }
  });
}

// ── Borrar una entrada ───────────────────────────────────────────────────

export function deleteSnapshot(clave: string): Promise<void> {
  return enCola(async () => {
    try {
      const f = ficheroDe(clave);
      if (f.exists) f.delete();
      await AsyncStorage.removeItem(ENTRY_KEY(clave));
      await guardarIndice((await listHistory()).filter(e => e.clave !== clave));
    } catch (e) {
      console.warn('[history] deleteSnapshot failed:', e);
    }
  });
}
