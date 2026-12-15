// Descarga y guarda en el móvil los archivos de una carrera terminada, para
// abrirlos luego sin conexión: el Excel comparativa y la página de resultados
// autocontenida (ver `rutasArchivos.ts`). Lo usan el auto-guardado (al llegar
// el dossier) y la pantalla de detalle del histórico (bajo demanda).
//
// De dónde se bajan:
//   1. Del servidor guardado con la carrera, si contesta y la tiene.
//   2. Si no (otra WiFi, otra IP…), del PitWall que haya en esta red, si tiene
//      esa misma carrera (`carreraEnServidor`: por nombre, hora o resultados;
//      no por id). Solo si se pide (`buscarEnRed`): lo hace el histórico, no el
//      guardado automático, que no debe barrer la red al cerrar cada tanda.

import { File, Paths } from 'expo-file-system';

import type { RaceStatsSnapshot } from './types';
import { servidorResponde } from './alcanceServidor';
import { carreraEnServidor, type CarreraListada } from './carreraEnServidor';
import { discover } from './discovery';
import { nombreFichero } from './historialClave';
import { updateSnapshot } from './historyStore';
import { rutaMovil, rutasArchivo, type ArchivoCarrera } from './rutasArchivos';

/**
 * Por qué no se pudo:
 *   • sin-servidor — la carrera no es de PitWall (no hay archivos que bajar);
 *   • inalcanzable — ni su servidor contesta ni hay otro PitWall en la red;
 *   • no-esta      — hay un PitWall en la red, pero no tiene esta carrera;
 *   • rechazado    — el servidor la tiene pero no da el archivo (versión
 *                    anterior: solo en la ruta de la web, cerrada al móvil).
 */
export type ResultadoDescarga =
  | { ok: true; uri: string }
  | { ok: false; motivo: 'sin-servidor' | 'inalcanzable' | 'rechazado' }
  | { ok: false; motivo: 'no-esta'; servidor: string };

export interface OpcionesDescarga {
  /** Si el servidor guardado no vale, buscar otro PitWall en la red. */
  buscarEnRed?: boolean;
  /** Avisa cuando empieza esa búsqueda (tarda unos segundos). */
  alBuscar?: () => void;
}

const LOCAL: Record<ArchivoCarrera, { campo: 'excelLocalPath' | 'resultadosLocalPath'; ext: string }> = {
  excel: { campo: 'excelLocalPath', ext: 'xlsx' },
  resultados: { campo: 'resultadosLocalPath', ext: 'html' },
};

/**
 * La ruta guardada de un archivo descargado, si sigue ahí. Si no, el mismo
 * nombre en la carpeta de documentos de ahora: la carpeta de la app cambia
 * (otro móvil, al restaurar una copia de seguridad) y la ruta guardada es la
 * completa. null si no está en ningún sitio.
 */
export function rutaLocalVigente(uri: string | null | undefined): string | null {
  if (!uri) return null;
  try {
    if (new File(uri).exists) return uri;
    const nombre = decodeURIComponent(uri.split('/').pop() ?? '');
    if (!nombre) return null;
    const aqui = new File(Paths.document, nombre);
    return aqui.exists ? aqui.uri : null;
  } catch {
    return null;
  }
}

export async function asegurarArchivo(
  snap: RaceStatsSnapshot,
  archivo: ArchivoCarrera,
  { buscarEnRed = false, alBuscar }: OpcionesDescarga = {},
): Promise<ResultadoDescarga> {
  // ¿Ya está descargado y el fichero sigue ahí?
  const yaLocal = rutaLocalVigente(snap[LOCAL[archivo].campo]);
  if (yaLocal) return { ok: true, uri: yaLocal };
  // Solo las carreras de PitWall traen archivos (las de TicTac no).
  if (!snap.excelPath) return { ok: false, motivo: 'sin-servidor' };

  // 1. El servidor guardado. Primero se comprueba que conteste (si no, cada
  //    descarga tarda ~60 s en fallar) y que sea esta carrera: en esa IP puede
  //    haber ahora otro PitWall, con otra carrera con el mismo número.
  const guardado = snap.serverBaseUrl ?? null;
  if (guardado && (await servidorResponde(guardado))) {
    const carrera = await carreraEnServidor(guardado, snap);
    if (carrera) return descargarDe(snap, archivo, guardado, carrera);
  }

  // 2. El PitWall que haya en esta red.
  if (!buscarEnRed) return { ok: false, motivo: 'inalcanzable' };
  alBuscar?.();
  const encontrado = await discover({ kind: 'pitwall' }).catch(() => null);
  if (encontrado?.kind !== 'pitwall') return { ok: false, motivo: 'inalcanzable' };
  const base = `http://${encontrado.server.host}:${encontrado.server.port}`;
  const carrera = await carreraEnServidor(base, snap);
  if (!carrera) return { ok: false, motivo: 'no-esta', servidor: encontrado.server.host };
  return descargarDe(snap, archivo, base, carrera);
}

async function descargarDe(
  snap: RaceStatsSnapshot,
  archivo: ArchivoCarrera,
  base: string,
  carrera: CarreraListada,
): Promise<ResultadoDescarga> {
  const { campo, ext } = LOCAL[archivo];
  // Por la clave del histórico: con el número, dos carreras de servidores
  // distintos con el mismo se pisarían el fichero.
  const clave = snap.claveHistorial ?? String(snap.raceId);
  const target = new File(Paths.document, `history-${nombreFichero(clave)}.${ext}`);
  // Primero la API móvil; la de la web solo para servidores antiguos.
  for (const ruta of rutasArchivo(archivo, carrera.id)) {
    try {
      try { if (target.exists) target.delete(); } catch { /* ignore */ }
      const file = await File.downloadFileAsync(`${base}${ruta}`, target);
      // Se recuerda dónde estaba la carrera, por si hay que volver a bajar algo.
      await updateSnapshot(clave, {
        [campo]: file.uri,
        serverBaseUrl: base,
        excelPath: rutaMovil('excel', carrera.id),
      });
      return { ok: true, uri: file.uri };
    } catch { /* esa ruta no (403, 404…): la siguiente */ }
  }
  return { ok: false, motivo: 'rechazado' };
}
