// Contrato común entre las dos fuentes de datos de la app (PitWall e
// Infolap). La UI consume DataSource sin saber qué fuente está detrás.
//
// Cada fuente publica:
//   • un objeto RaceInfo estático tras conectar (lista de participantes
//     para el selector)
//   • un stream de LiveState (snapshot del estado actual del piloto)
//   • un stream de SourceEvent (eventos discretos: vuelta cerrada, cambio
//     de posición, último minuto, etc.) que alimenta la capa de voz
//
// La capacidad de cada fuente difiere; ver `SourceCapabilities` y la
// matriz documentada en project_slottime_mobile.md.

import type { ClaveAviso } from '../radio/mensajes';

export type SourceKind = 'pitwall' | 'infolap' | 'asistente';

/** ¿Es una fuente de pista (PitWall o TicTac), en vez de la fuente asistente de Radio? */
export function esFuentePista(kind: SourceKind | null | undefined): boolean {
  return kind === 'pitwall' || kind === 'infolap';
}

export interface Participant {
  /** PitWall: team.id o driver.id; Infolap: el código `#001..#999`. */
  id: string;
  name: string;
  /** Color UI. PitWall lo expone; Infolap no → undefined. */
  color?: string;
}

export interface ParticipantPlan extends Participant {
  /** Plan completo de mangas (sólo PitWall). */
  mangas: {
    tandaNum: number;
    mangaNum: number;
    lane: number;
    isRest: boolean;
  }[];
}

export interface RaceInfo {
  source: SourceKind;
  /** 'training' / 'pole' cuando la fuente PitWall corre en esos modos. */
  mode?: 'race' | 'training' | 'pole';
  /** Id de la carrera en el servidor (PitWall). Clave de persistencia. */
  raceId?: number;
  /** Nombre legible de la carrera (PitWall) o "InfoLap" si no hay otro. */
  name: string;
  /** Formato. Infolap se mapea siempre a 'individual'. */
  format: 'team' | 'individual';
  participants: Participant[];
  /** Sólo PitWall: planning completo por participante. */
  participantsPlan?: ParticipantPlan[];
  /** Sólo PitWall (≥ v1.64.2): colores de carril del circuito, índice 0 = carril 1. */
  laneColors?: string[];
  capabilities: SourceCapabilities;
  /** Sólo InfoLap: TicTac antiguo (UDP) o nuevo (WSS). */
  protocoloTicTac?: 'antiguo' | 'nuevo';
}

/** Qué señales puede entregar cada fuente. La UI/voz se degrada según esto. */
export interface SourceCapabilities {
  lapTimes: boolean;          // tiempo de cada vuelta
  positions: boolean;         // posición + cambios
  gaps: boolean;              // gap delante/detrás
  raceTimeRemaining: boolean; // último minuto / 30 s
  laneAverages: boolean;      // media de carril / proyectada
  multiMangaPlan: boolean;    // planning entre mangas
  history: boolean;           // carreras pasadas
}

/** Fila de la proyección general entre tandas que envía el servidor (Opción A)
 *  en el evento `standings`, ordenada por vueltas proyectadas. La calcula
 *  TimingService._buildProjection (col. "P/Subir" de la web). */
export interface ProjectionRow {
  position: number;          // posición GENERAL entre tandas (proyectada)
  entityId: number;
  entityType: 'team' | 'driver';
  name: string;
  total: number;             // vueltas reales acumuladas
  projectedTotal: number | null;
  gapV: number | null;       // gap en vueltas proyectadas al de delante
  avgToCatch: number | null; // ms/vuelta para alcanzar al de delante; null = N/A
  avgLapMs: number | null;   // media de carrera (todas las mangas)
}

/** Un cambio de neumáticos registrado por el servidor (PitWall Manager). Cada
 *  cambio = un juego entregado; el nº de juego se numera por equipo en orden
 *  cronológico. Ver `TireControlState`. */
export interface TireChangeRecord {
  /** Nº de juego del equipo (1, 2, 3…), cronológico. */
  setNumber: number;
  /** Manga en que se registró (null si no había manga viva). */
  mangaNumber: number | null;
  /** Minuto:segundo de carrera del cambio (null si el reloj no corría). */
  raceElapsedMs: number | null;
  /** Timestamp real del registro (Date.now() del servidor). */
  createdAtMs: number;
}

