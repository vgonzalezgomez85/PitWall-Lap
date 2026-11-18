// Recuperación automática de la malla de voz. Cada pareja tiene su conexión
// WebRTC y, por datos móviles, alguna acaba cayendo (cambio de cobertura,
// móvil bloqueado, salto 4G/5G). Antes quedaba muerta hasta que alguien
// pulsaba «reiniciar voz»: en las 24 h de Bruselas, con 6-7 personas en una
// sala de entrenos, había compañeros dentro a los que no se oía.
//
// Aquí se decide, para cada pareja, si toca rehacer su conexión. Puro, para
// poder testearlo: el hook (`useVozRadio`) lo evalúa cada segundo.
//
//   • Rehace el OFERENTE de la pareja (el de id menor): cierra la conexión y
//     manda una oferta nueva, que en el otro lado sustituye a la vieja.
//   • El RESPONDEDOR espera un poco más y, si sigue sin conexión, pide una
//     oferta nueva (`renegociar`). Cubre que el oferente no se entere, o que
//     su oferta se perdiera y aquí ni siquiera haya conexión (`ausente`).
//   • Entre intentos, espera creciente (2, 4, 8… hasta 30 s) para no saturar
//     la señalización si el otro móvil no responde.

/** Estado de la conexión con un participante, tal como lo ve el hook:
 *  el `connectionState` de WebRTC o `ausente` si aún no hay conexión. */
export type EstadoConexion =
  | 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed' | 'ausente';

export interface SeguimientoPar {
  estado: EstadoConexion;
  /** Desde cuándo está en ese estado (ms). */
  desde: number;
  /** Intentos de recuperación seguidos sin llegar a conectar. */
  intentos: number;
  /** Cuándo fue el último intento (ms), `null` si no ha habido. */
  ultimoIntento: number | null;
}

export type AccionRecuperacion = 'nada' | 'rehacer' | 'pedirOferta';

/** Cuánto se espera en cada estado antes de dar la conexión por perdida. */
export const ESPERA_ESTADO_MS: Record<EstadoConexion, number> = {
  connected: Infinity,
  // Puede volver sola (un corte breve de cobertura): se le da margen.
  disconnected: 5000,
  failed: 0,
  closed: 0,
  // Negociando: si en este tiempo no conecta, la oferta o la respuesta se
  // perdieron por el camino (o el ICE no encontró ruta).
  new: 15000,
  connecting: 15000,
  ausente: 15000,
};

/** Margen extra del respondedor: deja actuar primero al oferente. */
export const MARGEN_RESPONDEDOR_MS = 5000;
const BACKOFF_BASE_MS = 2000;
export const BACKOFF_MAX_MS = 30000;

/** Espera adicional tras `intentos` intentos fallidos (0, 2, 4, 8… ≤ 30 s). */
export function esperaReintento(intentos: number): number {
  if (intentos <= 0) return 0;
  return Math.min(BACKOFF_BASE_MS * 2 ** (intentos - 1), BACKOFF_MAX_MS);
}

/** ¿Hay que hacer algo con esta pareja ahora? */
export function decidirRecuperacion(
  par: SeguimientoPar,
  oferente: boolean,
  ahora: number,
): AccionRecuperacion {
  const espera = ESPERA_ESTADO_MS[par.estado];
  if (!Number.isFinite(espera)) return 'nada';
  // Sin conexión con él y sin ser quien ofrece: solo cabe pedirle oferta.
  // (Si nos toca ofrecer y no hay conexión, la crea la reconciliación.)
  if (par.estado === 'ausente' && oferente) return 'nada';
  const referencia = Math.max(par.desde, par.ultimoIntento ?? -Infinity);
  const umbral = espera + (oferente ? 0 : MARGEN_RESPONDEDOR_MS) + esperaReintento(par.intentos);
  if (ahora - referencia < umbral) return 'nada';
  return oferente ? 'rehacer' : 'pedirOferta';
}

/** Normaliza el `connectionState` que da WebRTC (desconocidos = negociando). */
export function normalizarEstado(estado: string): EstadoConexion {
  switch (estado) {
    case 'connected': case 'disconnected': case 'failed': case 'closed': case 'new':
      return estado;
    default:
      return 'connecting';
  }
}
