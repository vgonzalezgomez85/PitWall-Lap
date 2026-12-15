// Hook que escucha el evento `race:stats-snapshot` de cualquier fuente
// activa y lo persiste localmente en el histórico. Se monta una vez
// dentro del SourceProvider para que funcione globalmente.

import { useEffect, useRef } from 'react';

import { useDataSource } from './sourceContext';
import { buscarGuardada, saveSnapshot } from './historyStore';
import { asegurarArchivo } from './descargasCarrera';
import { seguimientoParaHistorial } from './historialSeguimiento';

export function useAutoSaveHistory(): void {
  const { subscribeSnapshot, source, raceInfo, state } = useDataSource();
  // Por ref: el evento llega cuando llega y no debe re-suscribirse al cambiar la fuente.
  const fuente = useRef({ source, raceInfo, yo: state.selfName ?? null });
  fuente.current = { source, raceInfo, yo: state.selfName ?? null };

  useEffect(() => {
    return subscribeSnapshot(async snap => {
      // El seguimiento, ya, con el servidor a mano: así luego se ve sin conexión.
      // Va dentro del snapshot antes de guardarlo (el Excel lo parchea después).
      const { source: s, raceInfo: info, yo: elegido } = fuente.current;
      // Si el mismo final llega dos veces y esta vez falla, se conserva el guardado.
      const anterior = await buscarGuardada(snap);
      const seguimiento = await seguimientoParaHistorial(snap, s, info) ?? anterior?.seguimiento ?? null;
      // Quién eras (para «Mi progreso»): el elegido ahora o, si ya no hay
      // ninguno (se desconectó), el que se guardó con un cierre anterior.
      const yo = elegido ?? anterior?.yo ?? null;
      // Lo guardado lleva su clave del histórico: las descargas la necesitan.
      const completo = await saveSnapshot({ ...snap, ...(seguimiento ? { seguimiento } : {}), ...(yo ? { yo } : {}) });
      console.log('[history] auto-saved snapshot for race', snap.raceId, seguimiento ? '(con seguimiento)' : '');
      // Best-effort: bajar ya el Excel y la página de resultados, con el
      // servidor a mano, para abrirlos luego sin conexión. Si falla, se bajan
      // bajo demanda. Uno detrás de otro: cada uno parchea el snapshot guardado.
      void (async () => {
        await asegurarArchivo(completo, 'excel');
        await asegurarArchivo(completo, 'resultados');
      })();
    });
  }, [subscribeSnapshot]);
}