/** Estado de neumáticos de un equipo (canónico, casado por NOMBRE). */
export interface TireTeamState {
  name: string;
  /** Juegos entregados (nº de cambios). */
  used: number;
  /** Juegos que quedan = allowance − used (puede ser negativo si se excede). */
  available: number;
  /** Historial de cambios en orden cronológico ascendente. */
  changes: TireChangeRecord[];
}

/** Control de neumáticos de la carrera, tal como lo expone PitWall Manager en
 *  `/api/mobile/races/:id/tires`. `allowance = 0` → la carrera NO lleva control
 *  y la app se queda con su configuración manual. */
export interface TireControlState {
  /** Pares suministrados a cada equipo para toda la carrera (0 = sin control). */
  allowance: number;
  teams: TireTeamState[];
}

/** Ciclo de vida de la manga, según los eventos de PitWall Manager:
 *  `manga:started` / `manga:resumed` → en curso, `manga:paused` → pausada,
 *  `manga:stopped` (fin normal) → terminada, `manga:cancelled` (STOP manual:
 *  vueltas borradas, la manga vuelve a pendiente) → cancelada. */
export type EstadoManga = 'en-curso' | 'pausada' | 'terminada' | 'cancelada';

/** Estado actual del piloto seleccionado. */
export interface LiveState {
  /** Sólo TicTac: protocolo con el que se está hablando AHORA. Puede pasar de
   *  'antiguo' a 'nuevo' si el WSS del TicTac nuevo abre tarde. */
  protocoloTicTac?: 'antiguo' | 'nuevo';
  status:
    | 'pre-race'         // aún no empezó ninguna manga
    | 'my-turn'          // estoy corriendo ahora
    | 'resting'          // mi turno descansa esta manga
    | 'race-finished'    // carrera completa
    | 'disconnected';    // perdimos contacto con el servidor

  myLane: number | null;
  lapCount: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  avgLapMs: number | null;        // media de mi carril en la manga en curso
  /** Media de carrera del piloto/equipo: todas sus vueltas de todas las
   *  mangas. PitWall la calcula en el servidor; TicTac, en el móvil (desde
   *  que se conectó). */
  raceAvgLapMs: number | null;
  exitCount: number;              // sólo PitWall — salidas del carril
  pitStopCount: number;           // sólo PitWall — pit stops del carril
  position: number | null;        // PitWall y TicTac nuevo
  totalParticipants: number | null;
  remainingMs: number | null;     // sólo PitWall
  gapAheadMs: number | null;      // PitWall (calculado en cliente) y TicTac nuevo
  gapBehindMs: number | null;
  gapAheadLaps: number | null;    // diferencia de vueltas con el de delante
  gapBehindLaps: number | null;   // diferencia de vueltas con el de detrás
  aheadName: string | null;
  behindName: string | null;
  /** Ritmo medio (ms/vuelta) necesario para alcanzar al de delante en la
   *  clasificación proyectada. Lo calcula el servidor (col. P/Subir de la
   *  web); null = no aplica (líder, sin tiempo o inalcanzable). */
  avgToCatchMs: number | null;
  /** Proyección de vueltas al final de la carrera (la calcula el servidor). */
  projectedTotal: number | null;
  /** Proyección general completa (todas las entidades). La usa la estrategia
   *  de neumáticos para comparar con el rival de delante/detrás. */
  projection: ProjectionRow[] | null;
  /** Control de neumáticos de la carrera (sólo PitWall con control activo).
   *  Lo usa la estrategia de goma para poblar dotación y cambios desde el
   *  servidor en vez de la configuración manual. null = sin control / sin datos. */
  tireControl: TireControlState | null;
  currentMangaNum: number | null;
  /** Sólo PitWall. null = desconocido (p. ej. la app se conectó con la manga
   *  ya corriendo): se trata como en curso. */
  estadoManga?: EstadoManga | null;
  /** Si estoy en descanso, info de mi próxima manga. */
  nextMangaInfo?: { mangaNum: number; lane: number };
  /** true si el piloto ya corrió TODAS sus mangas (no le quedan más) → FINAL,
   *  distinto de "descansa esta manga" (aún le quedan). */
  isFinal?: boolean;

