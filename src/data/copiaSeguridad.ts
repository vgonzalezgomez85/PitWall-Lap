// Copia de seguridad de la app: todo lo guardado en el móvil, en un único
// fichero JSON, para pasarlo a otro móvil (o guardarlo) y restaurarlo.
//
//   • claves: todo lo de AsyncStorage bajo `@pitwall/` (histórico, entrenos,
//     calendario, entrenos de competición, ajustes, voz, idioma…);
//   • ficheros: lo que la app guarda en su carpeta de documentos (carreras del
//     histórico, Excel y páginas de resultados descargados, archivos subidos a
//     mano), en base64.
//
// Lógica pura: el formato, la validación y el arreglo de rutas. Leer y
// escribir el móvil lo hace `copiaSeguridadStore.ts`.

export const APP_COPIA = 'pitwall-lap';
export const FORMATO_COPIA = 1;
export const PREFIJO_CLAVES = '@pitwall/';

export interface FicheroCopia {
  /** Ruta dentro de la carpeta de documentos: «historial/5.json». */
  ruta: string;
  base64: string;
}

export interface CopiaSeguridad {
  app: typeof APP_COPIA;
  formato: number;
  /** Versión de la app que la hizo. */
  version: string;
  creada: string;
  /** Carpeta de documentos del móvil de origen («file:///…/Documents/»): las
   *  rutas guardadas que empiezan por ella se pasan a la del móvil de destino. */
  documentos: string;
  claves: Record<string, string>;
  ficheros: FicheroCopia[];
}

export function esClaveDeLaApp(clave: string): boolean {
  return clave.startsWith(PREFIJO_CLAVES);
}

/** Carpetas y ficheros de documentos que entran en la copia. */
export function entraEnLaCopia(ruta: string): boolean {
  return ruta.startsWith('historial/') || ruta.startsWith('resultados/')
    || (/^history-[^/]+\.(xlsx|html)$/).test(ruta);
}

export type ErrorCopia = 'no-es-json' | 'no-es-copia' | 'formato-nuevo';

/** Comprueba que el texto es una copia de esta app que se sabe leer. */
export function leerTextoCopia(texto: string): CopiaSeguridad | ErrorCopia {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return 'no-es-json';
  }
  if (!datos || typeof datos !== 'object') return 'no-es-copia';
  const c = datos as Partial<CopiaSeguridad>;
  if (c.app !== APP_COPIA || typeof c.formato !== 'number'
      || !c.claves || typeof c.claves !== 'object' || !Array.isArray(c.ficheros)) {
    return 'no-es-copia';
  }
  if (c.formato > FORMATO_COPIA) return 'formato-nuevo';
  const claves: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.claves)) {
    if (esClaveDeLaApp(k) && typeof v === 'string') claves[k] = v;
  }
  const ficheros = c.ficheros.filter((f): f is FicheroCopia =>
    !!f && typeof f.ruta === 'string' && typeof f.base64 === 'string'
    && entraEnLaCopia(f.ruta) && !f.ruta.includes('..'));
  return {
    app: APP_COPIA,
    formato: c.formato,
    version: typeof c.version === 'string' ? c.version : '?',
    creada: typeof c.creada === 'string' ? c.creada : '',
    documentos: typeof c.documentos === 'string' ? c.documentos : '',
    claves,
    ficheros,
  };
}

/**
 * Pasa las rutas del móvil de origen a las de este: un histórico guarda la
 * ruta completa de su Excel descargado, y la carpeta de la app cambia de un
 * móvil a otro.
 */
export function rehacerRutas(valor: string, origen: string, destino: string): string {
  if (!origen || origen === destino) return valor;
  const conBarra = (s: string) => (s.endsWith('/') ? s : `${s}/`);
  // En JSON las barras pueden ir escapadas («\/»): se cubren las dos formas.
  const o = conBarra(origen);
  const d = conBarra(destino);
  return valor.split(o).join(d).split(o.replace(/\//g, '\\/')).join(d.replace(/\//g, '\\/'));
}

export interface ResumenCopia {
  carreras: number;
  stints: number;
  eventos: number;
  entrenosCompeticion: number;
  archivos: number;
}

function largo(claves: Record<string, string>, clave: string): number {
  try {
    const v: unknown = JSON.parse(claves[clave] ?? '[]');
    return Array.isArray(v) ? v.length : 0;
  } catch {
    return 0;
  }
}

/** Lo que trae la copia, para enseñarlo antes de restaurar. */
export function resumenCopia(copia: Pick<CopiaSeguridad, 'claves'>): ResumenCopia {
  return {
    carreras: largo(copia.claves, '@pitwall/history/index/v1'),
    stints: largo(copia.claves, '@pitwall/training/index/v1'),
    eventos: largo(copia.claves, '@pitwall/calendario/v1'),
    entrenosCompeticion: largo(copia.claves, '@pitwall/entreno-competicion/index/v1'),
    archivos: largo(copia.claves, '@pitwall/resultados-archivos/v1'),
  };
}

/** «PitWall-Lap-copia-2026-12-14.json» */
export function nombreCopia(fecha: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `PitWall-Lap-copia-${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}.json`;
}
