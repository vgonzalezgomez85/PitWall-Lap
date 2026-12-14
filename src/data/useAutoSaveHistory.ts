// Hook que escucha el evento `race:stats-snapshot` de cualquier fuente
// activa y lo persiste localmente en el histórico. Se monta una vez
// dentro del SourceProvider para que funcione globalmente.

import { useEffect, useRef } from 'react';

import { useDataSource } from './sourceContext';
import { getSnapshot, saveSnapshot } from './historyStore';
import { ensureExcelLocal } from './excelCache';
import { seguimientoParaHistorial } from './historialSeguimiento';

export function useAutoSaveHistory(): void {
  const { subscribeSnapshot, source, raceInfo } = useDataSource();
  // Por ref: el evento llega cuando llega y no debe re-suscribirse al cambiar la fuente.
  const fuente = useRef({ source, raceInfo });
  fuente.current = { source, raceInfo };

  useEffect(() => {
    return subscribeSnapshot(async snap => {
      // El seguimiento, ya, con el servidor a mano: así luego se ve sin conexión.
      // Va dentro del snapshot antes de guardarlo (el Excel lo parchea después).
      const { source: s, raceInfo: info } = fuente.current;
      // Si el mismo final llega dos veces y esta vez falla, se conserva el guardado.
      const seguimiento = await seguimientoParaHistorial(snap, s, info)
        ?? (await getSnapshot(snap.raceId))?.seguimiento ?? null;
      const completo = seguimiento ? { ...snap, seguimiento } : snap;
      await saveSnapshot(completo);
      console.log('[history] auto-saved snapshot for race', snap.raceId, seguimiento ? '(con seguimiento)' : '');
      // Best-effort: descargar el Excel ya, con el servidor a mano, para
      // poder abrirlo luego sin conexión. Si falla, se baja bajo demanda.
      void ensureExcelLocal(completo);
    });
  }, [subscribeSnapshot]);
}
