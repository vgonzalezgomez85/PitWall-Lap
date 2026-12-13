// Aviso de «la red puede haber vuelto»: la app vuelve a primer plano o el
// sistema informa de un cambio de red con conexión. Las fuentes lo usan para
// reintentar YA la conexión con el cronómetro, en lugar de esperar a su
// siguiente reintento programado (con esperas que crecen).
//
// Varios avisos seguidos (iOS manda más de uno al reasociar el WiFi) se
// agrupan en uno.

import { AppState, type AppStateStatus } from 'react-native';
import * as Network from 'expo-network';

const AGRUPAR_MS = 1_500;

export type MotivoRed = 'app' | 'red';

/** Devuelve la función para dejar de vigilar. */
export function vigilarRed(alVolver: (motivo: MotivoRed) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendiente: MotivoRed | null = null;
  const avisar = (motivo: MotivoRed) => {
    // 'red' manda sobre 'app': es la señal más fuerte de que algo cambió.
    pendiente = pendiente === 'red' ? 'red' : motivo;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const m = pendiente;
      pendiente = null;
      if (m) alVolver(m);
    }, AGRUPAR_MS);
  };

  const subs: { remove(): void }[] = [];
  let estadoApp: AppStateStatus = AppState.currentState;
  try {
    subs.push(AppState.addEventListener('change', s => {
      if (s === 'active' && estadoApp !== 'active') avisar('app');
      estadoApp = s;
    }));
  } catch { /* sin AppState (tests) */ }
  try {
    subs.push(Network.addNetworkStateListener(e => {
      if (e.isConnected) avisar('red');
    }));
  } catch { /* módulo nativo no disponible (tests, build antigua) */ }

  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
    for (const s of subs) {
      try { s.remove(); } catch { /* ignore */ }
    }
  };
}
