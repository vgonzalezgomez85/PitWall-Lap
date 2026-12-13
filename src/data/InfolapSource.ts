// Cliente Infolap (Tic Tac Slot) — fallback cuando no se encuentra PitWall.
//
// Protocolo (ingeniería inversa, ver memoria project_infolap_protocol.md):
//   • Descubrimiento: cliente broadcast UDP a 255.255.255.255:4441 cada 2 s
//     payload "InfoLap:CXXX". Servidor responde a <cliente>:12543 con
//     "OK Piloto 1;#001Piloto 2;#002..." (lista lanes).
//   • Estado en vivo: tras discovery el servidor empuja paquetes 52-byte
//     UDP, uno por carril, ciclando ~830 ms entre paquetes. Cliente NO envía
//     nada más después del primer probe.
//
// TicTac nuevo (2026): el descubrimiento es idéntico, pero el estado ya no
// llega por UDP sino por un WebSocket TLS en wss://<pc>:12543/ con mensajes
// JSON (ver infolapWss.ts). Tras el "OK" intentamos abrir ese WSS: si
// conecta usamos el protocolo nuevo; si no, seguimos con el UDP de siempre.
//
// Capacidades: casi lo mismo que PitWall con los dos protocolos. Posición y
// gaps los manda el TicTac nuevo. El antiguo manda la posición de cada coche
// al cruzar; los gaps se calculan aquí a partir de los tiempos de vuelta
// (`clasificacionLocal`, exacta solo si conectamos antes de la salida), que
// también dan la posición mientras el TicTac no la trae. Además, en cliente:
// media de carril, gaps en vueltas, tiempo restante y avisos de fin (con la
// duración de manga que configura el usuario), proyección, media para subir y
// dossier para el histórico (infolapRace.ts). No hay salidas, pit stops, plan de mangas ni pole.

import dgram from 'react-native-udp';
import { Buffer } from 'buffer';
import * as Network from 'expo-network';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type {
  DataSource, SetTrackedResult, TrackingData,
  LiveState,
  Participant,
  ProjectionRow,
  RaceInfo,
  RaceStatsSnapshot,
  SourceEvent,
} from './types';
import { INFOLAP_CAPABILITIES, emptyLiveState } from './types';
import { decodeLapField, decodificarTextoTicTac } from './infolapDecode';
import {
  INFOLAP_WSS_PORT, aprenderDuracion, claveConfig, clasificacionACero, clasificarConfig, mangasPorRotacion,
  parseWsMessage, standingForLane, standingOf, type InfolapConfigMessage, type InfolapLapMessage, type InfolapRival,
  type InfolapRivalsMessage, type InfolapStanding,
} from './infolapWss';
import {
  buildProjection, buildSnapshot, catchUpPaceMs, clasificacionLocal, gapMsToLaps, normName,
  statsAvgMs, type PilotStats,
} from './infolapRace';
import { loadMangaDurationMin } from './infolapSettings';
import { RelojManga } from './relojManga';
import { VigiaUdp } from './vigiaUdp';
import { vigilarRed, type MotivoRed } from './vigiaRed';
import { openInfolapWs, type InfolapWsConnection } from '../../modules/infolapws';
import { LaneTracker, MAX_TRACKED, buildLocalTracking } from './laneTracking';
import { loadLocalRivals, loadTracker, saveLocalRivals, saveTracker } from './trackingStore';

const SERVER_PORT = 4441;
const CLIENT_PORT = 12543;
// IP del último servidor TicTac al que conectamos. En iOS el escaneo de la
// subred lo bloquea el SO (anti-port-scan), así que en automático probamos
// PRIMERO esta IP recordada como un único unicast (que sí funciona).
const LAST_HOST_KEY = '@pitwall/infolap/last-host';
const PROBE_INTERVAL_MS = 2000;
// El barrido unicast suave necesita margen para recorrer la subred (en iOS
// hay que ir despacio para que no se pierda la respuesta del servidor).
const PROBE_TIMEOUT_MS  = 11000;

// El Gestor de Carreras de Tic Tac Slot rechaza silenciosamente los probes
// cuyo identificador `Cxxx` no coincide con el último octeto de la IP del
// cliente. Calculamos el ID a partir de la IP local (vía expo-network) y
// enviamos un único probe. Pero esa IP no siempre es la correcta — p.ej.
// un iPhone que comparte su Personal Hotspot estando en 4G devuelve la IP
// celular, no la 172.20.10.x de la red local. Por eso, si el probe único
// no obtiene respuesta, escalamos a un barrido de los 254 IDs. En cuanto
// llega la respuesta de discovery se deja de sondear (el protocolo no
// requiere más probes), así que el barrido es momentáneo.
function buildProbe(lastOctet: number): Buffer {
  return Buffer.from(`InfoLap:C${String(lastOctet).padStart(3, '0')}`, 'ascii');
}
const BRUTE_FORCE_PROBES: Buffer[] = [];
for (let i = 1; i <= 254; i++) BRUTE_FORCE_PROBES.push(buildProbe(i));
// Si el probe único no responde en este plazo, escalamos al barrido.
const PROBE_ESCALATE_MS = 2500;
// Fallback (sobre todo iOS): si el "OK" de discovery se pierde pero el
// servidor ya nos empuja paquetes de estado, resolvemos con los nombres que
// vengan en el estado tras recolectar este plazo.
const STATE_RESOLVE_MS = 1200;
// TicTac nuevo: plazo para que abra el WSS tras el "OK". Un TicTac antiguo no
// escucha en TCP 12543 y rechaza al instante; el plazo cubre un firewall que
// descarte la conexión en silencio.
const WSS_OPEN_TIMEOUT_MS = 2500;
const WSS_RECONNECT_MS = 2000;
// En modo antiguo se sigue probando el WSS: si el TicTac nuevo no respondió a
// tiempo al conectar (o aún no lo había levantado), se pasa a él al abrir.
const WSS_REINTENTO_ANTIGUO_MS = 10_000;
// "Test de transmisión" del TicTac envía 100 vueltas falsas de 0,001–0,1 s
// al carril 1. Ninguna vuelta real de slot baja de esto.
const MIN_WSS_LAP_MS = 500;
const LAST_MINUTE_MS = 60_000;
const LAST_30S_MS = 30_000;
// Sin cruces durante este tiempo, los avisos de tiempo se retienen: puede
// ser una pausa que el reloj aún no detecta (PAUSA_SIN_VUELTAS_MS).
const AVISOS_SILENCIO_MS = 12_000;
// TicTac nuevo: un RIVALS_UPDATE que no va seguido de LAP ni CONFIG en este
// plazo es el cierre de la manga (los emparejados llegan en el mismo ms).
const FIN_MANGA_ESPERA_MS = 500;
// …pero no antes de este tiempo desde el CONFIG (ninguna manga dura menos).
const FIN_MANGA_MIN_MS = 30_000;
// Con el TicTac nuevo el fin lo marca el TicTac; el reloj solo lo da por
// acabado si ese cierre no llega en este margen. Amplio: una pausa que el
// reloj no detecte (silencio corto) retrasa el cierre real del TicTac.
const FIN_RESPALDO_MS = 60_000;

// ── Parsers puros (testables sin red) ─────────────────────────────────────

/**
 * Parsea el payload de discovery del Gestor Tic Tac Slot.
 *
 * Formato real (capturado): `"OK <n1>;#<id1><n2>;#<id2>..."` — entries
 * `<nombre>;#<id>` concatenadas SIN separador, y el id es de EXACTAMENTE
 * 3 dígitos. Ej.: `OK 6;#0015;#0024;#0033;#0042;#0051;#006` son 6 pilotos
 * de nombre "6","5","4","3","2","1" con ids 001..006.
 *
 * Es imprescindible fijar el id a `\d{3}`: si el nombre del piloto
 * siguiente es numérico (aquí lo son), un `\d+` codicioso se comería esa
 * cifra y desalinearía toda la lista.
 *
 * A veces el Gestor responde sin ids: `"OK piloto1;piloto3;piloto4;"`
 * (capturado). Entonces los ids se numeran por orden.
 */
export function parseDiscoveryResponse(payload: string): Participant[] {
  if (!payload.startsWith('OK ')) return [];
  const body = payload.slice(3);
  const re = /([^]+?);#(\d{3})/g;
  const out: Participant[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    out.push({ id: `#${m[2]}`, name: m[1]!.trim() });
  }
  if (out.length > 0) return out;
  return body.split(';')
    .map(n => n.trim())
    .filter(n => n.length > 0)
    .map((name, i) => ({ id: `#${String(i + 1).padStart(3, '0')}`, name }));
}

export interface InfolapStatePacket {
  sequence: number;        // pos 0-3
  lane: number;            // pos 4
  driverName: string;      // pos 5-29 (trimmed)
  lastLapMs: number | null;
  /** "F" en el byte 37: mejor vuelta personal de la carrera. */
  mejorPersonal: boolean;
  /** Posición oficial del TicTac al cruzar (bytes 40-42); null si no la trae. */
  posicion: number | null;
  /** "1" en el byte 44: cruce de salida (su campo de tiempo no es una vuelta). */
  esSalida: boolean;
  laneCode: number;        // pos 45-47
}

/**
 * Paquete de estado de 52 bytes (descifrado con una simulación real del
 * TicTac antiguo cruzada con su pantalla):
 *   0-3 secuencia · 4 carril · 5-29 nombre · 30-36 tiempo (infolapDecode)
 *   37 "F" = mejor vuelta personal de la carrera
 *   38 / 39 mi vuelta frente a la última del de delante / del de detrás:
 *      "V" más rápida, "R" más lenta, "A" no hay nadie (líder / último)
 *   40-42 posición al cruzar ("000" o espacios = sin dato)
 *   44 "1" = cruce de salida, "X" = resto · 45-47 código de carril
 */
export function parseStatePacket(buf: Uint8Array): InfolapStatePacket | null {
  if (buf.length !== 52) return null;
  // Campos por posición de BYTE: el nombre puede llevar UTF-8 de varios
  // bytes, así que se decodifica aparte. Ocupa 20 bytes, pero uno más largo
  // invade los espacios de detrás («SLOTMANIA PALMARES GT»).
  const s = Buffer.from(buf).toString('latin1');
  const sequence = parseInt(s.slice(0, 4), 10);
  const lane = parseInt(s.slice(4, 5), 10);
  const driverName = decodificarTextoTicTac(buf.subarray(5, 30)).replace(/\0/g, '').trimEnd();
  const timeField = s.slice(30, 37);
  const lastLapMs = decodeLapField(timeField);
  const posicion = parseInt(s.slice(40, 43), 10);
  const laneCode = parseInt(s.slice(45, 48), 10);
  if (Number.isNaN(sequence) || Number.isNaN(lane) || Number.isNaN(laneCode)) {
    return null;
  }
  return {
    sequence, lane, driverName, lastLapMs,
    mejorPersonal: s[37] === 'F',
    posicion: posicion > 0 ? posicion : null,
    esSalida: s[44] === '1',
    laneCode,
  };
}

