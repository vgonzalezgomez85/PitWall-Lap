// Descarga y cachea localmente el Excel comparativa de una carrera, para
// poder abrirlo sin conexión. Lo usan el auto-guardado (al capturar el
// dossier) y la pantalla de detalle (bajo demanda).

import { File, Paths } from 'expo-file-system';

import type { RaceStatsSnapshot } from './types';
import { updateSnapshot } from './historyStore';
import { rutasExcel } from './rutasExcel';

/**
 * Devuelve la ruta local (file://) del Excel de esta carrera, descargándolo
 * del servidor si hace falta y guardando la ruta en el snapshot. Devuelve null
 * si no hay Excel disponible o el servidor no es accesible (best-effort).
 */
export async function ensureExcelLocal(snap: RaceStatsSnapshot): Promise<string | null> {
  // ¿Ya está descargado y el fichero sigue ahí?
  if (snap.excelLocalPath) {
    try {
      if (new File(snap.excelLocalPath).exists) return snap.excelLocalPath;
    } catch { /* ruta inválida → re-descargamos */ }
  }
  if (!snap.serverBaseUrl || !snap.excelPath) return null;
  const target = new File(Paths.document, `history-${snap.raceId}.xlsx`);
  // Primero la API móvil; la de la web solo para servidores antiguos.
  for (const ruta of rutasExcel(snap.excelPath)) {
    try {
      try { if (target.exists) target.delete(); } catch { /* ignore */ }
      const file = await File.downloadFileAsync(`${snap.serverBaseUrl}${ruta}`, target);
      await updateSnapshot(snap.raceId, { excelLocalPath: file.uri });
      return file.uri;
    } catch { /* esa ruta no (403, 404, red…): la siguiente */ }
  }
  return null;
}
