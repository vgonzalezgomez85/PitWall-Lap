// Descubrimiento de fuente: el usuario elige primero qué quiere conectar
// (PitWall o InfoLap), luego intentamos auto-discovery; si falla, la UI
// permite introducir la IP manualmente y reintentar.
//
// PitWall:
//   • Auto: mDNS `_pitwall-manager._tcp`.
//   • Manual: HTTP a `<host>:3000/api/mobile/races/current`.
//
// InfoLap (Tic Tac Slot):
//   • Auto: broadcast UDP a :4441 (no funciona en iOS sin multicast
//     entitlement → suele caer al manual).
//   • Manual: unicast UDP a `<host>:4441`.
//   • TicTac nuevo: mismo descubrimiento; después InfolapSource abre el WSS
//     `wss://<host>:12543/` (si no responde, protocolo UDP antiguo).

import { Platform } from 'react-native';
import Zeroconf from 'react-native-zeroconf';
import * as Network from 'expo-network';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { DataSource, RaceInfo } from './types';
import { InfolapSource } from './InfolapSource';
import { reintentar } from './reintentar';
import { pedirConEspera } from './pedirConEspera';
import { PitWallSource, type PitWallServerLocation } from './PitWallSource';

// iOS NSNetService.resolveWithTimeout en react-native-zeroconf es 5s.
const MDNS_TIMEOUT_MS = 6000;
const MDNS_SERVICE_TYPE = 'pitwall-manager';
// En Android el descubrimiento por defecto (NsdManager) es poco fiable; la
// implementación DNSSD embebida (mdnsresponder de Apple) sí funciona bien.
// En iOS hay una sola implementación nativa, así que dejamos el default.
const MDNS_IMPL = Platform.OS === 'android' ? 'DNSSD' : undefined;

export type SourceKind = 'pitwall' | 'infolap';

/**
 * Para PitWall devolvemos sólo la ubicación del servidor; la app pasará
 * después por RacePicker/TandaPicker antes de crear el `PitWallSource`
 * real (porque un servidor puede tener varias carreras activas y cada una
 * varias tandas).
 *
 * Para Infolap no hay multi-carrera ni multi-tanda → devolvemos el source
 * ya conectado y listo para usar.
 */
export type DiscoveryResult =
  | { kind: 'pitwall'; server: PitWallServerLocation }
  | { kind: 'infolap'; source: DataSource; raceInfo: RaceInfo };

export interface DiscoveryOptions {
  /** Fuente que el usuario eligió en la pantalla de selección. */
  kind: SourceKind;
  /** Si se proporciona, salta el auto-discovery y va directo a este host. */
  manualHost?: string;
}

interface ResolvedService {
  name: string;
  host: string;
  port: number;
  addresses?: string[];
}

// ── Probe mDNS para PitWall ─────────────────────────────────────────────

function probePitWall(): Promise<PitWallServerLocation | null> {
  return new Promise((resolve) => {
    const zc = new Zeroconf();
    let settled = false;
    const finish = (server: PitWallServerLocation | null) => {
      if (settled) return;
      settled = true;
      // El .d.ts de la librería va por detrás del runtime (no tipa implType).
      try { (zc as unknown as { stop: (i?: string) => void }).stop(MDNS_IMPL); } catch { /* ignore */ }
      try { zc.removeDeviceListeners(); } catch { /* ignore */ }
      resolve(server);
    };

    zc.on('resolved', (svc: ResolvedService) => {
      // Prefer IPv4 numeric address over Bonjour hostname (que en iOS no
      // siempre resuelve, p.ej. hostnames de Windows `DESKTOP-XXX.local`).
      const ip = (svc.addresses ?? []).find(a => /^\d+\.\d+\.\d+\.\d+$/.test(a));
      const host = ip ?? svc.host;
      if (host && svc.port) finish({ host, port: svc.port });
    });

    zc.on('error', () => { /* swallow — caemos al timeout */ });

    try {
      (zc as unknown as { scan: (t: string, p: string, d: string, i?: string) => void })
        .scan(MDNS_SERVICE_TYPE, 'tcp', 'local.', MDNS_IMPL);
    } catch {
      finish(null);
      return;
    }

    setTimeout(() => finish(null), MDNS_TIMEOUT_MS);
  });
}