// ── Fuente ────────────────────────────────────────────────────────────────

interface UdpSocket {
  bind: (port: number, cb?: (err?: unknown) => void) => void;
  setBroadcast: (flag: boolean) => void;
  send: (
    buf: Buffer, offset: number, length: number,
    port: number, host: string, cb?: (err?: Error) => void
  ) => void;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  close: (cb?: () => void) => void;
}

export interface InfolapOptions {
  /**
   * Si se proporciona, salta los broadcasts y manda UNICAST al host indicado.
   * Útil en iOS sin multicast entitlement (los broadcasts UDP fallan
   * silenciosamente). El usuario teclea la IP del PC manualmente.
   */
  manualHost?: string;
}

export class InfolapSource implements DataSource {
  readonly kind = 'infolap' as const;

  private opts: InfolapOptions;
  private socket: UdpSocket | null = null;
  private probeTimer: ReturnType<typeof setInterval> | null = null;
  private selectedLane: number | null = null;
  /** Probes a enviar cada PROBE_INTERVAL_MS. Empieza con un único
   *  `InfoLap:Cxxx` (derivado de la IP local) y escala a los 254 si no
   *  hay respuesta. */
  private probePayloads: Buffer[] = BRUTE_FORCE_PROBES;
  /** Probe con NUESTRO id (un solo payload), para el barrido unicast. */
  private ownProbe: Buffer | null = null;
  /** Hosts de la subred local para el barrido unicast (funciona en iOS,
   *  donde el broadcast UDP está bloqueado sin entitlement multicast). */
  private subnetHosts: string[] = [];
  /** true mientras un barrido unicast por tandas está en curso. */
  private sweeping = false;
  /** true una vez resuelto el descubrimiento (para parar el barrido). */
  private discovered = false;
  /** IP del último servidor (recordada) para probarla primero en auto. */
  private cachedHost: string | null = null;
  /** Si arrancamos el barrido de subred. Con IP recordada esperamos a que
   *  esa falle (evita disparar el anti-escaneo de iOS en el caso normal). */
  private sweepEnabled = false;
  /** IP desde la que respondió el servidor en esta sesión (para recordarla). */
  private serverHost: string | null = null;
  /** WSS del TicTac nuevo (null = protocolo UDP antiguo o reconectando). */
  private wsConn: InfolapWsConnection | null = null;
  /** true si el servidor habla el protocolo nuevo (WSS + JSON). */
  private wssMode = false;
  private wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** false tras disconnect(): no reconectar ni procesar nada más. */
  private active = false;
  /** TicTac antiguo: vigila que sigan llegando paquetes y, si no, vuelve a
   *  sondear (ver `vigiaUdp`). Se crea al resolver el descubrimiento. */
  private vigiaUdp: VigiaUdp | null = null;
  /** Deja de vigilar la red (ver `vigiaRed`). */
  private pararVigiaRed: (() => void) | null = null;
  /** Ya llegó algún CONFIG (inicio de manga) en esta sesión. */
  private configSeen = false;
  /** Huella (`claveConfig`) del último CONFIG, para detectar duplicados y
   *  reinicios de carrera. */
  private lastConfigKey: string | null = null;
  /** Hubo vueltas cronometradas de carrera (`isRace`) desde el último CONFIG. */
  private raceLapsSinceConfig = false;
  /** Duración de manga configurada en la app (el TicTac no la manda). */
  private mangaDurationMs: number | null = null;
  /** Reloj de la manga en curso: arranque, pausas y tiempo restante. */
  private reloj = new RelojManga();
  /** TicTac antiguo: al conectar los carriles ya traían vueltas → la manga
   *  estaba empezada y no sabemos cuándo empezó. El reloj espera a la
   *  siguiente (cambio de pilotos en los carriles). */
  private relojEnEspera = false;
  private mangaTimer: ReturnType<typeof setInterval> | null = null;
  private firedHalf = false;
  private firedLastMinute = false;
  private firedLast30s = false;
  private firedEnd = false;
  // ── Mangas según el propio TicTac nuevo ──
  /** Date.now() del último CONFIG (el reloj arranca `startDelayMs` después). */
  private configAt: number | null = null;
  /** Lo que tardó el TicTac en cerrar cada manga desde su CONFIG. */
  private mangaMedidasMs: number[] = [];
  /** Duración deducida de esas medidas (null = aún ninguna). */
  private learnedDurationMs: number | null = null;
  /** Semáforo: del CONFIG a que empieza a correr el tiempo. */
  private startDelayMs = 0;
  /** El TicTac ya cerró la manga en curso. */
  private mangaEnded = false;
  /** El reloj de respaldo dio la manga por acabada antes que el TicTac. */
  private finPorRespaldo = false;
  /** La manga empezó con la salida, sin CONFIG (la primera manga del
   *  TicTac nuevo no lo trae). */
  private salidaSinConfig = false;
  /** Hubo cruces de carrera (también salidas) desde el último CONFIG. */
  private crossingsSinceConfig = false;
  /** RIVALS_UPDATE pendiente de saber si va suelto (= fin de manga). */
  private finTimer: ReturnType<typeof setTimeout> | null = null;
  /** Cambio de posición retenido hasta saber si el RIVALS_UPDATE era el
   *  cierre (entonces la posición va en el aviso de fin). */
  private pendingPosChange: { from: number; to: number } | null = null;
  /** Vimos empezar la carrera (CONFIG con la clasificación a cero): el nº
   *  de manga es seguro y sabemos cuál es la última. */
  private mangaNumFiable = false;
  private totalMangas: number | null = null;
  /** Acumulado de toda la carrera por piloto (nombre normalizado). */
  private pilotStats = new Map<string, PilotStats>();
  /** Tiempo acumulado tras cada vuelta, por piloto (nombre normalizado):
   *  base de la clasificación local del TicTac antiguo. */
  private pilotCumMs = new Map<string, number[]>();
  /** Seguimiento de rivales: acumulado por carril (solo mangas terminadas) y
   *  lista de seguidos, ambos locales del móvil. */
  private tracker = new LaneTracker();
  private trackedNames: string[] = [];
  private trackingListeners: (() => void)[] = [];
  private trackerSavedAt = 0;
  /** Última clasificación oficial recibida (RIVALS_UPDATE). */
  private lastRivals: InfolapRival[] = [];
  /** TicTac antiguo: posición de mi piloto en su último cruce, según el
   *  TicTac. Manda sobre la de `clasificacionLocal`. */
  private posicionOficial: number | null = null;
  /** TicTac antiguo: mi piloto ha dejado su carril (otro nombre en él) y aún
   *  no ha aparecido en ninguno. El antiguo no manda quién corre cada manga:
   *  se sigue al piloto por el nombre de los paquetes. */
  private descansaAntiguo = false;
  private snapshotListeners: ((s: RaceStatsSnapshot) => void)[] = [];
  private sessionStartedAt = new Date();
  private stateListeners: ((s: LiveState) => void)[] = [];
  private eventListeners: ((e: SourceEvent) => void)[] = [];
  private currentState: LiveState = emptyLiveState();

  /** lane → último tiempo visto (para detectar cuándo cambia). */
  private laneLastMs = new Map<number, number | null>();
  /** lane → última secuencia procesada. Sirve para deduplicar paquetes
   *  (el Gestor reenvía cada estado N veces — opción "Reenviar paquetes
   *  de datos") y para contar vueltas con tiempo idéntico (cada vuelta
   *  nueva trae seq nuevo aunque el ms no cambie). */
  private laneLastSeq = new Map<number, number>();
  /** lane → contador de vueltas que hemos visto cambiar. */
  private laneLapCount = new Map<number, number>();
  /** lane → nombre del piloto (de los paquetes de estado). */
  private laneName = new Map<number, string>();
  /** lane → suma de todos los tiempos de vuelta vistos (para la media). */
  private laneSumMs = new Map<number, number>();
  /** lane → wall-clock ms del último cruce contado (vuelta o salida). Sirve
   *  para descartar retransmisiones tardías que llegan con sequence distinto
   *  (el Gestor reenvía cada paquete N veces según su ajuste) y para medir
   *  lo parado en una pausa. */
  private laneLastIngestAt = new Map<number, number>();
  /** participantes resueltos en el discovery, en orden. */
  private participants: Participant[] = [];

  /** Carril del rival que se está siguiendo, o null. */
  private rivalLane: number | null = null;
  /** Nombres del piloto propio y del rival. El carril real se resuelve
   *  emparejando estos nombres con el `driverName` de los paquetes —
   *  el orden de la lista de discovery NO coincide con el nº de carril. */
  private selectedName: string | null = null;
  private rivalSelectedName: string | null = null;
  /** Nº de manga, incrementado en cada rotación de carriles detectada. */
  private mangaCount = 1;

  constructor(opts: InfolapOptions = {}) {
    this.opts = opts;
  }