  // ── Sesión de pole (sólo PitWall, modo 'pole') ───────────────────────
  pole?: PoleSnapshot | null;

  // ── Rival seguido (sólo InfoLap) ──────────────────────────────────────
  /** Nombre del piloto propio seleccionado. */
  selfName?: string | null;
  /** Nombre del piloto que estoy siguiendo, o null si no sigo a nadie. */
  rivalName?: string | null;
  /** Gap estimado al rival en ms. >0 = voy por delante, <0 = voy detrás. */
  rivalGapMs?: number | null;
  /** Vueltas completadas por el rival. */
  rivalLapCount?: number | null;

  // ── Mangas (sólo TicTac nuevo) ────────────────────────────────────────
  /** Nº total de mangas de la carrera (por la rotación de carriles). Solo
   *  si hemos visto empezar la carrera; si no, la numeración no es segura. */
  totalMangas?: number | null;
  /** Duración de manga deducida del propio TicTac (null = aún no medida). */
  detectedMangaMs?: number | null;
}

/** Eventos discretos. La capa de voz los traduce a locuciones. */
export type SourceEvent =
  // `historialMs`: tiempos recientes del carril en orden (PitWall, entreno) para
  // que el grabador de stints recupere las vueltas perdidas durante un corte.
  | { type: 'lap-completed';     lapTimeMs: number | null; lapCount: number; isExit?: boolean; isFirstCrossing?: boolean; isFastest?: boolean; historialMs?: number[] }
  // Vuelta de CUALQUIER entidad (no solo el seguido). La usa la estrategia de
  // neumáticos para modelar la goma de los rivales (Fase 2).
  | { type: 'entity-lap';        lane: number; name: string; lapTimeMs: number | null; lapNumber: number; isExit?: boolean; isFirstCrossing?: boolean }
  | { type: 'position-changed';  from: number; to: number }
  | { type: 'race-started' }
  | { type: 'half-manga' }
  | { type: 'last-minute' }
  | { type: 'last-30s' }
  // Fin de manga (o de la pole). TicTac nuevo: `position` = posición final en
  // la clasificación cerrada; `raceOver` = era la última manga de la carrera.
  | { type: 'race-finished';     position?: number | null; raceOver?: boolean }
  | { type: 'manga-paused' }
  | { type: 'manga-resumed' }
  // STOP manual en PitWall: la manga se anula y se repetirá desde cero.
  | { type: 'manga-cancelled' }
  // `lastManga`: TicTac nuevo, empieza la última manga de la carrera.
  | { type: 'manga-changed';     newMangaNum: number; newLane: number | null; lastManga?: boolean }
  // Sólo PitWall: vuelta cuyo tiempo era < Pt (mínimo). El servidor
  // intenta reasignar automáticamente al carril "overdue" más probable.
  | { type: 'lap-ghost';         lane: number; lapTimeMs: number }
  // Sólo PitWall: vuelta fantasma se ha transferido a otro carril.
  // Si `toLane === myLane` mi propio contador acaba de incrementarse.
  | { type: 'lap-reassigned';    fromLane: number; toLane: number; lapTimeMs: number; toName?: string | null }
  | { type: 'connection-lost' }
  | { type: 'connection-restored' }
  // Sólo Radio (fuente Asistente): mensaje rápido del asistente (Box, Push…).
  | { type: 'aviso-equipo'; clave: ClaveAviso }
  // Sólo Radio: diferencia de la última vuelta con la vuelta objetivo
  // (positiva = más lenta que el objetivo).
  | { type: 'diferencia-objetivo'; diffMs: number };

/**
 * Dossier completo de estadísticas que el servidor PitWall empuja al cliente
 * cuando una carrera entera termina (todas las mangas completadas). La app
 * persiste esto en AsyncStorage para que el histórico funcione offline.
 *
 * Sólo PitWall emite snapshots. Infolap nunca llamará al callback.
 */