/**
 * Dispara un scan mDNS mudo al arrancar la app, sin esperar resultado.
 *
 * iOS no pide el permiso "Red local" de forma proactiva: lo muestra la
 * primera vez que la app hace un scan mDNS o un fetch a una IP de la LAN.
 * Sin este precalentado, ese primer intento ocurría dentro de `discover()`
 * (timeout de 6s / 900ms por IP) justo cuando el usuario ya había elegido
 * fuente — el tiempo que tarda en aparecer el diálogo + que el usuario lo
 * lea y pulse "Permitir" se comía el timeout, y la primera búsqueda de la
 * app siempre fallaba (aunque el usuario concediera el permiso). Llamando
 * a esto en cuanto arranca la app, el diálogo se resuelve mientras el
 * usuario todavía está en la pantalla de elección de fuente.
 */
export function prewarmLocalNetworkPermission(): void {
  try {
    const zc = new Zeroconf();
    (zc as unknown as { scan: (t: string, p: string, d: string, i?: string) => void })
      .scan(MDNS_SERVICE_TYPE, 'tcp', 'local.', MDNS_IMPL);
    setTimeout(() => {
      try { (zc as unknown as { stop: (i?: string) => void }).stop(MDNS_IMPL); } catch { /* ignore */ }
      try { zc.removeDeviceListeners(); } catch { /* ignore */ }
    }, 3000);
  } catch { /* ignore */ }
}

// ── Fallback: subnet scan ────────────────────────────────────────────────
// iOS Bonjour falla resolviendo hostnames Windows (`DESKTOP-XXX.local`)
// — el browse encuentra el servicio pero `resolveWithTimeout` muere con
// NSNetServicesTimeoutError. Cuando esto pasa, escaneamos 1-254 del
// subnet local en paralelo, pidiendo `/api/mobile/races/active` en
// :3000. El primero que responde 2xx es el servidor.

const SCAN_PORT_DEFAULT = 3000;
/** Pruebas extra a la IP recordada si la búsqueda no encuentra nada, y su pausa. */
const REINTENTOS_IP_RECORDADA = 2;
const PAUSA_REINTENTO_MS = 1500;
const SCAN_PROBE_TIMEOUT_MS = 900;   // por IP; antes 1500 → el barrido se rinde antes
// IP del último servidor PitWall al que conectamos. En redes de club el mDNS
// suele estar filtrado y el server puede estar en otra subred, pero el unicast
// directo a una IP conocida sí funciona — así que la probamos primero.
const LAST_HOST_KEY = '@pitwall/slottime/last-host';
// Su puerto, aparte: la IP ya se guardaba sola desde antes. Sin él (instalaciones
// anteriores, o el servidor en el puerto de siempre), el 3000.
const LAST_PORT_KEY = '@pitwall/slottime/last-port';

/** Último servidor PitWall al que conectamos (o null). Lo usan el histórico y
 *  otras pantallas para hablar con el servidor sin re-descubrir. */
export async function getCachedServer(): Promise<PitWallServerLocation | null> {
  try {
    const [host, puerto] = await Promise.all([
      AsyncStorage.getItem(LAST_HOST_KEY),
      AsyncStorage.getItem(LAST_PORT_KEY),
    ]);
    if (!host) return null;
    const port = Number(puerto);
    return { host, port: Number.isInteger(port) && port > 0 ? port : SCAN_PORT_DEFAULT };
  } catch {
    return null;
  }
}

async function probeCachedHost(): Promise<PitWallServerLocation | null> {
  try {
    const server = await getCachedServer();
    if (!server) return null;
    if (await probeHttpHost(server.host, server.port)) {
      console.log('[Discovery] cached host respondió', server.host, server.port);
      return server;
    }
  } catch { /* ignore */ }
  return null;
}