  async connect(): Promise<RaceInfo> {
    console.log('[Infolap] connect() start');
    this.discovered = false;
    this.sweeping = false;
    this.active = true;
    this.wssMode = false;
    this.configSeen = false;
    this.lastConfigKey = null;
    this.raceLapsSinceConfig = false;
    this.reloj.reiniciar();
    this.relojEnEspera = false;
    this.resetMangasTicTac();
    this.pilotStats.clear();
    this.pilotCumMs.clear();
    this.lastRivals = [];
    this.posicionOficial = null;
    this.sessionStartedAt = new Date();
    void this.restoreTracking();
    // Reloj de manga (tiempo restante y avisos): con los dos protocolos.
    if (!this.mangaTimer) {
      this.mangaTimer = setInterval(() => {
        this.tickManga();
        this.vigilarUdp();
      }, 1000);
    }
    try {
      const min = await loadMangaDurationMin();
      this.mangaDurationMs = min > 0 ? min * 60_000 : null;
    } catch { /* sin duración */ }

    // Detectar la IP local del dispositivo para el probe único inicial.
    // Si no responde, el escalado de abajo pasa al barrido completo.
    try {
      const ip = await Network.getIpAddressAsync();
      // 169.254.x.x es link-local (p. ej. el iPhone conectado por cable al
      // Mac), no la WiFi: su último octeto daría un ID de probe que el TicTac
      // no reconoce. La tratamos como IP desconocida.
      const lastOctet = ip.startsWith('169.254.')
        ? NaN
        : parseInt(ip.split('.').pop() ?? '', 10);
      if (Number.isFinite(lastOctet) && lastOctet >= 1 && lastOctet <= 254) {
        this.ownProbe = buildProbe(lastOctet);
        this.probePayloads = [this.ownProbe];
        // Hosts de la subred para el barrido unicast (todas menos la nuestra),
        // en orden PRIORIZADO: primero los rangos donde suele estar un servidor
        // (bajos 1-60 y el tramo 100-150) para encontrarlo pronto, luego el resto.
        const subnet = ip.split('.').slice(0, 3).join('.');
        if (/^(192\.168|10\.|172\.(1[6-9]|2[0-9]|3[01]))\./.test(ip)) {
          const priority = (n: number) => (n <= 60 ? 0 : (n >= 100 && n <= 150) ? 1 : 2);
          const octets: number[] = [];
          for (let i = 1; i <= 254; i++) if (i !== lastOctet) octets.push(i);
          octets.sort((a, b) => priority(a) - priority(b) || a - b);
          this.subnetHosts = octets.map(i => `${subnet}.${i}`);
        }
        console.log('[Infolap] local IP', ip, '→ probe ID C' + String(lastOctet).padStart(3, '0'),
          '· unicast sweep', this.subnetHosts.length, 'hosts');
      } else {
        console.log('[Infolap] could not parse last octet from IP', ip, '→ barrido');
      }
    } catch (e) {
      console.log('[Infolap] getIpAddressAsync failed → barrido:', e);
    }

    // Auto: cargar la IP del último servidor para probarla primero (sortea el
    // bloqueo de escaneo de iOS — un único unicast a un host conocido sí pasa).
    if (!this.opts.manualHost) {
      try {
        this.cachedHost = await AsyncStorage.getItem(LAST_HOST_KEY);
        if (this.cachedHost) console.log('[Infolap] cached host →', this.cachedHost);
      } catch { /* ignore */ }
    }
    // Sin IP recordada barremos desde el principio; con IP recordada esperamos
    // a que esa falle antes de barrer (para no disparar el anti-escaneo iOS).
    this.sweepEnabled = !this.cachedHost;

    return new Promise<RaceInfo>((resolve, reject) => {
      let resolved = false;
      let stateTimer: ReturnType<typeof setTimeout> | null = null;

      // Si la IP recordada no respondió a tiempo, habilitamos el barrido de
      // subred (caso: servidor en otra IP, o primera vez sin caché).
      const escalate = setTimeout(() => {
        if (!resolved && !this.sweepEnabled) {
          console.log('[Infolap] IP recordada sin respuesta → habilitando barrido');
          this.sweepEnabled = true;
          this.sendProbe();
        }
      }, PROBE_ESCALATE_MS);
      // reusePort: si queda un socket anterior sin soltar el 12543 (reintento
      // rápido), el bind no falla con "address in use".
      const sock = (dgram as unknown as {
        createSocket: (o: { type: string; reusePort?: boolean }) => UdpSocket;
      }).createSocket({ type: 'udp4', reusePort: true });
      this.socket = sock;

      const timeout = setTimeout(() => {
        if (!resolved) {
          console.log('[Infolap] discovery TIMEOUT after', PROBE_TIMEOUT_MS, 'ms');
          clearTimeout(escalate);
          if (stateTimer) clearTimeout(stateTimer);
          this.disconnect();
          reject(new Error('infolap-discovery-timeout'));
        }
      }, PROBE_TIMEOUT_MS);

      sock.on('error', (err) => {
        console.log('[Infolap] socket error:', err);
        if (!resolved) {
          clearTimeout(timeout);
          clearTimeout(escalate);
          if (stateTimer) clearTimeout(stateTimer);
          this.disconnect();
          reject(err as Error);
        }
      });

      // Resuelve el descubrimiento (por "OK" o por estado) una sola vez.
      const settle = (participants: Participant[]) => {
        if (resolved) return;
        resolved = true;
        this.discovered = true;
        clearTimeout(timeout);
        clearTimeout(escalate);
        if (stateTimer) { clearTimeout(stateTimer); stateTimer = null; }
        // El protocolo no requiere más probes tras el discovery: el Gestor
        // empuja los paquetes de estado solo. Paramos de sondear.
        if (this.probeTimer) { clearInterval(this.probeTimer); this.probeTimer = null; }
        // Recordar la IP del servidor para la próxima conexión automática.
        if (this.serverHost) {
          void AsyncStorage.setItem(LAST_HOST_KEY, this.serverHost).catch(() => {});
        }
        this.participants = participants;
        // Desde aquí se vigila la conexión: el TicTac antiguo deja de mandar
        // si nos pierde, y el WiFi puede volver con el WSS esperando reintento.
        this.vigiaUdp = new VigiaUdp(Date.now());
        this.pararVigiaRed?.();
        this.pararVigiaRed = vigilarRed(m => this.redDeVuelta(m));
        // TicTac nuevo: el estado va por WSS. Esperamos a saber si abre para
        // publicar las capacidades correctas (posición/gaps).
        const host = this.serverHost;
        if (host) this.openWss(host, () => resolve(this.buildRaceInfo()));
        else resolve(this.buildRaceInfo());
      };

      sock.on('message', (msg, rinfo) => {
        const buf = msg as Uint8Array;
        console.log('[Infolap] msg len=', buf.length, 'from', rinfo);
        const addr = (rinfo as { address?: string } | undefined)?.address;
        if (addr) this.serverHost = addr;
        if (this.vigiaUdp?.recibido(Date.now()) && !this.wssMode) {
          console.log('[Infolap] UDP: vuelven a llegar paquetes');
          this.emitEvent({ type: 'connection-restored' });
        }
        // Distinguimos discovery response ("OK …") vs state packet (52 bytes).
        if (buf.length >= 3 && buf[0] === 0x4f && buf[1] === 0x4b && buf[2] === 0x20) {
          const text = decodificarTextoTicTac(buf);
          console.log('[Infolap] discovery payload:', text);
          const participants = parseDiscoveryResponse(text);
          console.log('[Infolap] parsed', participants.length, 'participants');
          if (participants.length > 0) settle(participants);
          return;
        }
        // Con el protocolo nuevo el estado llega por WSS; ignoramos UDP para no
        // contar dos veces si un servidor mandase ambos.
        if (buf.length === 52 && !this.wssMode) {
          const pkt = parseStatePacket(buf);
          if (pkt) this.ingestPacket(pkt);
          // Fallback (iOS): si el "OK" se pierde pero el servidor ya nos
          // empuja estado con nombres, resolvemos con esos participantes tras
          // recolectar un poco (los carriles ciclan ~830 ms cada uno).
          if (!resolved && this.laneName.size > 0 && !stateTimer) {
            stateTimer = setTimeout(() => {
              stateTimer = null;
              if (resolved || this.laneName.size === 0) return;
              const participants = [...this.laneName.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([lane, name]) => ({ id: `#${String(lane).padStart(3, '0')}`, name }));
              console.log('[Infolap] resolved from state packets:', participants.length);
              settle(participants);
            }, STATE_RESOLVE_MS);
          }
        }
      });

      // react-native-udp llama a este callback TAMBIÉN cuando el bind falla
      // (con el error como argumento, y luego emite 'error'). Sin esta guarda,
      // setBroadcast lanzaba EBADF sobre un socket sin bindear y la app se
      // cerraba. El fallo lo gestiona el handler de 'error' de arriba.
      sock.bind(CLIENT_PORT, (err?: unknown) => {
        if (err) {
          console.log('[Infolap] bind falló en :', CLIENT_PORT, err);
          return;
        }
        console.log('[Infolap] bound on :', CLIENT_PORT);
        try {
          sock.setBroadcast(true);
        } catch (e) {
          console.log('[Infolap] setBroadcast falló:', e);
        }
        this.sendProbe();
        this.probeTimer = setInterval(() => this.sendProbe(), PROBE_INTERVAL_MS);
      });
    });
  }

  disconnect(): void {
    // Guardar lo corrido antes de soltar los listeners (histórico).
    if (this.active) this.emitSnapshot();
    if (this.active) void saveTracker(this.tracker);
    this.active = false;
    this.pararVigiaRed?.();
    this.pararVigiaRed = null;
    this.vigiaUdp = null;
    this.sweeping = false;
    if (this.mangaTimer) {
      clearInterval(this.mangaTimer);
      this.mangaTimer = null;
    }
    if (this.wsReconnectTimer) {
      clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.wsConn) {
      this.wsConn.close();
      this.wsConn = null;
    }
    if (this.probeTimer) {
      clearInterval(this.probeTimer);
      this.probeTimer = null;
    }
    if (this.socket) {
      try { this.socket.close(); } catch { /* ignore */ }
      this.socket = null;
    }
    this.stateListeners = [];
    this.eventListeners = [];
    this.snapshotListeners = [];
    this.trackingListeners = [];
    this.pilotStats.clear();
    this.pilotCumMs.clear();
    this.lastRivals = [];
    this.posicionOficial = null;
    this.descansaAntiguo = false;
    this.lastConfigKey = null;
    this.raceLapsSinceConfig = false;
    this.reloj.reiniciar();
    this.relojEnEspera = false;
    this.resetMangasTicTac();
    this.laneLastMs.clear();
    this.laneLastSeq.clear();
    this.laneLapCount.clear();
    this.laneName.clear();
    this.laneSumMs.clear();
    this.laneLastIngestAt.clear();
    this.rivalLane = null;
    this.selectedName = null;
    this.rivalSelectedName = null;
    this.mangaCount = 1;
  }