export interface RaceStatsSnapshot {
  raceId: number | string;
  /** Solo en el histórico del móvil: la clave con la que está guardada (ver
   *  `historialClave.ts`). El `raceId` no vale: cada servidor numera las suyas. */
  claveHistorial?: string;
  /** Solo en el histórico del móvil: el piloto o equipo elegido en la app al
   *  terminar (tu fila de la clasificación), para «Mi progreso». */
  yo?: string | null;
  name: string;
  format: 'team' | 'individual';
  startedAt: string;
  finishedAt: string;
  /** Ruta relativa al export Excel (combinar con la baseUrl del server). */
  excelPath?: string;
  /** Sólo se rellena en cliente al persistir: la baseUrl del servidor del
   *  que vino el snapshot, para poder reconstruir la URL del Excel
   *  después aunque cambies de servidor. */
  serverBaseUrl?: string;
  /** Ruta local (file://) del Excel ya descargado, para abrirlo sin conexión. */
  excelLocalPath?: string;
  /** Ruta local (file://) de la página de resultados autocontenida («Exportar
   *  para GitHub» de PitWall Manager), para verla en la app sin conexión. */
  resultadosLocalPath?: string;
  standings: {
    position: number;
    entityId: number | string;
    entityType: 'team' | 'driver';
    name: string;
    color?: string;
    totalLaps: number;
    bestLapMs: number | null;
    avgLapMs: number | null;
    totalTimeMs: number | null;
    mangasRaced: number;
  }[];
  // Opcional v1: detalle por manga. Puede llegar luego en v1.1.
  mangas?: {
    mangaNum: number;
    tandaNum: number;
    durationMs: number;
    laneResults: {
      lane: number;
      entityName: string;
      laps: number;
      bestLapMs: number | null;
    }[];
  }[];
  /** Seguimiento por carril (el propio y los seguidos) tal como quedó al
   *  terminar la carrera, para consultarlo luego sin conexión. */
  seguimiento?: TrackingData;
}

export interface DataSource {
  readonly kind: SourceKind;

  /** Conecta y devuelve la info estática de la sesión. */
  connect(): Promise<RaceInfo>;

  /** Cierra el socket / UDP, limpia listeners. */
  disconnect(): void;

  /** El usuario eligió un participante; la fuente filtra eventos para él. */
  selectParticipant(id: string): void;

  /**
   * Sólo InfoLap: seguir a otro piloto para los avisos de acercamiento.
   * `null` deja de seguir a nadie. Otras fuentes no lo implementan.
   */
  setRival?(id: string | null): void;

  /**
   * Sólo InfoLap: duración de manga configurada por el usuario (el TicTac no
   * la transmite). null = sin configurar.
   */
  setMangaDurationMs?(ms: number | null): void;

  /** Suscribirse al stream de estado. Devuelve función de unsubscribe. */
  onStateChange(cb: (state: LiveState) => void): () => void;

  /** Suscribirse al stream de eventos discretos. */
  onEvent(cb: (event: SourceEvent) => void): () => void;

  /**
   * Recibe el dossier final cuando termina la carrera. Sólo PitWall emite
   * snapshots; Infolap nunca llama al callback. La UI guarda el snapshot en
   * el histórico local.
   */
  onRaceStatsSnapshot(cb: (snapshot: RaceStatsSnapshot) => void): () => void;

  /**
   * Seguimiento de rivales: mi equipo/piloto y los que sigo, por carril, solo
   * con mangas terminadas. PitWall (carreras por equipos) lo saca del
   * servidor; TicTac lo calcula en el móvil. null = no disponible.
   */
  getTracking?(): Promise<TrackingData | null>;
  /** Cambia la lista de seguidos (máx. `TrackingData.max`). Con PitWall puede
   *  pedir el PIN del equipo (`error: 'pin'`). */
  setTracked?(names: string[], pin?: string): Promise<SetTrackedResult>;
  /** Avisa cuando conviene volver a pedir `getTracking()`. */
  onTrackingChange?(cb: () => void): () => void;
  /** Solo TicTac (datos locales): borra el acumulado. */
  resetTracking?(): void;
}

/** Fila por carril del seguimiento de rivales. */
export interface TrackingLane {
  lane: number;
  laps: number;
  bestMs: number | null;
  /** «Media»: todas las vueltas con tiempo (con salidas en PitWall). */
  avgMs: number | null;
  /** «Limpia»: sin salidas. Solo PitWall (el TicTac no las marca). */
  avgCleanMs: number | null;
}

