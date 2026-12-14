// ¿Tiene este servidor PitWall la carrera de un histórico guardado?
//
// Cuando no se llega al servidor guardado con la carrera (p. ej. el mismo
// portátil, pero en otra WiFi y con otra IP), se busca la carrera en el
// servidor que haya en la red. El id no basta: cada servidor numera sus
// carreras, y la 82 de uno no es la 82 de otro.
//
// Se busca por nombre. Si además coincide la hora de inicio o de fin, es ella.
// Si no, se comparan los resultados, porque las horas no son fiables:
// reabrir una carrera terminada las sobrescribe con las de ese momento.

import type { RaceStatsSnapshot } from './types';

export interface CarreraListada {
  id: number;
  name: string;
  startedAt?: string | null;
  finishedAt: string | null;
}

type Clasificacion = RaceStatsSnapshot['standings'];
type CarreraGuardada = Pick<RaceStatsSnapshot, 'raceId' | 'name' | 'format' | 'startedAt' | 'finishedAt' | 'standings'>;

/** Parte de los participantes guardados que tienen que estar en el servidor. */
export const MINIMO_COINCIDENCIA = 0.8;

export const normNombre = (s: string) => s.trim().toLowerCase();
const norm = normNombre;

export function mismaHora(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const ta = Date.parse(a), tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return a === b;
  return Math.abs(ta - tb) < 1000;
}

/** Las de la lista con el mismo nombre: primero las que además coinciden en
 *  hora (son ella seguro), y entre iguales la del mismo id. */
export function candidatas(lista: CarreraListada[], snap: Pick<CarreraGuardada, 'raceId' | 'name' | 'startedAt' | 'finishedAt'>): {
  seguras: CarreraListada[];
  porComprobar: CarreraListada[];
} {
  const mismoId = (r: CarreraListada) => (String(r.id) === String(snap.raceId) ? 0 : 1);
  const porNombre = lista.filter(r => norm(r.name) === norm(snap.name)).sort((a, b) => mismoId(a) - mismoId(b));
  const enHora = (r: CarreraListada) => mismaHora(r.startedAt, snap.startedAt) || mismaHora(r.finishedAt, snap.finishedAt);
  return { seguras: porNombre.filter(enHora), porComprobar: porNombre.filter(r => !enHora(r)) };
}

/**
 * ¿Son los mismos resultados? Los mismos participantes (al menos el 80 % de
 * los guardados) y ninguno con menos vueltas en el servidor: la copia guardada
 * puede ser de un cierre de tanda, con la carrera a medias. Otra edición con el
 * mismo nombre y los mismos equipos no pasa: sus vueltas no cuadran.
 */
export function mismosResultados(guardada: Clasificacion, servidor: Clasificacion): boolean {
  if (guardada.length === 0) return false;
  const vueltas = new Map(servidor.map(s => [norm(s.name), s.totalLaps]));
  let comunes = 0;
  for (const g of guardada) {
    const v = vueltas.get(norm(g.name));
    if (v == null) continue;
    if (v < g.totalLaps) return false;
    comunes++;
  }
  return comunes / guardada.length >= MINIMO_COINCIDENCIA;
}

/** Busca la carrera en las terminadas del servidor. null si no está o no contesta. */
export async function carreraEnServidor(
  baseUrl: string,
  snap: CarreraGuardada,
  pedir: typeof fetch = fetch,
): Promise<CarreraListada | null> {
  try {
    const res = await pedir(`${baseUrl}/api/mobile/races`);
    if (!res.ok) return null;
    const datos = (await res.json()) as { races?: CarreraListada[] };
    const { seguras, porComprobar } = candidatas(datos.races ?? [], snap);
    if (seguras[0]) return seguras[0];
    for (const r of porComprobar) {
      try {
        const det = await pedir(`${baseUrl}/api/mobile/races/${r.id}/results`);
        if (!det.ok) continue;
        const d = (await det.json()) as { race?: { format?: string }; standings?: Clasificacion };
        if (d.race?.format && d.race.format !== snap.format) continue;
        if (mismosResultados(snap.standings, d.standings ?? [])) return r;
      } catch { /* esa no: la siguiente */ }
    }
    return null;
  } catch {
    return null;
  }
}