  selectParticipant(id: string): void {
    // El nº de carril NO se corresponde con la posición del piloto en la
    // lista de discovery. Resolvemos el carril real emparejando el nombre
    // del piloto con el `driverName` de los paquetes de estado (puede que
    // aún no haya llegado ninguno → se resuelve luego en ingestPacket).
    const p = this.participants.find(x => x.id === id);
    this.selectedName = p?.name ?? null;
    this.selectedLane = this.laneForName(this.selectedName);
    this.posicionOficial = null;
    this.descansaAntiguo = false;
    // Al cambiar de piloto propio dejamos de seguir al rival anterior.
    this.rivalLane = null;
    this.rivalSelectedName = null;
    const lane = this.selectedLane;
    this.currentState = {
      ...emptyLiveState(),
      // Con la manga ya empezada (CONFIG visto) sin mi piloto → descansa.
      status: this.configSeen && lane == null ? 'resting' : 'my-turn',
      myLane: lane,
      selfName: this.selectedName,
      lapCount: lane != null ? this.laneLapCount.get(lane) ?? 0 : 0,
      lastLapMs: lane != null ? this.laneLastMs.get(lane) ?? null : null,
      bestLapMs: null,
      avgLapMs: lane != null ? this.laneAvgMs(lane) : null,
      currentMangaNum: this.configSeen ? this.mangaCount : null,
      remainingMs: this.remainingMsNow(),
      totalParticipants: this.participants.length,
      totalMangas: this.totalMangas,
      detectedMangaMs: this.learnedDurationMs,
      // El protocolo no depende del piloto: se conserva.
      protocoloTicTac: this.currentState.protocoloTicTac,
    };
    this.refreshDerived();
    this.emitState();
  }

  /** Seguir (o dejar de seguir) a otro piloto para los avisos de gap. */
  setRival(id: string | null): void {
    if (id == null) {
      this.rivalLane = null;
      this.rivalSelectedName = null;
    } else {
      const p = this.participants.find(x => x.id === id);
      this.rivalSelectedName = p?.name ?? null;
      this.rivalLane = this.laneForName(this.rivalSelectedName);
    }
    this.applyRivalToState();
    this.emitState();
  }