async function probeHttpHost(host: string, port: number): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SCAN_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`http://${host}:${port}/api/mobile/races/active`, {
      signal: ctrl.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function scanSubnetForPitWall(): Promise<PitWallServerLocation | null> {
  let ip: string;
  try {
    ip = await Network.getIpAddressAsync();
  } catch {
    return null;
  }
  // Skip if not on a private LAN (e.g. cellular or 169.254 link-local).
  if (!/^(192\.168|10\.|172\.(1[6-9]|2[0-9]|3[01]))\./.test(ip)) {
    console.log('[Discovery] subnet scan skipped, local IP not LAN:', ip);
    return null;
  }
  const parts = ip.split('.');
  const subnet = parts.slice(0, 3).join('.');
  const myLast = parseInt(parts[3] ?? '', 10);
  console.log('[Discovery] subnet scan on', subnet + '.0/24');

  // Barrido de las 254 IPs por HTTP, con concurrencia limitada (lanzar las
  // 254 a la vez satura el stack de red en Android y la buena se queda sin
  // turno antes del timeout). Nos quedamos con el primero que responda.
  const order: number[] = [];
  for (let i = 1; i <= 254; i++) if (i !== myLast) order.push(i);

  const CONCURRENCY = 32;
  return new Promise<PitWallServerLocation | null>((resolve) => {
    let idx = 0, active = 0, remaining = order.length, settled = false;
    const pump = () => {
      if (settled) return;
      while (active < CONCURRENCY && idx < order.length) {
        const host = `${subnet}.${order[idx++]}`;
        active++;
        probeHttpHost(host, SCAN_PORT_DEFAULT).then((ok) => {
          active--; remaining--;
          if (settled) return;
          if (ok) {
            settled = true;
            console.log('[Discovery] subnet scan found PitWall at', host);
            resolve({ host, port: SCAN_PORT_DEFAULT });
          } else if (remaining === 0) {
            settled = true;
            resolve(null);
          } else {
            pump();
          }
        });
      }
    };
    pump();
  });
}

// Resuelve con el primer resultado no-null de varias promesas; null si todas
// son null. No corta las demás (se ignoran al estar ya resuelto).
function firstNonNull<T>(promises: Promise<T | null>[]): Promise<T | null> {
  return new Promise((resolve) => {
    let pending = promises.length;
    let settled = false;
    for (const p of promises) {
      p.then((v) => {
        if (settled) return;
        if (v) { settled = true; resolve(v); }
        else if (--pending === 0) resolve(null);
      }).catch(() => { if (!settled && --pending === 0) resolve(null); });
    }
  });
}

// ── Orquestador ──────────────────────────────────────────────────────────

export async function discover(opts: DiscoveryOptions): Promise<DiscoveryResult | null> {
  if (opts.kind === 'pitwall') {
    // mDNS y subnet scan en PARALELO: el primero que encuentre el servidor
    // gana. Así no dependemos de que el mDNS funcione (falla en Android) ni
    // esperamos su timeout antes de barrer la subred.
    // En PARALELO: IP recordada + mDNS + barrido de subred. El primero que
    // encuentre el servidor gana. La IP recordada es la que salva las redes de
    // club (mDNS filtrado / otra subred): un único unicast a un host conocido.
    // Si no aparece, la IP recordada se vuelve a probar un par de veces: justo
    // después de actualizar la app, iOS tarda un rato en dejarla salir a la red
    // local y los primeros intentos fallan aunque el servidor esté ahí.
    const server: PitWallServerLocation | null = opts.manualHost
      ? { host: opts.manualHost, port: 3000 }
      : await firstNonNull([probeCachedHost(), probePitWall(), scanSubnetForPitWall()])
        ?? await reintentar(probeCachedHost, REINTENTOS_IP_RECORDADA, PAUSA_REINTENTO_MS);
    if (!server) return null;

    // Smoke-test: comprueba que /api/mobile/races/active responde 2xx.
    // Si responde, el servidor está vivo y la app móvil podrá listar las
    // carreras desde RacePickerScreen.
    try {
      const url = `http://${server.host}:${server.port}/api/mobile/races/active`;
      const res = await pedirConEspera(url);
      if (!res.ok) {
        console.log('[Discovery] PitWall smoke-test failed:', res.status);
        return null;
      }
    } catch (e) {
      console.log('[Discovery] PitWall unreachable:', (e as Error)?.message);
      return null;
    }
    // Recordar esta IP para la próxima vez (reconexión directa, sin barrido).
    void AsyncStorage.multiSet([
      [LAST_HOST_KEY, server.host],
      [LAST_PORT_KEY, String(server.port)],
    ]).catch(() => {});
    return { kind: 'pitwall', server };
  }

  // kind === 'infolap'
  const src = new InfolapSource(opts.manualHost ? { manualHost: opts.manualHost } : {});
  try {
    const raceInfo = await src.connect();
    return { kind: 'infolap', source: src, raceInfo };
  } catch (e) {
    console.log('[Discovery] InfoLap connect failed:', (e as Error)?.message);
    src.disconnect();
    return null;
  }
}