export interface TrackingTeam {
  name: string;
  isMe: boolean;
  color: string | null;
  laps: number;
  bestMs: number | null;
  avgMs: number | null;
  avgCleanMs: number | null;
  lanes: TrackingLane[];
}

export interface TrackingData {
  /** Máximo de seguidos. */
  max: number;
  /** Nombres seguidos, en orden. */
  tracked: string[];
  /** Equipos/pilotos que se pueden seguir (sin el propio). */
  candidates: { name: string; color: string | null }[];
  /** El propio primero (`isMe`), luego los seguidos en su orden. */
  teams: TrackingTeam[];
  /** Hay columna «Limpia» (solo PitWall). */
  hasClean: boolean;
  /** Cambiar la lista pide el PIN del equipo (PitWall). */
  pinRequired: boolean;
  /** Datos calculados en este móvil (TicTac) en vez de en el servidor. */
  local: boolean;
}

export type SetTrackedResult =
  | { ok: true }
  | { ok: false; error: 'pin' | 'network' | 'unavailable' };

/** Snapshot del estado de una sesión de Pole Position (sólo PitWall). */
export interface PoleSnapshot {
  active: boolean;
  status: 'setup' | 'in_progress' | 'done' | null;
  poleLane: number | null;
  durationMs: number | null;
  currentIdx: number;
  totalCount: number;
  currentEntry: { entryId: number; name: string; startPos: number } | null;
  nextEntry:    { entryId: number; name: string } | null;
  startingOrder: PoleEntry[];
  standings:     { entryId: number; pos: number; name: string; lapTimeMs: number }[];
  live: {
    elapsedMs: number;
    remainingMs: number;
    currentLapMs: number;
    bestLapMs: number | null;
    lapCount: number;
  } | null;
}

export interface PoleEntry {
  entryId: number;
  pos: number;
  name: string;
  lapTimeMs: number | null;
  done: boolean;
}

/** Helper: construir el snapshot vacío inicial. */
export function emptyLiveState(): LiveState {
  return {
    status: 'pre-race',
    myLane: null,
    lapCount: 0,
    lastLapMs: null,
    bestLapMs: null,
    avgLapMs: null,
    raceAvgLapMs: null,
    exitCount: 0,
    pitStopCount: 0,
    position: null,
    totalParticipants: null,
    remainingMs: null,
    gapAheadMs: null,
    gapBehindMs: null,
    gapAheadLaps: null,
    gapBehindLaps: null,
    aheadName: null,
    behindName: null,
    avgToCatchMs: null,
    projectedTotal: null,
    projection: null,
    tireControl: null,
    currentMangaNum: null,
    pole: null,
    selfName: null,
    rivalName: null,
    rivalGapMs: null,
    rivalLapCount: null,
  };
}

export const SLOTTIME_CAPABILITIES: SourceCapabilities = {
  lapTimes: true,
  positions: true,
  gaps: true,
  raceTimeRemaining: true,
  laneAverages: true,
  multiMangaPlan: true,
  history: true,
};

/** TicTac (los dos protocolos): posición y gaps en tiempo (el nuevo los manda;
 *  con el antiguo se calculan en el móvil a partir de los tiempos de vuelta).
 *  El tiempo restante sale de la duración de manga que configura el usuario. */
export const INFOLAP_CAPABILITIES: SourceCapabilities = {
  lapTimes: true,
  positions: true,
  gaps: true,
  raceTimeRemaining: true,
  laneAverages: true,
  multiMangaPlan: false,
  history: false,
};

/** Radio (cronómetro manual del asistente): solo tiempos de vuelta de un
 *  coche, sin posición, gaps, tiempo restante ni plan de mangas. El historial
 *  se construye en el móvil (como TicTac), no viene del asistente. */
export const ASISTENTE_CAPABILITIES: SourceCapabilities = {
  lapTimes: true,
  positions: false,
  gaps: false,
  raceTimeRemaining: false,
  laneAverages: false,
  multiMangaPlan: false,
  history: false,
};