  /** Normaliza un nombre para emparejar discovery vs paquetes. */
  private norm(s: string): string {
    return s.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  /** Longitud mínima del nombre corto para aceptar una coincidencia por
   *  prefijo. El paquete recorta el nombre, así que un prefijo solo es
   *  fiable si el corto está cerca de esa longitud (fue truncado). Por debajo
   *  exigimos coincidencia EXACTA — si no, "1" emparejaría con "10" y "Juan"
   *  con "Juan Pérez", siguiendo al coche equivocado. */
  private static readonly PREFIX_MIN = 18;

  /** ¿Dos nombres se refieren al mismo piloto? Exacto, o prefijo solo cuando
   *  el nombre corto pudo haber sido truncado a ~20 chars. */
  private nameMatches(a: string, b: string): boolean {
    const x = this.norm(a), y = this.norm(b);
    if (!x || !y) return false;
    if (x === y) return true;
    const [short, long] = x.length <= y.length ? [x, y] : [y, x];
    return long.startsWith(short) && short.length >= InfolapSource.PREFIX_MIN;
  }

  /** Busca el carril cuyo `driverName` coincide con `name`. */
  private laneForName(name: string | null): number | null {
    if (!name) return null;
    const target = this.norm(name);
    if (!target) return null;
    // Primero coincidencia exacta (evita que "1" empareje con "10").
    for (const [lane, dn] of this.laneName) {
      if (this.norm(dn) === target) return lane;
    }
    // Luego por prefijo, pero SOLO si el nombre corto pudo ser un truncado
    // (mismo criterio que nameMatches) para no emparejar nombres cortos
    // parecidos ("1" con "10", "Juan" con "Juan Pérez").
    for (const [lane, dn] of this.laneName) {
      const n = this.norm(dn);
      if (!n) continue;
      const [short, long] = n.length <= target.length ? [n, target] : [target, n];
      if (long.startsWith(short) && short.length >= InfolapSource.PREFIX_MIN) return lane;
    }
    return null;
  }

  /** Rotación de carriles (nueva manga): mi piloto ha aparecido en otro
   *  carril, lo que significa que todos los pilotos han rotado. Reseteamos
   *  los contadores de todos los carriles y seguimos a mi piloto y al
   *  rival a sus nuevos carriles. */
  private handleLaneRotation(newLane: number): void {
    if (!this.wssMode) this.nuevaMangaAntiguo();
    this.mangaCount += 1;
    this.laneLapCount.clear();
    this.laneSumMs.clear();
    // laneLastSeq NO se borra: el TicTac antiguo sigue repitiendo la última
    // vuelta de la manga anterior y no debe contar como la primera de esta.
    this.laneLastMs.clear();
    this.laneLastIngestAt.clear();
    this.selectedLane = newLane;
    this.descansaAntiguo = false;
    // El carril del rival se re-resolverá cuando llegue su paquete.
    this.rivalLane = this.laneForName(this.rivalSelectedName);
    this.currentState = {
      ...this.currentState,
      // Vuelve a correr (también tras descansar con el TicTac antiguo).
      status: 'my-turn',
      myLane: newLane,
      lapCount: 0,
      lastLapMs: null,
      bestLapMs: null,
      avgLapMs: null,
    };
    this.applyRivalToState();
    this.emitEvent({ type: 'manga-changed', newMangaNum: this.mangaCount, newLane });
    this.emitState();
  }

  /** TicTac antiguo: otro piloto ocupa mi carril → mi piloto descansa. Se
   *  deja de seguir el carril para no cantar las vueltas del que entra; al
   *  reaparecer su nombre en cualquier carril (también el mismo) vuelve con
   *  `handleLaneRotation`. En una rotación normal también pasa por aquí un
   *  instante, si llega antes el carril viejo que el nuevo. */
  private pasarADescansoAntiguo(): void {
    this.descansaAntiguo = true;
    this.selectedLane = null;
    this.posicionOficial = null;
    this.currentState = {
      ...this.currentState,
      status: 'resting',
      myLane: null,
      lapCount: 0,
      lastLapMs: null,
      bestLapMs: null,
      avgLapMs: null,
    };
    this.applyRivalToState();
    this.refreshDerived();
    this.emitState();
  }

  /** Re-resuelve carril propio/rival cuando llega un paquete nuevo y
   *  todavía no se conocía el carril de alguno de ellos. */
  private resolveLanes(): void {
    let changed = false;
    // Descansando (TicTac antiguo), la vuelta la marca su paquete.
    if (this.selectedLane == null && this.selectedName && !this.descansaAntiguo) {
      const lane = this.laneForName(this.selectedName);
      if (lane != null) {
        this.selectedLane = lane;
        this.currentState = {
          ...this.currentState,
          myLane: lane,
          lapCount: this.laneLapCount.get(lane) ?? 0,
          lastLapMs: this.laneLastMs.get(lane) ?? null,
        };
        changed = true;
      }
    }
    if (this.rivalLane == null && this.rivalSelectedName) {
      const lane = this.laneForName(this.rivalSelectedName);
      if (lane != null) { this.rivalLane = lane; changed = true; }
    }
    if (changed) {
      this.applyRivalToState();
      this.emitState();
    }
  }

  /** Media de los tiempos de vuelta vistos para un carril, o null. */
  private laneAvgMs(lane: number): number | null {
    const count = this.laneLapCount.get(lane) ?? 0;
    const sum = this.laneSumMs.get(lane) ?? 0;
    return count > 0 ? sum / count : null;
  }

  /** Recalcula los campos del rival en `currentState` (sin emitir). */
  private applyRivalToState(): void {
    const myLane = this.selectedLane;
    const rLane = this.rivalLane;
    if (myLane == null || rLane == null) {
      this.currentState = {
        ...this.currentState,
        rivalName: null, rivalGapMs: null, rivalLapCount: null,
      };
      return;
    }
    const myCount = this.laneLapCount.get(myLane) ?? 0;
    const rivalCount = this.laneLapCount.get(rLane) ?? 0;
    // Ritmo de referencia para traducir vueltas a tiempo: media de las
    // medias disponibles; si aún no hay media, el último tiempo visto.
    const paces = [this.laneAvgMs(myLane), this.laneAvgMs(rLane)]
      .filter((p): p is number => p != null);
    const pace: number | null = paces.length
      ? paces.reduce((a, b) => a + b, 0) / paces.length
      : (this.laneLastMs.get(myLane) ?? this.laneLastMs.get(rLane) ?? null);
    const gapMs = pace != null ? (myCount - rivalCount) * pace : null;
    const rivalName = this.laneName.get(rLane)
      ?? this.rivalSelectedName ?? `Carril ${rLane}`;
    this.currentState = {
      ...this.currentState,
      rivalName,
      rivalGapMs: gapMs,
      rivalLapCount: rivalCount,
    };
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

  onRaceStatsSnapshot(cb: (snapshot: RaceStatsSnapshot) => void): () => void {
    // El dossier se construye en cliente y se emite al acabar cada manga y al
    // desconectar (mismo raceId → se actualiza).
    this.snapshotListeners.push(cb);
    return () => {
      this.snapshotListeners = this.snapshotListeners.filter(l => l !== cb);
    };
  }

  setMangaDurationMs(ms: number | null): void {
    this.mangaDurationMs = ms != null && ms > 0 ? ms : null;
    // Sin avisos de golpe por umbrales que ya han pasado.
    this.armMangaFlags();
    this.tickManga(true);
  }

  // ── Internals ───────────────────────────────────────────────────────────

  private sendProbe(): void {
    const sock = this.socket;
    if (!sock) {
      console.log('[Infolap] sendProbe: no socket');
      return;
    }
    // Cada envío protegido: en iOS un send a una dirección de broadcast puede
    // lanzar (EACCES/EHOSTUNREACH) y, sin proteger, abortaría el resto —
    // incluido el barrido unicast, que es justo lo que funciona en iOS.
    const send = (payload: Buffer, host: string) => {
      try { sock.send(payload, 0, payload.length, SERVER_PORT, host); }
      catch { /* host concreto falla: seguimos con los demás */ }
    };

    // Manual: unicast directo al host indicado (un solo probe basta).
    if (this.opts.manualHost) {
      const payloads = this.ownProbe ? [this.ownProbe] : this.probePayloads;
      for (const payload of payloads) send(payload, this.opts.manualHost);
      return;
    }

    const broadcastAddrs = ['255.255.255.255', '192.168.10.255', '192.168.1.255', '192.168.0.255', '192.168.115.255'];
    const probe = this.ownProbe;
    if (probe) {
      // PRIMERO la IP recordada (un único unicast a un host conocido — esto sí
      // pasa el filtro anti-escaneo de iOS y resuelve al instante si el
      // servidor sigue ahí).
      if (this.cachedHost) send(probe, this.cachedHost);
      // Broadcast SOLO en Android (en iOS está bloqueado sin entitlement
      // multicast). Resuelve al instante en Android.
      if (Platform.OS === 'android') {
        for (const host of broadcastAddrs) send(probe, host);
      }
      // El barrido de subred solo cuando está habilitado (sin caché desde el
      // principio; con caché, tras 2,5 s sin respuesta). Evita disparar el
      // anti-escaneo de iOS en el caso normal (IP recordada).
      if (this.sweepEnabled) this.startUnicastSweep(probe);
      console.log('[Infolap] sendProbe →', this.cachedHost ? `cached ${this.cachedHost} ` : '',
        this.sweepEnabled ? `sweep ${this.subnetHosts.length}` : '(sin barrido)',
        Platform.OS === 'android' ? '+ broadcast' : '');
    } else {
      // Sin IP local detectada: todos los IDs a la IP recordada (un único
      // host, pasa el anti-escaneo de iOS) y por broadcast (fallback antiguo).
      if (this.cachedHost) {
        for (const payload of this.probePayloads) send(payload, this.cachedHost);
      }
      for (const host of broadcastAddrs) {
        for (const payload of this.probePayloads) send(payload, host);
      }
      console.log('[Infolap] sendProbe → broadcast brute-force (sin IP local)');
    }
  }

  // Barrido unicast por tandas: envía `probe` a cada host de la subred en
  // grupos pequeños con pausas, para no saturar el socket UDP (en iOS la
  // ráfaga síncrona hace que se pierda la respuesta del servidor).
  private startUnicastSweep(probe: Buffer): void {
    if (this.sweeping || this.subnetHosts.length === 0) return;
    this.sweeping = true;
    const hosts = this.subnetHosts;
    // Suave: pocas por tanda con pausa amplia. En iOS, sondear deprisa muchas
    // IPs congestiona la pila (ARP a hosts inexistentes) y se pierde el "OK".
    const CHUNK = 3;
    const GAP_MS = 50;
    let i = 0;
    const step = () => {
      const sock = this.socket;
      if (!sock || this.discovered) { this.sweeping = false; return; }
      const end = Math.min(i + CHUNK, hosts.length);
      for (; i < end; i++) {
        try { sock.send(probe, 0, probe.length, SERVER_PORT, hosts[i]!); } catch { /* ignore */ }
      }
      if (i < hosts.length) setTimeout(step, GAP_MS);
      else this.sweeping = false;
    };
    step();
  }

  private buildRaceInfo(): RaceInfo {
    return {
      source: 'infolap',
      name: 'InfoLap',
      format: 'individual',
      // Clave de la estrategia de neumáticos (una por día de carrera).
      raceId: dayKey(this.sessionStartedAt),
      participants: this.participants,
      capabilities: INFOLAP_CAPABILITIES,
      // Se construye tras intentar el WSS: el protocolo con el que se empieza.
      // El de cada momento va en el estado (marcarProtocolo).
      protocoloTicTac: this.marcarProtocolo(),
    };
  }

  /** Publica en el estado el protocolo actual (y lo devuelve). */
  private marcarProtocolo(): 'antiguo' | 'nuevo' {
    const p = this.wssMode ? 'nuevo' : 'antiguo';
    if (this.currentState.protocoloTicTac !== p) {
      this.currentState = { ...this.currentState, protocoloTicTac: p };
      this.emitState();
    }
    return p;
  }

  /** Modo antiguo: vuelve a probar el WSS dentro de un rato. */
  private reintentarWssLuego(host: string): void {
    if (!this.active || this.wssMode || this.wsReconnectTimer) return;
    this.wsReconnectTimer = setTimeout(() => {
      this.wsReconnectTimer = null;
      if (this.active && !this.wssMode && !this.wsConn) this.openWss(host);
    }, WSS_REINTENTO_ANTIGUO_MS);
  }

  // ── Vigilancia de la conexión ──────────────────────────────────────────

  /** TicTac antiguo: sin paquetes un rato, se vuelve a sondear para que el
   *  TicTac nos registre otra vez (tras un corte de WiFi puede habernos
   *  olvidado). Si no contesta, se avisa de la caída. */
  private vigilarUdp(): void {
    const v = this.vigiaUdp;
    if (!v || !this.active || this.wssMode || !this.socket) return;
    const r = v.revisar(Date.now());
    if (r.sondear) {
      // Al volver al WiFi el móvil puede tener otra IP, y el TicTac solo
      // acepta el sondeo con el ID de la IP actual.
      if (r.primerSondeo) void this.releerIpLocal();
      this.volverASondear();
    }
    if (r.perdida) {
      console.log('[Infolap] UDP: sin paquetes ni respuesta al sondeo → conexión perdida');
      this.emitEvent({ type: 'connection-lost' });
    }
  }

  /** Sondeo al TicTac ya conocido (no hace falta barrer la subred). */
  private volverASondear(): void {
    const sock = this.socket;
    if (!sock) return;
    const host = this.opts.manualHost ?? this.serverHost ?? this.cachedHost;
    const payloads = this.ownProbe ? [this.ownProbe] : this.probePayloads;
    const send = (payload: Buffer, h: string) => {
      try { sock.send(payload, 0, payload.length, SERVER_PORT, h); } catch { /* ignore */ }
    };
    if (host) for (const p of payloads) send(p, host);
    // Por si el TicTac cambió de IP (en iOS el broadcast no sale).
    if (Platform.OS === 'android') for (const p of payloads) send(p, '255.255.255.255');
  }

  private async releerIpLocal(): Promise<void> {
    try {
      const ip = await Network.getIpAddressAsync();
      const octeto = ip.startsWith('169.254.') ? NaN : parseInt(ip.split('.').pop() ?? '', 10);
      if (!Number.isFinite(octeto) || octeto < 1 || octeto > 254) return;
      const probe = buildProbe(octeto);
      if (this.ownProbe && probe.equals(this.ownProbe)) return;
      console.log('[Infolap] IP local nueva', ip, '→ sondeo C' + String(octeto).padStart(3, '0'));
      this.ownProbe = probe;
      this.probePayloads = [probe];
      this.volverASondear();
    } catch { /* se sigue con el sondeo que había */ }
  }

  /** El WiFi volvió (o la app, a primer plano): reintentar ya. */
  private redDeVuelta(motivo: MotivoRed): void {
    if (!this.active) return;
    if (this.wssMode) {
      if (this.wsConn || !this.serverHost) return;
      console.log('[Infolap] red de vuelta (' + motivo + ') → reabriendo el WSS ya');
      if (this.wsReconnectTimer) { clearTimeout(this.wsReconnectTimer); this.wsReconnectTimer = null; }
      this.openWss(this.serverHost);
      return;
    }
    this.vigiaUdp?.forzarSondeo(Date.now());
  }

  // ── Protocolo nuevo (WSS) ───────────────────────────────────────────────

  /**
   * Abre el WSS del TicTac nuevo. `onReady` (solo el primer intento) se llama
   * una vez: al abrir, o al fallar/agotar el plazo (→ protocolo UDP antiguo).
   * Si una conexión ya establecida se cae, reintenta cada WSS_RECONNECT_MS.
   */
  private openWss(host: string, onReady?: () => void): void {
    if (!this.active) { onReady?.(); return; }
    let ready = onReady;
    const markReady = () => { const r = ready; ready = undefined; r?.(); };
    const url = `wss://${host}:${INFOLAP_WSS_PORT}/`;
    let opened = false;
    let openTimer: ReturnType<typeof setTimeout> | null = null;

    const conn = openInfolapWs(url, {
      onOpen: () => {
        opened = true;
        if (openTimer) clearTimeout(openTimer);
        const wasWss = this.wssMode;
        this.wssMode = true;
        console.log('[Infolap] WSS conectado', url, ready ? '' : '(tarde: se pasa al TicTac nuevo)');
        // También si se pasa al WSS con el UDP dado por perdido.
        const udpCaido = this.vigiaUdp?.recibido(Date.now()) ?? false;
        if (wasWss || udpCaido) this.emitEvent({ type: 'connection-restored' });
        this.marcarProtocolo();
        markReady();
      },
      onMessage: (data) => this.handleWsMessage(data),
      onClose: (reason) => {
        if (openTimer) clearTimeout(openTimer);
        if (this.wsConn === conn) this.wsConn = null;
        console.log('[Infolap] WSS cerrado:', reason);
        if (!this.active) return;
        if (!this.wssMode) {   // TicTac antiguo (o el nuevo aún sin WSS)
          markReady();
          this.reintentarWssLuego(host);
          return;
        }
        if (opened) this.emitEvent({ type: 'connection-lost' });
        this.wsReconnectTimer = setTimeout(() => {
          this.wsReconnectTimer = null;
          if (this.active && !this.wsConn) this.openWss(host);
        }, WSS_RECONNECT_MS);
      },
    });
    this.wsConn = conn;

    // Sin respuesta (un firewall que descarta en silencio): se sigue en UDP.
    // Cerrar a mano no avisa por onClose, así que el reintento va aquí también.
    openTimer = setTimeout(() => {
      if (opened || !this.active) return;
      if (ready) console.log('[Infolap] WSS sin respuesta → protocolo UDP antiguo');
      conn.close();
      if (this.wsConn === conn) this.wsConn = null;
      markReady();
      this.reintentarWssLuego(host);
    }, WSS_OPEN_TIMEOUT_MS);
  }

  private handleWsMessage(text: string): void {
    if (!this.active) return;
    const msg = parseWsMessage(text);
    if (!msg) {
      console.log('[Infolap] WSS mensaje no reconocido:', text.slice(0, 120));
      return;
    }
    // Un LAP o CONFIG detrás: el RIVALS_UPDATE anterior iba emparejado.
    if (msg.type !== 'RIVALS_UPDATE') this.rivalsEmparejado();
    switch (msg.type) {
      case 'LAP': this.ingestWsLap(msg); break;
      case 'CONFIG': this.ingestConfig(msg); break;
      case 'RIVALS_UPDATE':
        this.rivalsEmparejado();
        this.ingestRivals(msg, true);
        this.finTimer = setTimeout(() => {
          this.finTimer = null;
          this.rivalsSuelto();
        }, FIN_MANGA_ESPERA_MS);
        break;
    }
  }

  /** El último RIVALS_UPDATE era de una vuelta/manga: suelta su aviso. */
  private rivalsEmparejado(): void {
    if (this.finTimer) { clearTimeout(this.finTimer); this.finTimer = null; }
    const p = this.pendingPosChange;
    this.pendingPosChange = null;
    if (p && p.from !== p.to) this.emitEvent({ type: 'position-changed', ...p });
  }

  /** RIVALS_UPDATE sin nada detrás: el TicTac ha cerrado la manga (si la
   *  hay en marcha y lleva lo bastante para serlo). */
  private rivalsSuelto(): void {
    if (!this.active) return;
    const enMarcha = this.crossingsSinceConfig && !this.mangaEnded;
    const pronto = this.configAt != null && Date.now() - this.configAt < FIN_MANGA_MIN_MS;
    if (!enMarcha || pronto) { this.rivalsEmparejado(); return; }
    this.pendingPosChange = null;   // la posición va en el aviso de fin
    this.finalizarManga();
  }

  /** Cierre de manga del TicTac nuevo: aprende la duración, avisa con la
   *  posición final y, si era la última, da la carrera por terminada. */
  private finalizarManga(): void {
    const now = Date.now();
    this.mangaEnded = true;
    if (this.configAt != null) {
      // El TicTac alarga la manga lo que dure la pausa: no es duración.
      this.mangaMedidasMs.push(now - this.configAt - this.reloj.tiempoPausadoMs);
      const a = aprenderDuracion(this.mangaMedidasMs);
      if (a) {
        this.learnedDurationMs = a.duracionMs;
        this.startDelayMs = a.retardoMs;
      }
    }
    const raceOver = this.mangaNumFiable && this.totalMangas != null
      && this.mangaCount >= this.totalMangas;
    const yaAvisado = this.firedEnd;
    this.firedHalf = this.firedLastMinute = this.firedLast30s = this.firedEnd = true;
    this.currentState = {
      ...this.currentState,
      remainingMs: 0,
      estadoManga: 'terminada',
      detectedMangaMs: this.learnedDurationMs,
    };
    this.refreshDerived();
    this.emitState();
    // Antes de cambiar el estado: la voz solo habla en 'my-turn'. Si el
    // respaldo se adelantó, el cierre real se avisa igual (trae la posición).
    if (!yaAvisado || raceOver || this.finPorRespaldo) {
      this.emitEvent({
        type: 'race-finished',
        position: this.selectedLane != null ? this.currentState.position : null,
        raceOver,
      });
    }
    this.emitSnapshot();
    this.closeTrackedManga();
    if (raceOver) {
      this.currentState = { ...this.currentState, status: 'resting', isFinal: true };
      this.emitState();
    }
  }

  private resetMangasTicTac(): void {
    if (this.finTimer) { clearTimeout(this.finTimer); this.finTimer = null; }
    this.pendingPosChange = null;
    this.configAt = null;
    this.mangaMedidasMs = [];
    this.learnedDurationMs = null;
    this.startDelayMs = 0;
    this.mangaEnded = false;
    this.finPorRespaldo = false;
    this.salidaSinConfig = false;
    this.crossingsSinceConfig = false;
    this.mangaNumFiable = false;
    this.totalMangas = null;
  }

  private ingestWsLap(msg: InfolapLapMessage): void {
    if (msg.lapTimeMs != null && msg.lapTimeMs < MIN_WSS_LAP_MS) return;  // test de transmisión
    // Tanda libre (`isRace` false): se canta, pero no cuenta para la carrera.
    if (msg.isRace && msg.isFirstLap && this.configAt == null) this.iniciarMangaPorSalida();
    if (msg.isRace && msg.lapTimeMs != null) this.raceLapsSinceConfig = true;
    if (msg.isRace) this.crossingsSinceConfig = true;
    this.ingestPacket({
      sequence: msg.frame,
      lane: msg.laneId,
      driverName: msg.pilotName,
      lastLapMs: msg.lapTimeMs,
      mejorPersonal: msg.isFastLap,
      // La posición del TicTac nuevo va por applyStanding (con los gaps).
      posicion: null,
      esSalida: msg.isFirstLap,
      laneCode: msg.laneId,
    }, true, msg.isRace);
    if (msg.isRace && msg.laneId === this.selectedLane && msg.position != null) {
      this.applyStanding({
        position: msg.position,
        total: null,
        aheadName: msg.aheadName,
        aheadGapMs: msg.aheadGapMs,
        behindName: msg.behindName,
        behindGapMs: msg.behindGapMs,
      });
    }
  }

  /** La primera manga del TicTac nuevo llega sin CONFIG, aunque se conecte
   *  antes del GO (demo y beta de 2026): empieza con la primera salida. Sin
   *  CONFIG no se sabe quién descansa ni cuántas mangas hay; el nº de manga
   *  es seguro si la clasificación viene a cero (inicio de carrera). */
  private iniciarMangaPorSalida(): void {
    this.salidaSinConfig = true;
    this.arrancarRelojManga();
    if (clasificacionACero(this.lastRivals) === true) {
      this.mangaNumFiable = true;
      this.mangaCount = 1;
    }
    // Lo de la tanda libre (si la hubo) no es de esta manga.
    this.laneLapCount.clear();
    this.laneSumMs.clear();
    this.laneLastMs.clear();
    this.laneLastIngestAt.clear();
    this.currentState = {
      ...this.currentState,
      estadoManga: 'en-curso',
      currentMangaNum: this.mangaNumFiable ? this.mangaCount : null,
      lapCount: 0,
      lastLapMs: null,
      bestLapMs: null,
      avgLapMs: null,
      remainingMs: this.remainingMsNow(),
    };
    this.emitState();
    this.emitEvent({ type: 'race-started' });
  }

  /** CONFIG = empieza una manga: pilotos por carril (ya rotados). */
  private ingestConfig(msg: InfolapConfigMessage): void {
    if (msg.pilots.length === 0) return;
    const clave = claveConfig(msg.pilots);
    const inicioCarrera = msg.inicioCarrera ?? clasificacionACero(this.lastRivals);
    const tipo = clasificarConfig({
      claveAnterior: this.lastConfigKey,
      clave,
      vueltasCarrera: this.raceLapsSinceConfig,
      inicioCarrera,
    });
    this.lastConfigKey = clave;
    if (tipo === 'duplicado') {
      // El TicTac repite el CONFIG al arrancar: la carrera empieza ahora.
      this.arrancarRelojManga();
      this.tickManga(true);
      return;
    }
    if (tipo === 'reinicio') {
      // Carrera nueva: puede durar otra cosa; se vuelve a medir.
      this.mangaMedidasMs = [];
      this.learnedDurationMs = null;
      this.startDelayMs = 0;
    }
    if (tipo !== 'misma-manga') this.emitSnapshot();   // cierra la manga (o la carrera reiniciada)
    if (tipo === 'nueva-manga') this.closeTrackedManga();
    if (tipo === 'reinicio') {
      this.tracker.reset();
      this.trackingChanged();
      // Carrera reiniciada: lo corrido hasta aquí ya está guardado aparte.
      this.pilotStats.clear();
      this.pilotCumMs.clear();
      this.lastRivals = [];
      // raceId del histórico = esta fecha en ms: nunca la misma que la anterior.
      this.sessionStartedAt = new Date(Math.max(Date.now(), this.sessionStartedAt.getTime() + 1));
      this.mangaCount = 1;
    } else if (tipo === 'nueva-manga') {
      this.mangaCount += 1;
    }
    // Tras una manga empezada por la salida, este CONFIG ya no abre la carrera.
    const first = (!this.configSeen && !this.salidaSinConfig) || tipo === 'reinicio';
    // Nº de manga seguro solo si hemos visto la manga 1 (clasificación a
    // cero); conectando a mitad de carrera no sabemos cuántas van.
    if (inicioCarrera === true && (first || tipo === 'misma-manga')) {
      this.mangaNumFiable = true;
      this.mangaCount = 1;
    } else if (first) {
      this.mangaNumFiable = false;
    }
    this.totalMangas = this.mangaNumFiable ? mangasPorRotacion(msg.pilots) : null;
    // Más mangas que carriles: la rotación no era la que suponíamos.
    if (this.totalMangas != null && this.mangaCount > this.totalMangas) {
      this.mangaNumFiable = false;
      this.totalMangas = null;
    }
    const lastManga = this.totalMangas != null && this.mangaCount === this.totalMangas;
    this.configSeen = true;
    this.raceLapsSinceConfig = false;
    this.arrancarRelojManga();
    if (first) this.emitEvent({ type: 'race-started' });

    this.laneName.clear();
    for (const p of msg.pilots) this.laneName.set(p.laneId, p.name);
    this.laneLapCount.clear();
    this.laneSumMs.clear();
    this.laneLastSeq.clear();
    this.laneLastMs.clear();
    this.laneLastIngestAt.clear();

    const lane = this.laneForName(this.selectedName);
    this.selectedLane = lane;
    this.rivalLane = this.laneForName(this.rivalSelectedName);
    this.currentState = {
      ...this.currentState,
      // Si mi piloto no está en la lista de esta manga, descansa.
      status: this.selectedName && lane == null ? 'resting' : 'my-turn',
      isFinal: false,
      estadoManga: 'en-curso',
      totalMangas: this.totalMangas,
      detectedMangaMs: this.learnedDurationMs,
      myLane: lane,
      lapCount: 0,
      lastLapMs: null,
      bestLapMs: null,
      avgLapMs: null,
      currentMangaNum: this.mangaCount,
      remainingMs: this.remainingMsNow(),
      position: null,
      gapAheadMs: null,
      gapBehindMs: null,
      gapAheadLaps: null,
      gapBehindLaps: null,
      aheadName: null,
      behindName: null,
      avgToCatchMs: null,
    };
    this.applyRivalToState();
    this.refreshDerived();
    this.emitState();
    if (lane != null) {
      this.emitEvent({
        type: 'manga-changed', newMangaNum: this.mangaCount, newLane: lane,
        ...(lastManga ? { lastManga: true } : {}),
      });
    }
  }

  /** CONFIG recibido: la manga arranca (el tiempo corre tras el semáforo). */
  private arrancarRelojManga(): void {
    const now = Date.now();
    this.configAt = now;
    // Semáforo: el tiempo empieza a correr `startDelayMs` después del CONFIG.
    this.reloj.iniciar(now + this.startDelayMs);
    this.mangaEnded = false;
    this.finPorRespaldo = false;
    this.crossingsSinceConfig = false;
    this.armMangaFlags();
  }

  /** `deferPosEvent`: RIVALS_UPDATE del WSS; el cambio de posición espera a
   *  saber si es el cierre de manga (ver rivalsEmparejado / rivalsSuelto). */
  private ingestRivals(msg: InfolapRivalsMessage, deferPosEvent = false): void {
    this.lastRivals = msg.rivals;
    // Corriendo: por carril. Descansando: por nombre (sigue en la general).
    const name = this.selectedName;
    const s = this.selectedLane != null
      ? standingForLane(msg.rivals, this.selectedLane)
      : name ? standingOf(msg.rivals, r => this.nameMatches(r.name, name)) : null;
    // TicTac antiguo: la posición la da el TicTac en mi último cruce; la
    // clasificación local solo aporta vecinos y gaps.
    const oficial = this.wssMode ? null : this.posicionOficial;
    if (s) this.applyStanding(oficial != null ? { ...s, position: oficial } : s, deferPosEvent);
    else if (oficial != null) {
      this.applyStanding({
        position: oficial, total: null,
        aheadName: null, aheadGapMs: null, behindName: null, behindGapMs: null,
      });
    }
  }

  /** Posición y gaps del piloto propio (en tiempo del TicTac y en vueltas). */
  private applyStanding(
    s: Omit<InfolapStanding, 'total'> & { total: number | null },
    deferPosEvent = false,
  ): void {
    const prev = this.currentState.position;
    const pace = this.myPaceMs();
    this.currentState = {
      ...this.currentState,
      position: s.position,
      totalParticipants: s.total ?? this.currentState.totalParticipants,
      aheadName: s.aheadName,
      gapAheadMs: s.aheadGapMs,
      gapAheadLaps: gapMsToLaps(s.aheadGapMs, pace),
      behindName: s.behindName,
      gapBehindMs: s.behindGapMs,
      gapBehindLaps: gapMsToLaps(s.behindGapMs, pace),
    };
    this.refreshDerived();
    this.emitState();
    if (prev != null && prev !== s.position) {
      if (deferPosEvent) {
        this.pendingPosChange = { from: this.pendingPosChange?.from ?? prev, to: s.position };
      } else {
        this.emitEvent({ type: 'position-changed', from: prev, to: s.position });
      }
    }
  }

  /** Mi ritmo de referencia: media del carril en esta manga, media de la
   *  carrera, `vme` del TicTac o, en último caso, la última vuelta. */
  private myPaceMs(): number | null {
    const lane = this.selectedLane;
    const name = this.selectedName;
    return (lane != null ? this.laneAvgMs(lane) : null)
      ?? (name ? statsAvgMs(this.pilotStats.get(normName(name))) : null)
      ?? (name ? this.lastRivals.find(r => this.nameMatches(r.name, name))?.vmeMs ?? null : null)
      ?? this.currentState.lastLapMs;
  }

  /** Proyección, vueltas proyectadas y media para subir (sin emitir). Solo
   *  con duración de manga configurada y la manga vista empezar. */
  private refreshDerived(): void {
    const rem = this.remainingMsNow();
    const name = this.selectedName;
    let projection: ProjectionRow[] | null = null;
    let projectedTotal: number | null = null;
    let avgToCatchMs: number | null = null;
    if (rem != null && this.lastRivals.length > 0) {
      const racing = new Set([...this.laneName.values()].map(normName));
      projection = buildProjection(this.lastRivals, this.pilotStats, racing, rem);
      projectedTotal = name
        ? projection.find(r => this.nameMatches(r.name, name))?.projectedTotal ?? null
        : null;
      const aheadName = this.currentState.aheadName;
      const ahead = aheadName ? this.lastRivals.find(r => this.nameMatches(r.name, aheadName)) : undefined;
      if (ahead && this.currentState.status === 'my-turn') {
        avgToCatchMs = catchUpPaceMs({
          remainingMs: rem,
          gapMs: this.currentState.gapAheadMs,
          aheadPaceMs: statsAvgMs(this.pilotStats.get(normName(ahead.name))) ?? ahead.vmeMs,
          aheadRacing: ahead.isRacing && racing.has(normName(ahead.name)),
          myPaceMs: this.myPaceMs(),
          myBestMs: name ? this.pilotStats.get(normName(name))?.bestMs ?? null : null,
        });
      }
    }
    const miMedia = name ? statsAvgMs(this.pilotStats.get(normName(name))) : null;
    const raceAvgLapMs = miMedia != null ? Math.round(miMedia) : null;
    this.currentState = { ...this.currentState, projection, projectedTotal, avgToCatchMs, raceAvgLapMs };
  }

  // ── Reloj de manga (duración configurada por el usuario) ────────────────

  /** Duración de manga: la que configura el usuario o, si no, la deducida
   *  del TicTac nuevo. */
  private duracionMs(): number | null {
    return this.mangaDurationMs ?? this.learnedDurationMs;
  }

  /** Tiempo restante sin recortar a 0 (negativo = ya pasado). */
  private restanteBrutoMs(): number | null {
    const d = this.duracionMs();
    if (d == null || !this.reloj.iniciado) return null;
    if (this.mangaEnded) return 0;
    return this.reloj.restanteBrutoMs(Date.now(), d);
  }

  private remainingMsNow(): number | null {
    const r = this.restanteBrutoMs();
    return r == null ? null : Math.max(0, r);
  }

  /** ¿Puede un silencio ser una pausa? TicTac nuevo: con al menos una vuelta
   *  por carril en la manga. */
  private pausaDetectable(): boolean {
    if (!this.wssMode) return true;
    let vueltas = 0;
    for (const n of this.laneLapCount.values()) vueltas += n;
    return vueltas >= Math.max(1, this.laneName.size);
  }

  /** Marca como ya lanzados los avisos cuyo umbral ya pasó. */
  private armMangaFlags(): void {
    const rem = this.remainingMsNow();
    const d = this.duracionMs();
    this.firedHalf = rem != null && d != null && rem <= d / 2;
    this.firedLastMinute = rem != null && rem <= LAST_MINUTE_MS;
    this.firedLast30s = rem != null && rem <= LAST_30S_MS;
    this.firedEnd = rem != null && rem <= 0;
  }

  /** TicTac antiguo: empieza otra manga (cambian los pilotos de los
   *  carriles). Guarda la anterior y el reloj espera a la primera vuelta.
   *  Solo la primera vez: llega un paquete por carril con el nombre nuevo. */
  private nuevaMangaAntiguo(): void {
    if (!this.reloj.iniciado && !this.relojEnEspera) return;
    this.relojEnEspera = false;
    this.emitSnapshot();
    this.reloj.reiniciar();
    this.armMangaFlags();
    this.tickManga(true);
  }

  private tickManga(force = false): void {
    if (!this.active) return;
    if (this.tracker.checkSilence()) this.trackingChanged();
    // Ningún TicTac avisa de la pausa: se deduce del silencio. El nuevo
    // tampoco cuenta lo parado en la vuelta (versión demo de 2026), así que
    // se descuenta igual que con el antiguo.
    // Con el nuevo, solo tras ver cruzar a todos: si no llegan vueltas desde
    // el principio, es el TicTac el que no las manda (capturado), no una pausa.
    if (!this.mangaEnded && this.pausaDetectable()
        && this.reloj.comprobarPausa(Date.now(), this.duracionMs())) {
      console.log('[Infolap] sin vueltas: manga parada, reloj congelado');
      force = true;
    }
    const rem = this.remainingMsNow();
    const shown = rem == null ? null : Math.ceil(rem / 1000) * 1000;
    if (force || shown !== this.currentState.remainingMs) {
      this.currentState = { ...this.currentState, remainingMs: shown };
      this.refreshDerived();
      this.emitState();
    }
    if (rem == null) return;
    // Un silencio largo puede ser una pausa que aún no se da por tal: los
    // avisos esperan a que vuelva a cruzar alguien.
    const retener = (this.reloj.silencioMs(Date.now()) ?? 0) > AVISOS_SILENCIO_MS;
    const d = this.duracionMs()!;
    if (!retener && !this.firedHalf && rem <= d / 2 && rem > LAST_MINUTE_MS) {
      this.firedHalf = true;
      this.emitEvent({ type: 'half-manga' });
    }
    if (!retener && !this.firedLastMinute && rem <= LAST_MINUTE_MS && rem > LAST_30S_MS) {
      this.firedLastMinute = true;
      this.emitEvent({ type: 'last-minute' });
    }
    if (!retener && !this.firedLast30s && rem <= LAST_30S_MS && rem > 0) {
      this.firedLast30s = true;
      this.emitEvent({ type: 'last-30s' });
    }
    // TicTac nuevo: el fin lo marca el TicTac (finalizarManga); el reloj solo
    // hace de respaldo si ese cierre no llega.
    const pasado = -(this.restanteBrutoMs() ?? 0);
    if (!this.firedEnd && rem <= 0 && pasado >= (this.wssMode ? FIN_RESPALDO_MS : 0)) {
      this.firedEnd = true;
      if (this.wssMode) this.finPorRespaldo = true;
      this.emitEvent({ type: 'race-finished' });
      this.emitSnapshot();
      if (this.tracker.softClose()) this.trackingChanged();
    }
  }

  // ── Histórico ───────────────────────────────────────────────────────────

  private emitSnapshot(): void {
    const d = this.sessionStartedAt;
    const pad = (n: number) => String(n).padStart(2, '0');
    const snap = buildSnapshot({
      raceId: `tictac-${d.getTime()}`,
      name: `TicTac ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
      startedAt: d.toISOString(),
      finishedAt: new Date().toISOString(),
      stats: this.pilotStats,
      rivals: this.lastRivals,
    });
    if (!snap) return;
    for (const l of this.snapshotListeners) l(snap);
  }

  private recordPilotLap(name: string, lapMs: number): void {
    const key = normName(name);
    if (!key) return;
    let st = this.pilotStats.get(key);
    if (!st) {
      st = { name, laps: 0, sumMs: 0, bestMs: null, mangas: new Set() };
      this.pilotStats.set(key, st);
    }
    st.laps += 1;
    st.sumMs += lapMs;
    st.bestMs = st.bestMs == null ? lapMs : Math.min(st.bestMs, lapMs);
    st.mangas.add(this.mangaCount);
    const cum = this.pilotCumMs.get(key) ?? [];
    cum.push((cum[cum.length - 1] ?? 0) + lapMs);
    this.pilotCumMs.set(key, cum);
  }

  /** TicTac antiguo: no manda clasificación → la calculamos con los tiempos
   *  de vuelta y la tratamos como si fuera un RIVALS_UPDATE del nuevo. */
  private updateLocalRivals(): void {
    const laneOf = new Map<string, number>();
    for (const [lane, name] of this.laneName) laneOf.set(normName(name), lane);
    const rivals = clasificacionLocal([...this.pilotStats.entries()].map(([key, st]) => ({
      name: st.name,
      laneId: laneOf.get(key) ?? null,
      cumMs: this.pilotCumMs.get(key) ?? [],
    })));
    this.ingestRivals({ type: 'RIVALS_UPDATE', rivals });
  }

  // ── Seguimiento de rivales (local) ──────────────────────────────────────

  async getTracking(): Promise<TrackingData | null> {
    return buildLocalTracking({
      stats: this.tracker.stats(),
      selfName: this.selectedName,
      tracked: this.trackedNames,
      participants: this.participants.map(p => p.name),
    });
  }

  async setTracked(names: string[]): Promise<SetTrackedResult> {
    this.trackedNames = names.slice(0, MAX_TRACKED);
    await saveLocalRivals(this.trackedNames);
    this.trackingChanged(false);
    return { ok: true };
  }

  onTrackingChange(cb: () => void): () => void {
    this.trackingListeners.push(cb);
    return () => {
      this.trackingListeners = this.trackingListeners.filter(l => l !== cb);
    };
  }

  resetTracking(): void {
    this.tracker.reset();
    this.trackingChanged();
  }

  /** Recupera el acumulado guardado (si es reciente) y la lista de seguidos.
   *  Si ya han llegado vueltas mientras tanto, gana lo nuevo. */
  private async restoreTracking(): Promise<void> {
    const [saved, names] = await Promise.all([loadTracker(), loadLocalRivals()]);
    if (!this.active) return;
    if (saved && this.tracker.lastActivityAt === 0) this.tracker = saved;
    this.trackedNames = names;
    this.trackingChanged(false);
  }

  private trackLap(name: string, lane: number, lapMs: number | null): void {
    const wasIncluded = this.tracker.openIncluded;
    this.tracker.addCrossing(name, lane, lapMs);
    if (wasIncluded) {
      this.trackingChanged();   // era una pausa: la manga se reabre
    } else if (Date.now() - this.trackerSavedAt > 15_000) {
      this.trackerSavedAt = Date.now();
      void saveTracker(this.tracker);
    }
  }

  private closeTrackedManga(): void {
    if (this.tracker.closeManga()) this.trackingChanged();
  }

  /** Avisa a la pantalla y, si cambió el acumulado, lo guarda. */
  private trackingChanged(persist = true): void {
    if (persist) {
      this.trackerSavedAt = Date.now();
      void saveTracker(this.tracker);
    }
    for (const l of this.trackingListeners) l();
  }

  // ── Común ───────────────────────────────────────────────────────────────

  /** `reliable`: paquete del WSS (cada vuelta llega una sola vez), sin la
   *  red de seguridad contra retransmisiones UDP tardías. `race`: false en
   *  tanda libre del TicTac nuevo → la vuelta se canta, pero no entra en el
   *  acumulado de carrera (histórico, proyección) ni en la estrategia. */
  private ingestPacket(pkt: InfolapStatePacket, reliable = false, race = true): void {
    if (pkt.driverName) {
      // TicTac antiguo: otro piloto en un carril = manga nueva (rotación).
      // Para el seguimiento basta con CUALQUIER carril, no solo el mío.
      const prevName = this.laneName.get(pkt.lane);
      if (!this.wssMode && prevName && normName(prevName) !== normName(pkt.driverName)) {
        this.closeTrackedManga();
        this.nuevaMangaAntiguo();
      }
      this.laneName.set(pkt.lane, pkt.driverName);

      // TicTac antiguo: se sigue al piloto, no al carril. Otro nombre en mi
      // carril = descanso; mi nombre de vuelta en un carril = mi turno.
      if (!this.wssMode && this.selectedName) {
        const soyYo = this.nameMatches(pkt.driverName, this.selectedName);
        if (soyYo && this.descansaAntiguo) {
          this.handleLaneRotation(pkt.lane);
        } else if (!soyYo && this.selectedLane === pkt.lane) {
          this.pasarADescansoAntiguo();
        }
      }

      // Mi piloto ha aparecido en otro carril → rotación de carriles
      // (nueva manga). Le seguimos a su carril nuevo.
      if (this.selectedName && this.selectedLane != null
          && this.selectedLane !== pkt.lane
          && this.nameMatches(pkt.driverName, this.selectedName)) {
        this.handleLaneRotation(pkt.lane);
      }

      // El rival también puede haber rotado de carril.
      if (this.rivalSelectedName && this.rivalLane != null
          && this.rivalLane !== pkt.lane
          && this.nameMatches(pkt.driverName, this.rivalSelectedName)) {
        this.rivalLane = pkt.lane;
        this.applyRivalToState();
        this.emitState();
      }

      // Con el nombre nuevo quizá podamos resolver mi carril / el del rival.
      this.resolveLanes();
    }

    // Cada paquete del Gestor para un carril trae un sequence counter único.
    // Una vuelta nueva → sequence nuevo (aunque el tiempo en ms sea idéntico
    // al de la vuelta anterior). Paquetes con el mismo sequence son
    // duplicados (el Gestor reenvía cada estado N veces).
    const prevSeq = this.laneLastSeq.get(pkt.lane);
    if (prevSeq === pkt.sequence) return;   // duplicado por sequence → ignorar
    this.laneLastSeq.set(pkt.lane, pkt.sequence);
    const pilot = pkt.driverName || this.laneName.get(pkt.lane) || `Carril ${pkt.lane}`;

    // Cruce de salida: cuenta en el seguimiento (como en el TicTac y en
    // PitWall), pero no es una vuelta. El TicTac antiguo pone basura en su
    // campo de tiempo (1.000, 2.000…) y la manga arranca aquí.
    if (pkt.esSalida) {
      if (race) this.trackLap(pilot, pkt.lane, null);
      // Referencia para medir una pausa en la primera vuelta.
      this.laneLastIngestAt.set(pkt.lane, Date.now());
      if (!this.wssMode && !this.reloj.iniciado) {
        this.relojEnEspera = false;
        this.reloj.iniciar(Date.now());
        this.armMangaFlags();
      }
      return;
    }

    // Sentinel "EF54AB1" → carril sin vuelta válida todavía. La secuencia ya
    // está anotada: el siguiente paquete con tiempo es una vuelta nueva.
    if (pkt.lastLapMs === null) return;

    // TicTac antiguo: el primer paquete de un carril tras conectar suele ser
    // la repetición de una vuelta vieja (el Gestor reenvía el último estado
    // en bucle). Sirve de referencia.
    if (!reliable && prevSeq === undefined) {
      // Y si ya trae una vuelta, la manga está en marcha (o recién acabada).
      if (!this.wssMode && !this.reloj.iniciado) this.relojEnEspera = true;
      return;
    }

    // Segunda red de seguridad: si llega la misma vuelta del mismo carril
    // en menos de 3 s, es una retransmisión tardía con sequence distinto
    // (el Gestor reenvía 5x por defecto). Mejor descartar que cantarla 5x.
    const prevMs = this.laneLastMs.get(pkt.lane);
    const prevAt = this.laneLastIngestAt.get(pkt.lane) ?? 0;
    const now = Date.now();
    if (!reliable && prevMs === pkt.lastLapMs && now - prevAt < 3000) {
      return;
    }
    this.laneLastIngestAt.set(pkt.lane, now);

    this.laneLastMs.set(pkt.lane, pkt.lastLapMs);
    const newCount = (this.laneLapCount.get(pkt.lane) ?? 0) + 1;
    this.laneLapCount.set(pkt.lane, newCount);
    this.laneSumMs.set(pkt.lane, (this.laneSumMs.get(pkt.lane) ?? 0) + pkt.lastLapMs);

    // Reloj: cierra la pausa si la había. En el TicTac antiguo la manga
    // empieza con la primera vuelta que vemos, descontando lo que ha tardado.
    const arrancaba = !this.reloj.iniciado;
    this.reloj.vuelta(now, pkt.lastLapMs, !this.wssMode && !this.relojEnEspera, prevAt > 0 ? prevAt : null);
    if (arrancaba && this.reloj.iniciado) this.armMangaFlags();

    // Vuelta rápida según el TicTac (mejor personal de la carrera). La
    // primera vuelta que vemos de un piloto siempre lo es: no se avisa.
    const vueltasPrevias = this.pilotStats.get(normName(pilot))?.laps ?? 0;
    const isFastest = race ? pkt.mejorPersonal && vueltasPrevias > 0 : undefined;

    // Vuelta de CUALQUIER piloto → acumulado de carrera y estrategia de rivales.
    if (race) {
      this.recordPilotLap(pilot, pkt.lastLapMs);
      this.trackLap(pilot, pkt.lane, pkt.lastLapMs);
      this.emitEvent({
        type: 'entity-lap',
        lane: pkt.lane,
        name: pilot,
        lapTimeMs: pkt.lastLapMs,
        lapNumber: newCount,
      });
    }

    if (this.selectedLane === pkt.lane) {
      if (!this.wssMode && pkt.posicion != null) this.posicionOficial = pkt.posicion;
      const best = this.currentState.bestLapMs;
      const newBest = best === null || pkt.lastLapMs < best ? pkt.lastLapMs : best;
      this.currentState = {
        ...this.currentState,
        lapCount: newCount,
        lastLapMs: pkt.lastLapMs,
        bestLapMs: newBest,
        avgLapMs: this.laneAvgMs(pkt.lane),
      };
      this.applyRivalToState();
      this.refreshDerived();
      this.emitState();
      this.emitEvent({
        type: 'lap-completed', lapTimeMs: pkt.lastLapMs, lapCount: newCount,
        ...(isFastest != null ? { isFastest } : {}),
      });
    } else if (this.rivalLane === pkt.lane) {
      // El rival ha cruzado: actualizar el gap aunque no sea mi carril.
      this.applyRivalToState();
      this.emitState();
    }

    if (race && !this.wssMode) this.updateLocalRivals();
  }

  private emitState(): void {
    for (const l of this.stateListeners) l(this.currentState);
  }

  private emitEvent(e: SourceEvent): void {
    for (const l of this.eventListeners) l(e);
  }
}

/** yyyymmdd como número (clave de estrategia de un día de carrera). */
function dayKey(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
