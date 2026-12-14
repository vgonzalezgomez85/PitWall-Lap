// Cliente PitWall (fuente preferida).
//
// Protocolo:
//   • Descubrimiento: mDNS `_pitwall-manager._tcp` (lo hace `discover()`).
//   • Bootstrap REST:
//       GET /api/mobile/races/current   → carrera activa + participantes
//   • Streaming socket.io:
//       manga:started/stopped/paused/resumed/cancelled  (ver cicloManga.ts)
//       lap                  { lane, lapNumber, lapTimeMs, bestLapMs, name, color }
//       standings            (recálculo de gaps en cliente)
//       tick                 { elapsedMs }  → derivar remainingMs + avisos fin
//       lap:ghost            { lane, lapTimeMs }
//       lap:reassigned       { fromLane, toLane, lapTimeMs }
//       race:stats-snapshot  (dossier final para histórico offline)

import { io, type Socket } from 'socket.io-client';

import type {
  DataSource,
  LiveState,
  Participant,
  ParticipantPlan,
  PoleSnapshot,
  ProjectionRow,
  RaceInfo,
  RaceStatsSnapshot,
  SetTrackedResult,
  SourceEvent,
  TireControlState,
  TrackingData,
} from './types';
import { SLOTTIME_CAPABILITIES, emptyLiveState } from './types';
import { marcarCancelada, marcarPausa, marcarTerminada } from './cicloManga';
import { buildLocalTracking, LaneTracker, MAX_TRACKED } from './laneTracking';
import { firmaCarrera, loadRaceRivals, loadRaceTracker, saveRaceRivals, saveRaceTracker } from './trackingStore';
import { vigilarRed } from './vigiaRed';
import { pedirConEspera } from './pedirConEspera';

// 30s antes de fin de manga: aviso "último minuto". 60s antes: ya pasó.
// Disparamos exactamente una vez por manga.
const LAST_MINUTE_MS = 60_000;
const LAST_30S_MS    = 30_000;
// Reconexión del socket: la espera entre intentos crece de 1 s hasta este
// tope (socket.io trae 5 s). En pista cada segundo sin datos cuenta.
const RECONEXION_MAX_MS = 3_000;

export interface PitWallServerLocation {
  host: string;
  port: number;
}

// ── Shapes de los eventos del servidor (sólo los campos que consumimos) ──

interface StandingsRow {
  lane: number;
  name: string;
  color: string;
  lapCount: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  avgLapMs: number | null;
  /** Media de carrera de la entidad (todas las mangas). Puede faltar (servidor antiguo). */
  raceAvgLapMs?: number | null;
  position: number;
  gap: number;
  exitCount?: number;
  pitStopCount?: number;
}

interface StandingsPayload {
  mangaId: number;
  raceId: number;
  elapsedMs: number;
  remainingMs: number;
  standings: StandingsRow[];
  /** Proyección general entre tandas. Puede faltar (servidor antiguo). */
  projection?: ProjectionRow[];
}

interface LapPayload {
  lane: number;
  name: string;
  color: string;
  lapNumber: number;
  lapTimeMs: number;
  bestLapMs: number | null;
  elapsedMs: number;
  isExit: boolean;
  isFirstCrossing?: boolean;
}

interface RaceCurrentResponse {
  race: {
    id: number;
    name: string;
    format: 'team' | 'individual';
    type: string;
    status: string;
    lanesCount: number;
    mangaDurationMin: number;
    startedAt: string | null;
    /** Colores de carril del circuito (PitWall Manager ≥ v1.64.2). */
    laneColors?: string[];
  } | null;
  activeManga: {
    id: number;
    number: number;
    tandaNum: number;
    startedAt: string | null;
  } | null;
  participants: (ParticipantPlan & { id: number | string })[];
}

// GET/POST /api/mobile/races/:id/tracking (PitWall Manager ≥ v1.37.0)
interface TrackingStats {
  laps: number;
  bestMs: number | null;
  avgAllMs: number | null;
  avgCleanMs: number | null;
}
interface TrackingResponse {
  max: number;
  tracked: string[];
  candidates: { name: string; color: string | null }[];
  teams: (TrackingStats & {
    name: string;
    isMe: boolean;
    color: string | null;
    lanes: (TrackingStats & { lane: number })[];
  })[];
  pinRequired: boolean;
}

// GET /api/mobile/races/:id/tires
interface TiresResponse {
  raceId: number;
  allowance: number;
  teams: {
    id: number;
    name: string;
    color: string;
    used: number;
    available: number;
    changes: {
      setNumber: number;
      mangaNumber: number | null;
      raceElapsedMs: number | null;
      createdAtMs: number;
      note?: string | null;
    }[];
  }[];
}

// ── Fuente ────────────────────────────────────────────────────────────────

export type PitWallMode = 'race' | 'training' | 'pole';

export class PitWallSource implements DataSource {
  readonly kind = 'pitwall' as const;

  private server: PitWallServerLocation;
  private mode: PitWallMode;
  /** Sólo modo 'race'. Si null, usa /api/mobile/races/current. */
  private raceId: number | null;
  private socket: Socket | null = null;
  private selectedId: string | null = null;
  /** Entreno de competición: se sigue al participante por nombre (rota de carril
   *  en cada heat), no por carril. En el entreno libre es false y el id es el carril. */
  private trainingCompetition = false;
  /** Carril actual de cada participante del entreno de competición (por nombre). */
  private lanesNow = new Map<string, number>();
  private participants: ParticipantPlan[] = [];
  private mangaDurationMs = 0;
  /** baseUrl + id de carrera resueltos tras conectar, para refetch de tires. */
  private baseUrl = '';
  private resolvedRaceId: number | null = null;
  /** Último control de neumáticos conocido. Es la fuente de verdad: emitState()
   *  lo inyecta en cada snapshot, porque varios handlers reconstruyen
   *  currentState desde cero (p. ej. al seleccionar piloto) y lo borrarían. */
  private tireControlState: TireControlState | null = null;
  private currentMangaNum: number | null = null;
  private raceFormat: 'team' | 'individual' | null = null;
  private trackingListeners: (() => void)[] = [];
  private trackingTimer: ReturnType<typeof setTimeout> | null = null;
  /** Carrera individual: el servidor no da seguimiento (solo por equipos), así
   *  que se acumula en el móvil con las vueltas del socket, como con TicTac. */
  private localTracker = new LaneTracker();
  private localTracked: string[] = [];
  /** La lista se cambió en esta sesión: lo guardado ya no la pisa. */
  private localTrackedChanged = false;
  private localTrackerSavedAt = 0;
  /** Firma de la carrera al conectar (nombre + participantes): lo guardado del
   *  seguimiento solo se recupera si es de esta carrera y no de otra con el
   *  mismo número en otro PitWall. */
  private firmaSeguimiento = '';
  /** Tanda de la manga activa. La numeración de manga es POR TANDA (tanda 2
   *  vuelve a manga 1), así que hace falta la tanda para identificar la manga. */
  private currentTandaNum: number | null = null;
  private stateListeners: ((s: LiveState) => void)[] = [];
  private eventListeners: ((e: SourceEvent) => void)[] = [];
  private snapshotListeners: ((s: RaceStatsSnapshot) => void)[] = [];
  private currentState: LiveState = emptyLiveState();
  private firedHalfManga = false;
  private firedLastMinute = false;
  private firedLast30s = false;
  private prevPosition: number | null = null;
  // ── Pole ────────────────────────────────────────────────────────────────
  private polePollTimer: ReturnType<typeof setInterval> | null = null;
  private poleBaseUrl: string | null = null;
  /** Última `live.lapCount` vista para detectar nuevas vueltas. */
  private polePrevLapCount = 0;
  /** Última `currentEntry.entryId` vista para detectar cambio de piloto. */
  private polePrevCurrentEntryId: number | null = null;
  /** Último `status` visto para detectar 'done'. */
  private polePrevStatus: PoleSnapshot['status'] = null;
  /** La última manga terminó con otra detrás: si al arrancar la siguiente no
   *  podemos leer su número del servidor, se avanza uno a mano. */
  private avanzarMangaAlArrancar = false;
  /** La manga en curso según el servidor ya arrancó (`activeManga.startedAt`). */
  private mangaArrancada = false;
  /** Deja de vigilar la red (ver `vigiaRed`). */
  private pararVigiaRed: (() => void) | null = null;

