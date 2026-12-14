// Descarga y cachea localmente el Excel comparativa de una carrera, para
// poder abrirlo sin conexión. Lo usan el auto-guardado (al capturar el
// dossier) y la pantalla de detalle (bajo demanda).

import { File, Paths } from 'expo-file-system';

import type { RaceStatsSnapshot } from './types';
import { servidorResponde } from './alcanceServidor';
import { updateSnapshot } from './historyStore';
import { rutasExcel } from './rutasExcel';

/**
 * Por qué no se pudo:
 *   • sin-servidor — la carrera no guarda de qué servidor ni qué Excel;
 *   • inalcanzable — su servidor no contesta desde aquí (otra red, apagado…);
 *   • rechazado    — contesta pero no da el Excel (servidor anterior a 1.76.0,
 *                    que solo lo tiene en la ruta de la web, cerrada al móvil).
 */
export type ResultadoExcel =
  | { ok: true; uri: string }
  | { ok: false; motivo: 'sin-servidor' | 'inalcanzable' | 'rechazado' };

/**
 * Devuelve la ruta local (file://) del Excel de esta carrera, descargándolo
 * del servidor si hace falta y guardando la ruta en el snapshot (best-effort).
 */
export async function ensureExcelLocal(snap: RaceStatsSnapshot): Promise<ResultadoExcel> {
  // ¿Ya está descargado y el fichero sigue ahí?
  if (snap.excelLocalPath) {
    try {
      if (new File(snap.excelLocalPath).exists) return { ok: true, uri: snap.excelLocalPath };
    } catch { /* ruta inválida → re-descargamos */ }
  }
  if (!snap.serverBaseUrl || !snap.excelPath) return { ok: false, motivo: 'sin-servidor' };
  // Sin esto, con el servidor fuera de alcance cada descarga tarda ~60 s en fallar.
  if (!(await servidorResponde(snap.serverBaseUrl))) return { ok: false, motivo: 'inalcanzable' };

  const target = new File(Paths.document, `history-${snap.raceId}.xlsx`);
  // Primero la API móvil; la de la web solo para servidores antiguos.
  for (const ruta of rutasExcel(snap.excelPath)) {
    try {
      try { if (target.exists) target.delete(); } catch { /* ignore */ }
      const file = await File.downloadFileAsync(`${snap.serverBaseUrl}${ruta}`, target);
      await updateSnapshot(snap.raceId, { excelLocalPath: file.uri });
      return { ok: true, uri: file.uri };
    } catch { /* esa ruta no (403, 404…): la siguiente */ }
  }
  return { ok: false, motivo: 'rechazado' };
}
