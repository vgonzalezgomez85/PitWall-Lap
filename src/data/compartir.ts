// Datos para compartir un stint o una carrera como CSV (se abre en Excel,
// Numbers o Google Sheets). Lógica pura: los textos de las columnas llegan
// traducidos y el fichero lo escribe `ui/compartir.ts`.
//
// Separadores como los espera Excel en cada idioma: con coma decimal (es, ca,
// fr…) las columnas van con «;»; con punto decimal (en), con «,».

import type { RaceStatsSnapshot } from './types';
import type { StintSetup } from './trainingStore';

export type Celda = string | number | null | undefined;

export interface Columnas {
  vuelta: string;
  tiempo: string;
  mejor: string;
  media: string;
  vueltas: string;
  posicion: string;
  nombre: string;
  tiempoTotal: string;
  mangas: string;
  fecha: string;
  /** Etiquetas de los datos del coche, en el orden en que se escriben. */
  pista: string;
  modelo: string;
  motor: string;
  neumatico: string;
  llanta: string;
  corona: string;
  pinon: string;
}

/** Milisegundos → segundos con 3 decimales («7,812» o «7.812»). */
export function segundos(ms: number | null | undefined, sepDecimal: string): string {
  if (ms == null || !Number.isFinite(ms)) return '';
  return (ms / 1000).toFixed(3).replace('.', sepDecimal);
}

/** Tabla → texto CSV. Con BOM, para que Excel lea bien los acentos. */
export function aCsv(filas: Celda[][], sepDecimal: string): string {
  const sep = sepDecimal === ',' ? ';' : ',';
  const celda = (c: Celda): string => {
    if (c == null) return '';
    const s = typeof c === 'number' ? String(c).replace('.', sepDecimal) : c;
    return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + filas.map(f => f.map(celda).join(sep)).join('\r\n') + '\r\n';
}

export interface StintParaCompartir {
  etiqueta: string;
  /** Fecha ya formateada. */
  fecha: string;
  setup: StintSetup;
  lapTimes: number[];
  bestMs: number | null;
  avgMs: number | null;
}

/**
 * Uno o varios stints (comparados): una columna de tiempos por stint, y con
 * uno solo, arriba su pista y los datos del coche.
 */
export function filasStints(stints: StintParaCompartir[], c: Columnas, sepDecimal: string): Celda[][] {
  const filas: Celda[][] = [];
  const unico = stints.length === 1 ? stints[0] : undefined;
  if (unico) {
    filas.push([c.fecha, unico.fecha]);
    const datos: [string, string | undefined][] = [
      [c.pista, unico.setup.track], [c.modelo, unico.setup.carModel], [c.motor, unico.setup.motor],
      [c.neumatico, unico.setup.tire], [c.llanta, unico.setup.rim], [c.corona, unico.setup.crown],
      [c.pinon, unico.setup.pinion],
    ];
    for (const [etiqueta, valor] of datos) if (valor?.trim()) filas.push([etiqueta, valor.trim()]);
    filas.push([]);
  }
  filas.push([c.vuelta, ...stints.map(s => (unico ? c.tiempo : s.etiqueta))]);
  const max = Math.max(0, ...stints.map(s => s.lapTimes.length));
  for (let i = 0; i < max; i++) {
    filas.push([i + 1, ...stints.map(s => segundos(s.lapTimes[i], sepDecimal))]);
  }
  filas.push([]);
  filas.push([c.mejor, ...stints.map(s => segundos(s.bestMs, sepDecimal))]);
  filas.push([c.media, ...stints.map(s => segundos(s.avgMs, sepDecimal))]);
  filas.push([c.vueltas, ...stints.map(s => s.lapTimes.length)]);
  return filas;
}

/** La clasificación de una carrera del histórico. `fecha` ya formateada. */
export function filasCarrera(
  snap: Pick<RaceStatsSnapshot, 'name' | 'standings'>,
  fecha: string,
  c: Columnas,
  sepDecimal: string,
): Celda[][] {
  return [
    [snap.name],
    [c.fecha, fecha],
    [],
    [c.posicion, c.nombre, c.vueltas, c.mejor, c.media, c.tiempoTotal, c.mangas],
    ...[...snap.standings]
      .sort((a, b) => a.position - b.position)
      .map(s => [
        s.position, s.name, s.totalLaps,
        segundos(s.bestLapMs, sepDecimal), segundos(s.avgLapMs, sepDecimal),
        segundos(s.totalTimeMs, sepDecimal), s.mangasRaced,
      ]),
  ];
}

/** Nombre de fichero a partir de un título: sin lo que no vale en un nombre. */
export function nombreArchivo(titulo: string, extension: string): string {
  const limpio = titulo.normalize('NFC').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `${(limpio || 'PitWall').slice(0, 80)}.${extension}`;
}