  constructor(
    server: PitWallServerLocation,
    raceIdOrOpts?: number | { mode: PitWallMode; raceId?: number },
  ) {
    this.server = server;
    if (typeof raceIdOrOpts === 'number') {
      this.mode = 'race';
      this.raceId = raceIdOrOpts;
    } else if (raceIdOrOpts) {
      this.mode = raceIdOrOpts.mode;
      this.raceId = raceIdOrOpts.raceId ?? null;
    } else {
      this.mode = 'race';
      this.raceId = null;
    }
  }

  async connect(): Promise<RaceInfo> {
    const baseUrl = `http://${this.server.host}:${this.server.port}`;

    if (this.mode === 'training') {
      return this.connectTraining(baseUrl);
    }
    if (this.mode === 'pole') {
      return this.connectPole(baseUrl);
    }
    return this.connectRace(baseUrl);
  }

  // ── Conexión modo carrera ──────────────────────────────────────────────

  private async connectRace(baseUrl: string): Promise<RaceInfo> {
    const path = this.raceId != null
      ? `/api/mobile/races/${this.raceId}`
      : `/api/mobile/races/current`;
    const res = await pedirConEspera(`${baseUrl}${path}`);
    if (!res.ok) throw new Error(`slottime-bootstrap-${res.status}`);
    const data: RaceCurrentResponse = await res.json();

    if (!data.race) {
      throw new Error('slottime-no-active-race');
    }

    this.participants = data.participants.map(p => ({
      id: String(p.id),
      name: p.name,
      color: p.color,
      mangas: p.mangas,
    }));
    this.mangaDurationMs = data.race.mangaDurationMin * 60_000;
    this.currentMangaNum = data.activeManga?.number ?? null;
    this.currentTandaNum = data.activeManga?.tandaNum ?? null;
    this.baseUrl = baseUrl;
    this.resolvedRaceId = data.race.id;
    this.raceFormat = data.race.format;
    this.firmaSeguimiento = firmaCarrera(data.race.name, data.participants.map(p => p.name));
    if (this.localTrackingOn()) void this.restoreLocalTracking(data.race.id);
    this.currentState = {
      ...emptyLiveState(),
      currentMangaNum: this.currentMangaNum,
    };

    this.socket = this.abrirSocket(baseUrl);
    this.wireSocket(this.socket);

    // Control de neumáticos (dotación + cambios). No bloquea el arranque; si la
    // carrera no lleva control, deja tireControl en null.
    void this.fetchTires();

    return {
      source: 'pitwall',
      raceId: data.race.id,
      name: data.race.name,
      format: data.race.format,
      participants: this.participants.map(p => ({ id: p.id, name: p.name, color: p.color })),
      participantsPlan: this.participants,
      laneColors: data.race.laneColors,
      capabilities: SLOTTIME_CAPABILITIES,
    };
  }

  // ── Conexión modo entrenamiento ────────────────────────────────────────

  private async connectTraining(baseUrl: string): Promise<RaceInfo> {
    const res = await pedirConEspera(`${baseUrl}/api/mobile/training`);
    if (!res.ok) throw new Error(`slottime-training-${res.status}`);
    const data: {
      active: boolean;
      competition?: boolean;
      durationMs: number | null;
      lanes: { lane: number; participantName?: string | null; color: string; count: number; avgMs: number | null; bestMs: number | null; lastMs: number | null }[];
      participants?: { name: string; color: string | null; lane: number | null }[];
    } = await res.json();

    if (!data.active) {
      throw new Error('slottime-no-training-active');
    }

    this.trainingCompetition = !!data.competition && (data.participants?.length ?? 0) > 0;
    if (this.trainingCompetition) {
      // Entreno de competición: el "participante" es el equipo/piloto, que rota
      // de carril en cada heat. El id es su nombre, estable entre heats.
      this.applyCompetitionLanes(data.lanes);
      this.participants = (data.participants ?? []).map(p => ({
        id: p.name,
        name: p.name,
        color: p.color ?? '#8b949e',
        mangas: [],
      }));
    } else {
      // Entreno libre: cada carril es un "participante" para el selector.
      this.participants = data.lanes.map(l => ({
        id: String(l.lane),
        name: `Carril ${l.lane}`,
        color: l.color,
        mangas: [],
      }));
    }
    this.mangaDurationMs = data.durationMs ?? 0;
    this.currentMangaNum = null;
    this.currentState = emptyLiveState();

    this.socket = this.abrirSocket(baseUrl);
    this.wireTrainingSocket(this.socket);

    return {
      source: 'pitwall',
      mode: 'training',
      name: 'Entrenamiento',
      format: 'individual',
      participants: this.participants.map(p => ({ id: p.id, name: p.name, color: p.color })),
      // En entrenamiento no hay plan de mangas
      capabilities: { ...SLOTTIME_CAPABILITIES, multiMangaPlan: false, history: false },
    };
  }

  disconnect(): void {
    this.pararVigiaRed?.();
    this.pararVigiaRed = null;
    if (this.socket) {
      try { this.socket.disconnect(); } catch { /* ignore */ }
      this.socket = null;
    }
    if (this.polePollTimer) {
      clearInterval(this.polePollTimer);
      this.polePollTimer = null;
    }
    if (this.trackingTimer) {
      clearTimeout(this.trackingTimer);
      this.trackingTimer = null;
    }
    if (this.localTrackingOn() && this.localTracker.lastActivityAt > 0) this.persistLocalTracking();
    this.trackingListeners = [];
    this.stateListeners = [];
    this.eventListeners = [];
    this.snapshotListeners = [];
    this.tireControlState = null;
    this.resolvedRaceId = null;
  }

  // ── Socket y reconexión ────────────────────────────────────────────────

