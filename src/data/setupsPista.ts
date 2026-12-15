// Entrenos por pista: qué pistas hay, el último setup y qué setup va mejor en
// cada una. Lógica pura sobre los stints guardados (`trainingStore.ts`).

import type { StintMeta, StintSetup } from './trainingStore';

/** Stints con menos vueltas no cuentan para la media de un setup: en una tanda
 *  de 2 o 3 vueltas la media dice poco. */
export const MIN_VUELTAS_MEDIA_SETUP = 5;

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Pistas distintas, sin repetir por mayúsculas o espacios (gana la escritura
 *  del stint más reciente), en orden alfabético. */
export function pistasDe(stints: StintMeta[]): string[] {
  const porClave = new Map<string, { nombre: string; savedAt: string }>();
  for (const s of stints) {
    const nombre = s.setup.track?.trim();
    if (!nombre) continue;
    const clave = norm(nombre);
    const ya = porClave.get(clave);
    if (!ya || s.savedAt > ya.savedAt) porClave.set(clave, { nombre, savedAt: s.savedAt });
  }
  return [...porClave.values()].map(p => p.nombre).sort((a, b) => a.localeCompare(b));
}

/** Los stints de esa pista (null = todos). */
export function stintsDePista(stints: StintMeta[], pista: string | null): StintMeta[] {
  if (pista == null) return stints;
  return stints.filter(s => norm(s.setup.track) === norm(pista));
}

/** El stint más reciente, de esa pista si se da y la tiene; si no, el último de todos. */
export function ultimoStint(stints: StintMeta[], pista?: string | null): StintMeta | null {
  const recientes = [...stints].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  if (pista && pista.trim()) {
    const dePista = recientes.find(s => norm(s.setup.track) === norm(pista));
    if (dePista) return dePista;
  }
  return recientes[0] ?? null;
}

/** El setup del coche, sin la pista. */
export function setupDelCoche(setup: StintSetup): Omit<StintSetup, 'track'> {
  const { track: _pista, ...coche } = setup;
  void _pista;
  return coche;
}

const CAMPOS_COCHE: (keyof Omit<StintSetup, 'track'>)[] = ['carModel', 'motor', 'tire', 'rim', 'crown', 'pinion'];

/** Clave del setup del coche: dos stints con los mismos datos son el mismo setup. */
function claveSetup(setup: StintSetup): string {
  return CAMPOS_COCHE.map(c => norm(setup[c])).join('|');
}

export interface SetupEnPista {
  /** Setup (del más reciente de sus stints). */
  setup: StintSetup;
  stints: number;
  mejorMs: number | null;
  /** Mejor media de sus stints con `MIN_VUELTAS_MEDIA_SETUP` vueltas o más. */
  mejorMediaMs: number | null;
}

/**
 * Setups de una pista, el mejor primero: por mejor vuelta, y a igualdad, por
 * mejor media. Los stints sin ningún dato del coche no cuentan: no hay setup
 * que comparar.
 */
export function rankingSetups(stints: StintMeta[], pista: string): SetupEnPista[] {
  const grupos = new Map<string, SetupEnPista & { savedAt: string }>();
  for (const s of stintsDePista(stints, pista)) {
    const clave = claveSetup(s.setup);
    if (clave.replace(/\|/g, '') === '') continue;
    const media = s.lapCount >= MIN_VUELTAS_MEDIA_SETUP ? s.avgMs : null;
    const g = grupos.get(clave);
    if (!g) {
      grupos.set(clave, { setup: s.setup, savedAt: s.savedAt, stints: 1, mejorMs: s.bestMs, mejorMediaMs: media });
      continue;
    }
    g.stints += 1;
    g.mejorMs = menor(g.mejorMs, s.bestMs);
    g.mejorMediaMs = menor(g.mejorMediaMs, media);
    if (s.savedAt > g.savedAt) { g.setup = s.setup; g.savedAt = s.savedAt; }
  }
  return [...grupos.values()]
    .sort((a, b) => comparar(a.mejorMs, b.mejorMs) || comparar(a.mejorMediaMs, b.mejorMediaMs))
    .map(({ savedAt: _s, ...g }) => { void _s; return g; });
}

function menor(a: number | null, b: number | null): number | null {
  if (a == null) return b;
  if (b == null) return a;
  return Math.min(a, b);
}

/** Ascendente, con los null al final. */
function comparar(a: number | null, b: number | null): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
}
