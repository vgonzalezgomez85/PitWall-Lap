// Descarga y cachea localmente el Excel comparativa de una carrera, para
// poder abrirlo sin conexión. Lo usan el auto-guardado (al capturar el
// dossier) y la pantalla de detalle (bajo demanda).
//
// De dónde se baja:
//   1. Del servidor guardado con la carrera, si contesta y la tiene.
//   2. Si no (otra WiFi, otra IP…), del PitWall que haya en esta red, si tiene
//      esa misma carrera (`carreraEnServidor`: por nombre y hora, no por id).
//      Solo si se pide (`buscarEnRed`): lo hace el botón del histórico, no el
//      guardado automático, que no debe barrer la red al cerrar cada tanda.

import { File, Paths } from 'expo-file-system';

import type { RaceStatsSnapshot } from './types';
import { servidorResponde } from './alcanceServidor';
import { carreraEnServidor, type CarreraListada } from './carreraEnServidor';
import { discover } from './discovery';
import { updateSnapshot } from './historyStore';
import { rutaExcelMovil, rutasExcel } from './rutasExcel';

/**
 * Por qué no se pudo:
 *   • sin-servidor — la carrera no es de PitWall (no hay Excel que bajar);
 *   • inalcanzable — ni su servidor contesta ni hay otro PitWall en la red;
 *   • no-esta      — hay un PitWall en la red, pero no tiene esta carrera;
 *   • rechazado    — el servidor la tiene pero no da el Excel (anterior a
 *                    1.76.0: solo en la ruta de la web, cerrada al móvil).
 */
export type ResultadoExcel =
  | { ok: true; uri: string }
  | { ok: false; motivo: 'sin-servidor' | 'inalcanzable' | 'rechazado' }
  | { ok: false; motivo: 'no-esta'; servidor: string };

export interface OpcionesExcel {
  /** Si el servidor guardado no vale, buscar otro PitWall en la red. */
  buscarEnRed?: boolean;
  /** Avisa cuando empieza esa búsqueda (tarda unos segundos). */
  alBuscar?: () => void;
}

export async function ensureExcelLocal(
  snap: RaceStatsSnapshot,
  { buscarEnRed = false, alBuscar }: OpcionesExcel = {},
): Promise<ResultadoExcel> {
  // ¿Ya está descargado y el fichero sigue ahí?
  if (snap.excelLocalPath) {
    try {
      if (new File(snap.excelLocalPath).exists) return { ok: true, uri: snap.excelLocalPath };
    } catch { /* ruta inválida → re-descargamos */ }
  }
  if (!snap.excelPath) return { ok: false, motivo: 'sin-servidor' };

  // 1. El servidor guardado. Primero se comprueba que conteste (si no, cada
  //    descarga tarda ~60 s en fallar) y que sea esta carrera: en esa IP puede
  //    haber ahora otro PitWall, con otra carrera con el mismo número.
  const guardado = snap.serverBaseUrl ?? null;
  if (guardado && (await servidorResponde(guardado))) {
    const carrera = await carreraEnServidor(guardado, snap);
    if (carrera) return descargarDe(snap, guardado, carrera);
  }

  // 2. El PitWall que haya en esta red.
  if (!buscarEnRed) return { ok: false, motivo: 'inalcanzable' };
  alBuscar?.();
  const encontrado = await discover({ kind: 'pitwall' }).catch(() => null);
  if (encontrado?.kind !== 'pitwall') return { ok: false, motivo: 'inalcanzable' };
  const base = `http://${encontrado.server.host}:${encontrado.server.port}`;
  const carrera = await carreraEnServidor(base, snap);
  if (!carrera) return { ok: false, motivo: 'no-esta', servidor: encontrado.server.host };
  return descargarDe(snap, base, carrera);
}

async function descargarDe(
  snap: RaceStatsSnapshot,
  base: string,
  carrera: CarreraListada,
): Promise<ResultadoExcel> {
  const target = new File(Paths.document, `history-${snap.raceId}.xlsx`);
  const excelPath = rutaExcelMovil(carrera.id);
  // Primero la API móvil; la de la web solo para servidores antiguos.
  for (const ruta of rutasExcel(excelPath)) {
    try {
      try { if (target.exists) target.delete(); } catch { /* ignore */ }
      const file = await File.downloadFileAsync(`${base}${ruta}`, target);
      // Se recuerda dónde estaba, por si hay que volver a bajarlo.
      await updateSnapshot(snap.raceId, { excelLocalPath: file.uri, serverBaseUrl: base, excelPath });
      return { ok: true, uri: file.uri };
    } catch { /* esa ruta no (403, 404…): la siguiente */ }
  }
  return { ok: false, motivo: 'rechazado' };
}