  /** Socket.io común a carrera, entreno y pole. socket.io reintenta solo si
   *  la conexión se cae; aquí se cubren los huecos que deja. */
  private abrirSocket(baseUrl: string): Socket {
    const socket = io(baseUrl, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: RECONEXION_MAX_MS,
      query: { client: 'mobile' },
    });
    // Si es el servidor quien cierra (p. ej. al reiniciar PitWall Manager),
    // socket.io NO reintenta: hay que pedirlo a mano.
    socket.on('disconnect', (reason: string) => {
      if (reason !== 'io server disconnect') return;
      setTimeout(() => { if (this.socket === socket) socket.connect(); }, 1000);
    });
    // Al volver el WiFi (o la app a primer plano) se reintenta ya, sin esperar
    // al siguiente intento programado.
    this.pararVigiaRed?.();
    this.pararVigiaRed = vigilarRed(motivo => this.reconectarYa(motivo));
    return socket;
  }

  private reconectarYa(motivo: string): void {
    const s = this.socket;
    if (!s || s.connected) return;
    console.log('[PitWall] red de vuelta (' + motivo + ') → reconectando ya');
    // disconnect() anula el reintento pendiente y connect() abre al momento.
    s.disconnect();
    s.connect();
  }

  /** Tras una reconexión: lo que pasó sin socket (una manga que terminó y
   *  otra que empezó) no llegó por eventos. Se relee la carrera y, si la
   *  manga en curso cambió, se recoloca al piloto (su turno o descanso). */
  private async resincronizar(socket: Socket): Promise<void> {
    const manga = this.currentMangaNum;
    const tanda = this.currentTandaNum;
    const ok = await this.refreshCurrentManga();
    if (!ok || this.socket !== socket) return;
    if (manga === this.currentMangaNum && tanda === this.currentTandaNum) return;
    console.log('[PitWall] reconexión: la manga cambió', manga, '→', this.currentMangaNum);
    if (this.localTrackingOn() && this.localTracker.closeManga()) this.localTrackingChanged();
    this.avanzarMangaAlArrancar = false;
    if (this.selectedId) this.selectParticipant(this.selectedId);
    if (this.mangaArrancada) {
      this.currentState = { ...this.currentState, estadoManga: 'en-curso' };
      this.emitState();
    }
    socket.emit('standings:request');
  }

  // ── Conexión modo pole ────────────────────────────────────────────────

  private async connectPole(baseUrl: string): Promise<RaceInfo> {
    if (this.raceId == null) throw new Error('slottime-pole-no-race-id');
    this.poleBaseUrl = baseUrl;

    // Cargar carrera (para nombre / formato) + estado actual de la pole.
    const [raceRes, poleRes] = await Promise.all([
      pedirConEspera(`${baseUrl}/api/mobile/races/${this.raceId}`),
      pedirConEspera(`${baseUrl}/api/mobile/races/${this.raceId}/pole`),
    ]);
    if (!raceRes.ok) throw new Error(`slottime-pole-race-${raceRes.status}`);
    if (!poleRes.ok) throw new Error(`slottime-pole-${poleRes.status}`);
    const raceData: RaceCurrentResponse = await raceRes.json();
    const poleData: PoleSnapshot = await poleRes.json();

    if (!raceData.race) throw new Error('slottime-pole-race-not-found');
    // Si no hay sesión de pole alguna, no tiene sentido entrar. Pero si
    // está terminada (`status='done'`) sí cargamos el snapshot — la
    // pantalla lo detectará y redirigirá al picker de tandas.
    if (!poleData.active && poleData.status !== 'done') {
      throw new Error('slottime-pole-not-active');
    }

    // Participantes = entries de la pole. El id que usamos en la app es
    // el entryId como string (lo elige el usuario en el picker).
    this.participants = poleData.startingOrder.map(e => ({
      id: String(e.entryId),
      name: e.name,
      color: '#ef4651',
      mangas: [],
    }));

    this.currentState = { ...emptyLiveState(), pole: poleData };
    this.polePrevLapCount = poleData.live?.lapCount ?? 0;
    this.polePrevCurrentEntryId = poleData.currentEntry?.entryId ?? null;
    this.polePrevStatus = poleData.status;

    // Polling de /pole para refrescar standings/order/live cada 2 s. Más
    // simple que cablear 6 eventos socket distintos. La vuelta cantable no
    // depende de esto (llega instantánea por socket), así que 2 s basta para
    // standings/gaps y reduce el tráfico WiFi a la mitad (ahorro de batería).
    this.polePollTimer = setInterval(() => this.refreshPole(), 2000);

    // Socket adicional para capturar la vuelta cantable en cuanto cruza.
    this.socket = this.abrirSocket(baseUrl);
    this.wirePoleSocket(this.socket);

    return {
      source: 'pitwall',
      mode: 'pole',
      name: `${raceData.race.name} · Pole`,
      format: raceData.race.format,
      participants: this.participants.map(p => ({ id: p.id, name: p.name, color: p.color })),
      capabilities: { ...SLOTTIME_CAPABILITIES, multiMangaPlan: false, history: false },
    };
  }

  private async refreshPole(): Promise<void> {
    if (!this.poleBaseUrl || this.raceId == null) return;
    try {
      const res = await pedirConEspera(`${this.poleBaseUrl}/api/mobile/races/${this.raceId}/pole`);
      if (!res.ok) return;
      const snap: PoleSnapshot = await res.json();
      this.applyPoleSnapshot(snap);
    } catch {
      /* red flaky — el siguiente tick lo recoge */
    }
  }

  /** Aplica un snapshot de /pole al estado y dispara eventos discretos. */
  private applyPoleSnapshot(snap: PoleSnapshot): void {
    const prevStatus = this.polePrevStatus;
    const prevCurrentId = this.polePrevCurrentEntryId;
    const prevLapCount = this.polePrevLapCount;
    this.polePrevStatus = snap.status;
    this.polePrevCurrentEntryId = snap.currentEntry?.entryId ?? null;
    this.polePrevLapCount = snap.live?.lapCount ?? 0;

    const selectedEntryId = this.selectedId != null ? parseInt(this.selectedId, 10) : null;
    const isMyTurn = selectedEntryId != null && snap.currentEntry?.entryId === selectedEntryId;

    this.currentState = {
      ...this.currentState,
      pole: snap,
      status: snap.status === 'done'
        ? 'race-finished'
        : isMyTurn ? 'my-turn' : (selectedEntryId != null ? 'resting' : 'pre-race'),
      myLane: isMyTurn ? snap.poleLane : null,
      lapCount: isMyTurn ? (snap.live?.lapCount ?? 0) : 0,
      bestLapMs: isMyTurn ? (snap.live?.bestLapMs ?? null) : null,
      remainingMs: isMyTurn ? (snap.live?.remainingMs ?? null) : null,
      totalParticipants: snap.totalCount,
    };
    this.emitState();

    // Cambio de piloto en pista — útil para anunciar el siguiente.
    if (snap.currentEntry?.entryId !== prevCurrentId
        && snap.currentEntry
        && snap.currentEntry.entryId === selectedEntryId) {
      // Mi turno acaba de empezar.
      this.emitEvent({
        type: 'manga-changed',
        newMangaNum: snap.currentEntry.startPos,
        newLane: snap.poleLane,
      });
    }

    // Fin de la pole.
    if (snap.status === 'done' && prevStatus !== 'done') {
      this.emitEvent({ type: 'race-finished' });
    }

    // Nueva vuelta cuando el polling la ve antes que el socket (red lenta).
    if (isMyTurn && snap.live && snap.live.lapCount > prevLapCount) {
      // No tenemos el lapTimeMs aquí — el evento de socket lo cubre.
      // Si llega solo por polling, emitimos sin tiempo concreto.
      // (lapTimeMs en SourceEvent es number|null y la voz tolera null.)
    }
  }

  private wirePoleSocket(socket: Socket): void {
    socket.on('connect',    () => this.emitEvent({ type: 'connection-restored' }));
    socket.on('disconnect', () => this.emitEvent({ type: 'connection-lost' }));

    socket.on('pole:lap', (p: { lapNumber: number; lapTimeMs: number; bestLapMs: number; improved: boolean }) => {
      const snap = this.currentState.pole;
      const selectedEntryId = this.selectedId != null ? parseInt(this.selectedId, 10) : null;
      if (snap?.currentEntry?.entryId !== selectedEntryId) return; // no es mi vuelta
      // `improved` viene del servidor, que resetea bestLapMs en cada
      // start() del intento — así no depende de que el cliente detecte
      // correctamente un "cambio de turno" (p.ej. si se reintenta la pole
      // del mismo piloto tras un aborto, sigue siendo el mismo currentEntry
      // y el cliente nunca vería el "cambio").
      this.emitEvent({
        type: 'lap-completed',
        lapTimeMs: p.lapTimeMs,
        lapCount: p.lapNumber,
        isFastest: p.lapNumber > 1 && p.improved,
      });
    });

    // Estos eventos solo son señales para refrescar antes — el polling ya
    // los recoge en el siguiente tick pero esto baja la latencia.
    socket.on('pole:standby',  () => this.refreshPole());
    socket.on('pole:started',  () => this.refreshPole());
    socket.on('pole:finished', () => this.refreshPole());
    socket.on('pole:aborted',  () => this.refreshPole());
  }

  selectParticipant(id: string): void {
    this.selectedId = id;
    this.prevPosition = null;
    this.firedHalfManga = false;
    this.firedLastMinute = false;
    this.firedLast30s = false;

    const me = this.participants.find(p => p.id === id);
    const selfName = me?.name ?? null;

    if (this.mode === 'training') {
      // Entreno libre: el id es el número de carril y siempre es "my-turn".
      // Entreno de competición: el id es el nombre y el carril cambia cada heat;
      // si ahora no rueda en ninguno, descansa.
      const parsed = parseInt(id, 10);
      const myLane = this.trainingCompetition
        ? (this.lanesNow.get(id) ?? null)
        : (Number.isFinite(parsed) ? parsed : null);
      this.currentState = {
        ...emptyLiveState(),
        status: this.trainingCompetition && myLane == null ? 'resting' : 'my-turn',
        myLane,
        selfName,
      };
    } else if (this.mode === 'pole') {
      // En pole el id es el entryId. El estado real lo deriva el polling
      // a partir del snapshot, así que aquí solo guardamos selectedId y
      // reaplicamos el último snapshot conocido. El selfName lo aporta
      // applyPoleSnapshot al construir el currentState.
      this.currentState = { ...this.currentState, selfName };
      const snap = this.currentState.pole;
      if (snap) this.applyPoleSnapshot(snap);
      else this.emitState();
      return;
    } else {
      // Antes de que arranque ninguna manga (currentMangaNum == null) la carrera
      // está en PRE-CARRERA: no es "descanso" (no hay manga corriendo), así que
      // mostramos su PRIMERA manga/carril (o que descansa toda la carrera).
      const preRace = this.currentMangaNum == null;
      const myLane = this.findMyLaneForCurrentManga(id);
      const upcoming = preRace
        ? this.findMyFirstTurn(id)
        : (myLane == null ? this.findMyNextManga(id) : undefined);
      this.currentState = {
        ...emptyLiveState(),
        status: preRace ? 'pre-race' : (myLane != null ? 'my-turn' : 'resting'),
        myLane,
        selfName,
        currentMangaNum: this.currentMangaNum,
        nextMangaInfo: upcoming,
        // FINAL: descansa la manga actual (hay una en curso) y no le queda
        // ninguna manga futura → ya corrió todas las suyas.
        isFinal: myLane == null && this.currentMangaNum != null && upcoming == null,
      };
    }
    this.emitState();
  }

  onStateChange(cb: (s: LiveState) => void): () => void {
    this.stateListeners.push(cb);
    cb(this.currentState);
    return () => {
      this.stateListeners = this.stateListeners.filter(l => l !== cb);
    };
  }

  onEvent(cb: (e: SourceEvent) => void): () => void {
    this.eventListeners.push(cb);
    return () => {
      this.eventListeners = this.eventListeners.filter(l => l !== cb);
    };
  }

  onRaceStatsSnapshot(cb: (s: RaceStatsSnapshot) => void): () => void {
    this.snapshotListeners.push(cb);
    return () => {
      this.snapshotListeners = this.snapshotListeners.filter(l => l !== cb);
    };
  }

  // ── Internals ───────────────────────────────────────────────────────────

  private wireSocket(socket: Socket): void {
    let conectadoAntes = false;
    socket.on('connect', () => {
      console.log('[PitWall] socket connected');
      // Si ya hay una manga corriendo cuando entramos, pedimos standings
      // inicial para empezar a pintar inmediatamente.
      socket.emit('standings:request');
      // Tras una reconexión el control de neumáticos pudo cambiar mientras no
      // había socket (el evento tires:changed se perdió): re-sincronizamos.
      void this.fetchTires();
      // Y lo mismo con la manga en curso.
      if (conectadoAntes) void this.resincronizar(socket);
      conectadoAntes = true;
      this.emitEvent({ type: 'connection-restored' });
    });
    socket.on('disconnect', () => {
      console.log('[PitWall] socket disconnected');
      this.emitEvent({ type: 'connection-lost' });
    });

    socket.on('manga:started', async () => {
      console.log('[PitWall] manga:started → refetching current race');
      // Seguimiento local: si no llegó el fin de la anterior (sin socket), se
      // cierra ahora para no mezclar dos mangas.
      if (this.localTrackingOn() && this.localTracker.closeManga()) this.localTrackingChanged();
      this.firedHalfManga = false;
      this.firedLastMinute = false;
      this.firedLast30s = false;
      // El servidor empezó una nueva manga. Si la app se conectó antes
      // (con currentMangaNum = null), necesitamos refrescar el número de
      // manga actual y re-evaluar el carril del piloto seleccionado.
      const avanzar = this.avanzarMangaAlArrancar;
      this.avanzarMangaAlArrancar = false;
      const refrescado = await this.refreshCurrentManga();
      // Sin respuesta del servidor: si la anterior terminó con siguiente
      // manga, es esa la que arranca (una cancelada se repite con su número).
      if (!refrescado && avanzar && this.currentMangaNum != null) this.currentMangaNum += 1;
      if (this.selectedId) this.selectParticipant(this.selectedId);
      this.currentState = { ...this.currentState, estadoManga: 'en-curso' };
      this.emitState();
      socket.emit('standings:request');
      this.emitEvent({ type: 'race-started' });
    });

    // Pausa/reanudación de la manga entera (el servidor solo los emite cuando
    // se pausan TODOS los circuitos). Durante la pausa no llega `tick`.
    socket.on('manga:paused', () => {
      console.log('[PitWall] manga:paused');
      this.currentState = marcarPausa(this.currentState, true);
      this.emitState();
      this.emitEvent({ type: 'manga-paused' });
    });
    socket.on('manga:resumed', () => {
      console.log('[PitWall] manga:resumed');
      this.currentState = marcarPausa(this.currentState, false);
      this.emitState();
      this.emitEvent({ type: 'manga-resumed' });
    });

    // STOP manual: el servidor borra las vueltas de la manga y la deja en
    // pendiente; se repetirá desde cero con el próximo GO (manga:started).
    socket.on('manga:cancelled', (payload: { raceId?: number }) => {
      if (payload?.raceId != null && this.resolvedRaceId != null && payload.raceId !== this.resolvedRaceId) return;
      console.log('[PitWall] manga:cancelled');
      // El evento va antes que el estado: la voz solo habla en 'my-turn'.
      this.emitEvent({ type: 'manga-cancelled' });
      this.firedHalfManga = false;
      this.firedLastMinute = false;
      this.firedLast30s = false;
      this.prevPosition = null;
      // Las vueltas de la manga cancelada se borran: fuera del seguimiento.
      if (this.localTrackingOn() && this.localTracker.discardOpen()) this.localTrackingChanged();
      this.currentState = marcarCancelada(this.currentState);
      this.emitState();
    });

    socket.on('manga:stopped', (payload: { nextMangaId: number | null; nextLanes?: unknown }) => {
      console.log('[PitWall] manga:stopped');
      this.emitEvent({ type: 'race-finished' });
      if (this.localTrackingOn()) {
        this.localTracker.closeManga();
        this.persistLocalTracking();
      }
      // La manga terminada entra ya en el seguimiento. Con retardo aleatorio
      // para que no lleguen todos los móviles a la vez.
      if (this.trackingTimer) clearTimeout(this.trackingTimer);
      this.trackingTimer = setTimeout(() => {
        this.trackingTimer = null;
        this.notifyTracking();
      }, 1500 + Math.random() * 3000);
      this.cerrarManga(payload?.nextMangaId != null);
    });

    socket.on('standings', (payload: StandingsPayload) => this.onStandings(payload));
    // Desde PitWall Manager v1.29.1 `lap` llega en lote (array, de 1 elemento
    // sin carga); se acepta también el objeto suelto de servidores anteriores.
    socket.on('lap', (payload: LapPayload | LapPayload[]) => {
      for (const lap of Array.isArray(payload) ? payload : [payload]) this.onLap(lap);
    });
    socket.on('tick',      (payload: { elapsedMs: number }) => this.onTick(payload));

    socket.on('lap:ghost', (p: { lane: number; lapTimeMs: number }) => {
      this.emitEvent({ type: 'lap-ghost', lane: p.lane, lapTimeMs: p.lapTimeMs });
    });

    socket.on('lap:reassigned', (p: { fromLane: number; toLane: number; lapTimeMs: number; name?: string }) => {
      // NO emitimos lap-completed: la vuelta reasignada cuenta a MEDIA del
      // carril, no al tiempo (falso, rápido) del fantasma — anunciarla como
      // "vuelta rápida" era incorrecto. La voz lo trata como reasignación.
      this.emitEvent({
        type: 'lap-reassigned',
        fromLane: p.fromLane, toLane: p.toLane, lapTimeMs: p.lapTimeMs,
        toName: p.name ?? null,
      });
    });

    // El operador entregó/editó/borró un juego en PitWall Manager. El evento es
    // global y sólo trae { raceId }; refrescamos el control de neumáticos.
    socket.on('tires:changed', (p: { raceId?: number }) => {
      if (p?.raceId != null && this.resolvedRaceId != null && p.raceId !== this.resolvedRaceId) return;
      void this.fetchTires();
    });

    // Alguien de mi equipo (aquí o en el Lap web) cambió la lista de seguidos.
    socket.on('lap:tracking', (p: { raceId?: number; teamName?: string }) => {
      if (p?.raceId != null && p.raceId !== this.resolvedRaceId) return;
      if (p?.teamName && p.teamName !== this.selectedTeamName()) return;
      this.notifyTracking();
    });

    socket.on('race:stats-snapshot', (snap: RaceStatsSnapshot) => {
      // Enriquecemos con la baseUrl del servidor para que el cliente
      // pueda reconstruir URLs (ej. la del Excel comparativa) más tarde.
      const enriched: RaceStatsSnapshot = {
        ...snap,
        serverBaseUrl: `http://${this.server.host}:${this.server.port}`,
      };
      for (const l of this.snapshotListeners) l(enriched);
    });
  }

  private onStandings(payload: StandingsPayload): void {
    console.log('[PitWall] standings myLane=', this.currentState.myLane,
      'standings.lanes=', payload.standings.map(r => r.lane).join(','));

    // El servidor puede tener una duración de sesión real distinta a la
    // configurada en la BD (el GO del DS-300 puede traer su propia
    // duración). Confiamos en lo que diga el servidor: derivamos la
    // duración real de elapsed + remaining y la usamos para los ticks
    // siguientes.
    if (payload.elapsedMs > 0 && payload.remainingMs >= 0) {
      this.mangaDurationMs = payload.elapsedMs + payload.remainingMs;
    }

    let myLane = this.currentState.myLane;
    if (myLane == null) {
      // Estoy descansando: sólo actualizo el contexto general.
      this.currentState = {
        ...this.currentState,
        totalParticipants: payload.standings.length,
        remainingMs: payload.remainingMs,
      };
      this.emitState();
      return;
    }

    let me = payload.standings.find(r => r.lane === myLane);
    // Blindaje: si la fila de mi carril no es el equipo seguido (plan
    // desfasado con la asignación real), lo localizamos por nombre de forma
    // INEQUÍVOCA (una sola fila) y corregimos el carril. Si hay ambigüedad o
    // no coincide, dejamos el carril del plan (no arriesgamos).
    const selfName = this.currentState.selfName;
    if (selfName && (!me || me.name !== selfName)) {
      const byName = payload.standings.filter(r => r.name === selfName);
      if (byName.length === 1) {
        me = byName[0];
        myLane = me!.lane;
        this.currentState = { ...this.currentState, myLane };
        console.log('[PitWall] carril corregido por nombre →', myLane);
      }
    }
    if (!me) return;

    // Mi fila en la proyección general (clasificación ESTIMADA entre tandas).
    // El id del participante en la app es el entityId del servidor; como una
    // carrera es solo equipos o solo pilotos, basta el id. Fallback por nombre.
    const proj = payload.projection ?? [];
    let pIdx = proj.findIndex(p => String(p.entityId) === this.selectedId);
    if (pIdx < 0) pIdx = proj.findIndex(p => p.name === me.name);
    const myProj = pIdx >= 0 ? proj[pIdx]! : null;
    const { gapAheadLaps, gapBehindLaps, aheadName, behindName } =
      vecinosGap(proj, pIdx, payload.standings, me);
    const gapAheadMs: number | null = null;   // ya no mostramos gap en tiempo
    const gapBehindMs: number | null = null;

    // Posición y total sobre la clasificación ESTIMADA (proyección general
    // entre tandas); si no hay proyección, caemos a la de la manga.
    const shownPosition = myProj?.position ?? me.position;
    const totalParticipants = proj.length > 0 ? proj.length : payload.standings.length;

    // Detectar cambio de posición (sobre la posición que mostramos).
    if (this.prevPosition != null && this.prevPosition !== shownPosition) {
      this.emitEvent({ type: 'position-changed', from: this.prevPosition, to: shownPosition });
    }
    this.prevPosition = shownPosition;

    this.currentState = {
      ...this.currentState,
      status: 'my-turn',
      lapCount: me.lapCount,
      lastLapMs: me.lastLapMs,
      bestLapMs: me.bestLapMs,
      avgLapMs: me.avgLapMs,
      raceAvgLapMs: me.raceAvgLapMs ?? myProj?.avgLapMs ?? null,
      exitCount: me.exitCount ?? 0,
      pitStopCount: me.pitStopCount ?? 0,
      position: shownPosition,
      totalParticipants,
      remainingMs: payload.remainingMs,
      gapAheadMs,
      gapBehindMs,
      gapAheadLaps,
      gapBehindLaps,
      aheadName,
      behindName,
      avgToCatchMs:   myProj?.avgToCatch ?? null,
      projectedTotal: myProj?.projectedTotal ?? null,
      projection:     payload.projection ?? null,
    };
    this.emitState();
  }

  private onLap(payload: LapPayload): void {
    // Seguimiento local (carrera individual): el primer cruce cuenta como
    // vuelta pero no tiene tiempo de vuelta propio.
    if (this.localTrackingOn() && payload.name) {
      this.localTracker.addCrossing(payload.name, payload.lane, payload.isFirstCrossing ? null : payload.lapTimeMs);
      if (Date.now() - this.localTrackerSavedAt > 15_000) this.persistLocalTracking();
    }
    // Vuelta de CUALQUIER entidad → estrategia de rivales (Fase 2). Se emite
    // antes del filtro por carril propio.
    this.emitEvent({
      type: 'entity-lap',
      lane: payload.lane,
      name: payload.name,
      lapTimeMs: payload.lapTimeMs,
      lapNumber: payload.lapNumber,
      isExit: payload.isExit,
      isFirstCrossing: payload.isFirstCrossing,
    });

    const myLane = this.currentState.myLane;
    if (myLane == null || payload.lane !== myLane) return;
    // Standings ya nos actualiza el conteo; este evento dispara la voz y
    // alimenta la estrategia del piloto propio (los flags permiten excluir
    // salidas y la primera vuelta).
    this.emitEvent({
      type: 'lap-completed',
      lapTimeMs: payload.lapTimeMs,
      lapCount: payload.lapNumber,
      isExit: payload.isExit,
      isFirstCrossing: payload.isFirstCrossing,
    });
  }

  private onTick(payload: { elapsedMs: number; remainingMs?: number }): void {
    // Preferir remainingMs del servidor si lo envía (es la fuente de
    // verdad — la duración del session puede ser distinta a la configurada
    // en la BD si el GO del DS-300 vino con su propia duración).
    const remainingMs = payload.remainingMs ?? Math.max(0, this.mangaDurationMs - payload.elapsedMs);
    this.currentState = { ...this.currentState, remainingMs };
    this.emitState();

    // Mitad de manga: cuando ya ha transcurrido la mitad del tiempo (queda
    // la mitad o menos). Exigimos que aún quede más de un minuto para no
    // solaparlo con el aviso de último minuto en mangas muy cortas.
    if (
      !this.firedHalfManga &&
      this.mangaDurationMs > 0 &&
      remainingMs <= this.mangaDurationMs / 2 &&
      remainingMs > LAST_MINUTE_MS
    ) {
      this.firedHalfManga = true;
      this.emitEvent({ type: 'half-manga' });
    }
    if (!this.firedLastMinute && remainingMs <= LAST_MINUTE_MS && remainingMs > LAST_30S_MS) {
      this.firedLastMinute = true;
      this.emitEvent({ type: 'last-minute' });
    }
    if (!this.firedLast30s && remainingMs <= LAST_30S_MS && remainingMs > 0) {
      this.firedLast30s = true;
      this.emitEvent({ type: 'last-30s' });
    }
  }

  // ── Sockets modo training ──────────────────────────────────────────────

  private wireTrainingSocket(socket: Socket): void {
    socket.on('connect',    () => this.emitEvent({ type: 'connection-restored' }));
    socket.on('disconnect', () => this.emitEvent({ type: 'connection-lost' }));

    socket.on('training:go', (payload: { durationMs: number }) => {
      this.mangaDurationMs = payload.durationMs;
      this.firedHalfManga = false;
      this.firedLastMinute = false;
      this.firedLast30s = false;
      this.emitEvent({ type: 'race-started' });
    });

    socket.on('training:lap', (payload: {
      lane: number; participantName?: string | null;
      lapTimeMs: number; bestMs: number | null; avgMs: number | null; count: number;
      // Historial del carril: `pace` cronológico (hasta 120) y `laps`, las
      // últimas 20 de la más nueva a la más vieja.
      pace?: number[]; laps?: number[];
    }) => {
      if (this.trainingCompetition) {
        // Se sigue por nombre: el carril puede haber cambiado desde la última vez.
        if (payload.participantName) this.lanesNow.set(payload.participantName, payload.lane);
        if (payload.participantName !== this.selectedId) return;
        if (this.currentState.myLane !== payload.lane || this.currentState.status !== 'my-turn') {
          this.currentState = { ...this.currentState, status: 'my-turn', myLane: payload.lane };
        }
      }
      const myLane = this.currentState.myLane;
      if (myLane == null || payload.lane !== myLane) return;
      this.currentState = {
        ...this.currentState,
        lapCount: payload.count,
        lastLapMs: payload.lapTimeMs,
        bestLapMs: payload.bestMs ?? this.currentState.bestLapMs,
        avgLapMs: payload.avgMs,
      };
      this.emitState();
      const historialMs = Array.isArray(payload.pace) && payload.pace.length > 0
        ? payload.pace
        : Array.isArray(payload.laps) ? [...payload.laps].reverse() : undefined;
      this.emitEvent({
        type: 'lap-completed',
        lapTimeMs: payload.lapTimeMs,
        lapCount: payload.count,
        ...(historialMs ? { historialMs } : {}),
      });
    });

    socket.on('training:standby', (lanes?: { lane: number; participantName?: string | null }[]) => {
      // Sesión de entrenamiento detenida o reseteada — limpiamos contadores.
      if (this.trainingCompetition && Array.isArray(lanes)) this.applyCompetitionLanes(lanes);
      this.currentState = {
        ...this.currentState,
        ...this.competitionPlacement(),
        lapCount: 0,
        lastLapMs: null,
        bestLapMs: null,
        avgLapMs: null,
      };
      this.emitState();
    });

    if (this.trainingCompetition) {
      // El heat arranca: el reparto de carriles ya es el definitivo.
      socket.on('training:activated', (lanes?: { lane: number; participantName?: string | null }[]) => {
        if (!Array.isArray(lanes)) return;
        this.applyCompetitionLanes(lanes);
        this.currentState = { ...this.currentState, ...this.competitionPlacement() };
        this.emitState();
      });

      // Nuevo heat preparado: los equipos han rotado. Si me toca correr, aviso
      // del carril ("Tu turno, carril N"); si descanso, la pantalla lo muestra.
      socket.on('competition:heat', (payload: { heat: number }) => {
        const myLane = this.currentState.myLane;
        if (myLane != null) {
          this.emitEvent({ type: 'manga-changed', newMangaNum: payload.heat, newLane: myLane });
        }
      });
    }
  }

  /** Carril de cada participante según lo que cuenta el servidor ahora. */
  private applyCompetitionLanes(lanes: { lane: number; participantName?: string | null }[]): void {
    this.lanesNow = new Map();
    for (const l of lanes) {
      if (l.participantName) this.lanesNow.set(l.participantName, l.lane);
    }
  }

  /** Dónde está ahora el participante seguido (solo entreno de competición). */
  private competitionPlacement(): Pick<LiveState, 'status' | 'myLane'> | Record<string, never> {
    if (!this.trainingCompetition || this.selectedId == null) return {};
    const myLane = this.lanesNow.get(this.selectedId) ?? null;
    return { status: myLane == null ? 'resting' : 'my-turn', myLane };
  }

  /** true si se pudo leer la manga actual del servidor. */
  private async refreshCurrentManga(): Promise<boolean> {
    try {
      const baseUrl = `http://${this.server.host}:${this.server.port}`;
      // Mismo principio que connect(): si seguimos una carrera concreta,
      // refrescamos su detalle; si no, caemos a "current".
      const path = this.raceId != null
        ? `/api/mobile/races/${this.raceId}`
        : `/api/mobile/races/current`;
      const res = await pedirConEspera(`${baseUrl}${path}`);
      if (!res.ok) return false;
      const data: RaceCurrentResponse = await res.json();
      this.currentMangaNum = data.activeManga?.number ?? null;
      this.currentTandaNum = data.activeManga?.tandaNum ?? null;
      this.mangaArrancada = data.activeManga?.startedAt != null;
      this.mangaDurationMs = data.race ? data.race.mangaDurationMin * 60_000 : this.mangaDurationMs;
      // Actualizar plan por si añadieron mangas nuevas
      if (data.participants) {
        this.participants = data.participants.map(p => ({
          id: String(p.id),
          name: p.name,
          color: p.color,
          mangas: p.mangas,
        }));
      }
      console.log('[PitWall] refreshCurrentManga → currentMangaNum =', this.currentMangaNum);
      return true;
    } catch (e) {
      console.log('[PitWall] refreshCurrentManga failed:', e);
      return false;
    }
  }

  private findMyLaneForCurrentManga(id: string): number | null {
    if (this.currentMangaNum == null) return null;
    const p = this.participants.find(x => x.id === id);
    // Numeración por tanda → hay que casar (tanda, manga). Si no conocemos la
    // tanda (server antiguo), caemos a solo mangaNum.
    const slot = p?.mangas.find(m =>
      m.mangaNum === this.currentMangaNum &&
      (this.currentTandaNum == null || m.tandaNum === this.currentTandaNum));
    if (!slot || slot.isRest) return null;
    return slot.lane;
  }

  /** Está DESPUÉS de la manga actual en orden (tanda, manga). */
  private isAfterCurrent(m: { tandaNum: number; mangaNum: number }): boolean {
    if (this.currentMangaNum == null) return false;
    if (this.currentTandaNum == null) return m.mangaNum > this.currentMangaNum;
    return m.tandaNum > this.currentTandaNum
      || (m.tandaNum === this.currentTandaNum && m.mangaNum > this.currentMangaNum);
  }

  private findMyNextManga(id: string): { mangaNum: number; lane: number } | undefined {
    const p = this.participants.find(x => x.id === id);
    if (!p || this.currentMangaNum == null) return undefined;
    const next = p.mangas
      .filter(m => !m.isRest && this.isAfterCurrent(m))
      .sort((a, b) => a.tandaNum - b.tandaNum || a.mangaNum - b.mangaNum)[0];
    return next ? { mangaNum: next.mangaNum, lane: next.lane } : undefined;
  }

  /** Primera manga en la que corre el piloto (la más temprana no-descanso de su
   *  plan). Para la vista de PRE-CARRERA. undefined = no corre ninguna manga. */
  private findMyFirstTurn(id: string): { mangaNum: number; lane: number } | undefined {
    const p = this.participants.find(x => x.id === id);
    if (!p) return undefined;
    const first = p.mangas
      .filter(m => !m.isRest)
      .sort((a, b) => a.tandaNum - b.tandaNum || a.mangaNum - b.mangaNum)[0];
    return first ? { mangaNum: first.mangaNum, lane: first.lane } : undefined;
  }

  /** Fin normal de la manga (`manga:stopped`). No saltamos aún a la
   *  siguiente: la pantalla se queda con los datos finales y la marca de
   *  terminada, y apunta la próxima manga del piloto. Al llegar
   *  `manga:started` se entra en la nueva con `selectParticipant`. */
  private cerrarManga(haySiguiente: boolean): void {
    this.avanzarMangaAlArrancar = haySiguiente;
    const id = this.selectedId;
    const siguiente = id ? this.findMyNextManga(id) : undefined;
    this.currentState = marcarTerminada(this.currentState, siguiente);
    this.emitState();
    // Si corro la manga que viene justo después, se avisa ya del carril
    // ("Tu turno, carril X"), como antes.
    if (haySiguiente && siguiente && this.currentMangaNum != null
        && siguiente.mangaNum === this.currentMangaNum + 1) {
      this.emitEvent({ type: 'manga-changed', newMangaNum: siguiente.mangaNum, newLane: siguiente.lane });
    }
  }

  private emitState(): void {
    // Inyecta siempre el control de neumáticos: es un campo transversal que los
    // handlers que reconstruyen currentState desde emptyLiveState() perderían.
    if (this.currentState.tireControl !== this.tireControlState) {
      this.currentState = { ...this.currentState, tireControl: this.tireControlState };
    }
    for (const l of this.stateListeners) l(this.currentState);
  }

  /** Consulta el control de neumáticos de la carrera y lo mete en el estado.
   *  Silencioso ante fallos (control opcional): si algo va mal deja el
   *  `tireControl` como estaba. `allowance = 0` = carrera sin control. */
  private async fetchTires(): Promise<void> {
    if (!this.baseUrl || this.resolvedRaceId == null) return;
    try {
      const res = await fetch(`${this.baseUrl}/api/mobile/races/${this.resolvedRaceId}/tires`);
      if (!res.ok) return;
      const data: TiresResponse = await res.json();
      this.tireControlState = {
        allowance: data.allowance ?? 0,
        teams: (data.teams ?? []).map(t => ({
          name:      t.name,
          used:      t.used,
          available: t.available,
          changes:   (t.changes ?? []).map(c => ({
            setNumber:     c.setNumber,
            mangaNumber:   c.mangaNumber ?? null,
            raceElapsedMs: c.raceElapsedMs ?? null,
            createdAtMs:   c.createdAtMs,
          })),
        })),
      };
      this.emitState();
    } catch {
      // Servidor antiguo (sin endpoint) o red caída: control opcional, ignorar.
    }
  }

  private emitEvent(e: SourceEvent): void {
    for (const l of this.eventListeners) l(e);
  }

  // ── Seguimiento de rivales (servidor) ───────────────────────────────────

  private trackingUrl(): string | null {
    if (this.mode !== 'race' || this.raceFormat !== 'team') return null;
    if (!this.baseUrl || this.resolvedRaceId == null || !this.selectedId) return null;
    return `${this.baseUrl}/api/mobile/races/${this.resolvedRaceId}/tracking`;
  }

  private selectedTeamName(): string | null {
    return this.participants.find(p => p.id === this.selectedId)?.name ?? null;
  }

  /** Carrera individual: el seguimiento se calcula en este móvil. */
  private localTrackingOn(): boolean {
    return this.mode === 'race' && this.raceFormat === 'individual';
  }

  private persistLocalTracking(): void {
    this.localTrackerSavedAt = Date.now();
    if (this.resolvedRaceId != null) void saveRaceTracker(this.resolvedRaceId, this.firmaSeguimiento, this.localTracker);
  }

  private localTrackingChanged(): void {
    this.persistLocalTracking();
    this.notifyTracking();
  }

  /** Recupera el acumulado y la lista de esta carrera (la app se cerró a mitad).
   *  Si ya han llegado vueltas mientras tanto, gana lo nuevo. */
  private async restoreLocalTracking(raceId: number): Promise<void> {
    const firma = this.firmaSeguimiento;
    const [saved, names] = await Promise.all([loadRaceTracker(raceId, firma), loadRaceRivals(raceId, firma)]);
    if (this.resolvedRaceId !== raceId) return;
    if (saved && this.localTracker.lastActivityAt === 0) this.localTracker = saved;
    if (!this.localTrackedChanged) this.localTracked = names;
    this.notifyTracking();
  }

  /** null = no aplica (servidor sin endpoint, o sin participante en una carrera
   *  por equipos). Lanza si falla la red, para que la pantalla conserve lo que tenía. */
  async getTracking(): Promise<TrackingData | null> {
    if (this.localTrackingOn()) {
      if (!this.selectedId) return null;
      return buildLocalTracking({
        stats: this.localTracker.stats(),
        selfName: this.selectedTeamName(),
        tracked: this.localTracked,
        participants: this.participants.map(p => p.name),
      });
    }
    const url = this.trackingUrl();
    if (!url) return null;
    const res = await fetch(`${url}?team=${encodeURIComponent(this.selectedId!)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`tracking-${res.status}`);
    return mapTracking(await res.json());
  }

  async setTracked(names: string[], pin?: string): Promise<SetTrackedResult> {
    if (this.localTrackingOn()) {
      const self = this.selectedTeamName();
      this.localTracked = names.filter(n => n !== self).slice(0, MAX_TRACKED);
      this.localTrackedChanged = true;
      if (this.resolvedRaceId != null) await saveRaceRivals(this.resolvedRaceId, this.firmaSeguimiento, this.localTracked);
      this.notifyTracking();
      return { ok: true };
    }
    const url = this.trackingUrl();
    if (!url) return { ok: false, error: 'unavailable' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ team: Number(this.selectedId), names, pin: pin ?? '' }),
      });
      if (res.status === 403) return { ok: false, error: 'pin' };
      if (res.status === 404) return { ok: false, error: 'unavailable' };
      if (!res.ok) return { ok: false, error: 'network' };
      this.notifyTracking();
      return { ok: true };
    } catch {
      return { ok: false, error: 'network' };
    }
  }

  onTrackingChange(cb: () => void): () => void {
    this.trackingListeners.push(cb);
    return () => {
      this.trackingListeners = this.trackingListeners.filter(l => l !== cb);
    };
  }

  private notifyTracking(): void {
    for (const l of this.trackingListeners) l();
  }

  /** Solo carreras individuales (datos de este móvil): borra el acumulado. */
  resetTracking(): void {
    if (!this.localTrackingOn()) return;
    this.localTracker.reset();
    this.localTrackingChanged();
  }
}

/**
 * Gap y nombre del de delante y del de detrás. Preferimos la clasificación
 * ESTIMADA (gapV del servidor, redondeado); el orden de MANGA solo es fallback
 * cuando la proyección no da valor (sin media aún, o no llega proyección).
 * Si estoy en la proyección y soy el primero (o el último), NO hay nadie
 * delante (o detrás): nada de caer a la manga, que daría un rival falso.
 */
export function vecinosGap(
  proj: ProjectionRow[],
  pIdx: number,
  standings: Pick<StandingsRow, 'lane' | 'name' | 'lapCount' | 'position'>[],
  me: Pick<StandingsRow, 'lane' | 'lapCount'>,
): { gapAheadLaps: number | null; gapBehindLaps: number | null; aheadName: string | null; behindName: string | null } {
  const myProj = pIdx >= 0 ? proj[pIdx] : undefined;
  const projAhead  = pIdx > 0 ? proj[pIdx - 1] : undefined;
  const projBehind = (pIdx >= 0 && pIdx < proj.length - 1) ? proj[pIdx + 1] : undefined;
  const pGapAhead  = (myProj && projAhead && myProj.gapV != null) ? Math.round(myProj.gapV) : null;
  const pGapBehind = (projBehind && projBehind.gapV != null) ? Math.round(projBehind.gapV) : null;
  const primeroEstimada = myProj != null && pIdx === 0;
  const ultimoEstimada  = myProj != null && pIdx === proj.length - 1;

  const sorted = [...standings].sort((a, b) => a.position - b.position);
  const mIdx = sorted.findIndex(r => r.lane === me.lane);
  const mAhead  = mIdx > 0 ? sorted[mIdx - 1] : undefined;
  const mBehind = (mIdx >= 0 && mIdx < sorted.length - 1) ? sorted[mIdx + 1] : undefined;

  let gapAheadLaps: number | null = null;
  let aheadName: string | null = null;
  if (pGapAhead != null) { gapAheadLaps = pGapAhead; aheadName = projAhead?.name ?? null; }
  else if (!primeroEstimada && mAhead) { gapAheadLaps = mAhead.lapCount - me.lapCount; aheadName = mAhead.name; }

  let gapBehindLaps: number | null = null;
  let behindName: string | null = null;
  if (pGapBehind != null) { gapBehindLaps = pGapBehind; behindName = projBehind?.name ?? null; }
  else if (!ultimoEstimada && mBehind) { gapBehindLaps = me.lapCount - mBehind.lapCount; behindName = mBehind.name; }

  return { gapAheadLaps, gapBehindLaps, aheadName, behindName };
}

/** Respuesta del Manager → contrato común (avgAllMs = «Media», avgCleanMs = «Limpia»). */
export function mapTracking(d: TrackingResponse): TrackingData {
  return {
    max: d.max ?? 5,
    tracked: d.tracked ?? [],
    candidates: (d.candidates ?? []).map(c => ({ name: c.name, color: c.color ?? null })),
    teams: (d.teams ?? []).map(t => ({
      name: t.name,
      isMe: t.isMe,
      color: t.color ?? null,
      laps: t.laps ?? 0,
      bestMs: t.bestMs ?? null,
      avgMs: t.avgAllMs ?? null,
      avgCleanMs: t.avgCleanMs ?? null,
      lanes: (t.lanes ?? []).map(l => ({
        lane: l.lane,
        laps: l.laps ?? 0,
        bestMs: l.bestMs ?? null,
        avgMs: l.avgAllMs ?? null,
        avgCleanMs: l.avgCleanMs ?? null,
      })),
    })),
    hasClean: true,
    pinRequired: d.pinRequired === true,
    local: false,
  };
}

// Para silenciar tsc sobre `Participant` no usado en este archivo (lo
// re-exporta types.ts).
export type { Participant };
