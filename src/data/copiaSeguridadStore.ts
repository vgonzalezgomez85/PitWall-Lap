// Copia de seguridad: crearla desde lo guardado en el móvil y restaurarla.
// El formato y sus reglas, en `copiaSeguridad.ts`.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

import { cancelarAvisos, programarAvisos } from './avisos';
import type { AvisoId, Evento } from './calendario';
import { listEventos } from './calendarioStore';
import {
  APP_COPIA, FORMATO_COPIA, entraEnLaCopia, esClaveDeLaApp, leerTextoCopia, nombreCopia, rehacerRutas,
  type CopiaSeguridad, type ErrorCopia, type FicheroCopia,
} from './copiaSeguridad';

const CLAVE_CALENDARIO = '@pitwall/calendario/v1';

/** Ficheros de la carpeta de documentos que van en la copia, con su ruta relativa. */
function ficherosDeLaApp(): { ruta: string; fichero: File }[] {
  const salida: { ruta: string; fichero: File }[] = [];
  const recorrer = (dir: Directory, prefijo: string) => {
    for (const item of dir.list()) {
      const ruta = `${prefijo}${item.name}`;
      if (item instanceof Directory) {
        if (entraEnLaCopia(`${ruta}/`)) recorrer(item, `${ruta}/`);
      } else if (entraEnLaCopia(ruta)) {
        salida.push({ ruta, fichero: item });
      }
    }
  };
  recorrer(Paths.document, '');
  return salida;
}

/** Lo guardado ahora en el móvil, como copia. */
async function copiaDeAhora(version: string): Promise<CopiaSeguridad> {
  const todas = await AsyncStorage.getAllKeys();
  const pares = await AsyncStorage.multiGet(todas.filter(esClaveDeLaApp));
  const claves: Record<string, string> = {};
  for (const [k, v] of pares) if (v != null) claves[k] = v;

  const ficheros: FicheroCopia[] = [];
  for (const { ruta, fichero } of ficherosDeLaApp()) {
    try {
      ficheros.push({ ruta, base64: await fichero.base64() });
    } catch (e) {
      console.warn('[copia] no se pudo leer', ruta, e);
    }
  }

  return {
    app: APP_COPIA,
    formato: FORMATO_COPIA,
    version,
    creada: new Date().toISOString(),
    documentos: Paths.document.uri,
    claves,
    ficheros,
  };
}

/** Hace la copia y la deja en un fichero temporal. Devuelve su dirección. */
export async function crearCopia(version: string): Promise<string> {
  const copia = await copiaDeAhora(version);
  const destino = new File(Paths.cache, nombreCopia(new Date()));
  if (destino.exists) destino.delete();
  destino.write(JSON.stringify(copia));
  return destino.uri;
}

/** Lee el fichero elegido por el usuario. */
export async function leerCopia(uri: string): Promise<CopiaSeguridad | ErrorCopia> {
  return leerTextoCopia(await new File(uri).text());
}

/**
 * Cambia todo lo guardado en este móvil por lo de la copia: lo que hubiera y
 * no esté en la copia se pierde. Los avisos del calendario se vuelven a
 * programar, que en otro móvil no existen.
 */
export async function restaurarCopia(
  copia: CopiaSeguridad,
  cuerpoAviso: (evento: Evento, aviso: AvisoId) => string,
): Promise<void> {
  // Lo de ahora, por si algo falla a mitad: se vuelve a dejar como estaba.
  const anterior = await copiaDeAhora('anterior');
  try {
    await ponerCopia(copia);
  } catch (e) {
    console.warn('[copia] falló la restauración, se deja lo de antes', e);
    await ponerCopia(anterior).catch(e2 => console.warn('[copia] tampoco se pudo dejar lo de antes', e2));
    throw e;
  }

  // Avisos del calendario: los de antes se cancelan y los de la copia se
  // programan de nuevo (sus ids son de otro móvil).
  await cancelarAvisos(eventosDe(anterior).flatMap(e => e.notificaciones ?? []));
  const eventos = await listEventos();
  for (const evento of eventos) {
    evento.notificaciones = await programarAvisos(evento, aviso => cuerpoAviso(evento, aviso));
  }
  if (eventos.length > 0) await AsyncStorage.setItem(CLAVE_CALENDARIO, JSON.stringify(eventos));
}

function eventosDe(copia: CopiaSeguridad): Evento[] {
  try {
    const v: unknown = JSON.parse(copia.claves[CLAVE_CALENDARIO] ?? '[]');
    return Array.isArray(v) ? (v as Evento[]) : [];
  } catch {
    return [];
  }
}

/** Borra lo de la app y pone lo de la copia (claves y ficheros). */
async function ponerCopia(copia: CopiaSeguridad): Promise<void> {
  // 1. Fuera lo de ahora: claves y ficheros.
  const todas = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(todas.filter(esClaveDeLaApp));
  for (const { fichero } of ficherosDeLaApp()) {
    try { fichero.delete(); } catch { /* ya no está */ }
  }

  // 2. Los ficheros de la copia.
  for (const f of copia.ficheros) {
    const partes = f.ruta.split('/');
    const nombre = partes.pop();
    if (!nombre) continue;
    let dir = Paths.document;
    for (const carpeta of partes) {
      dir = new Directory(dir, carpeta);
      if (!dir.exists) dir.create({ idempotent: true });
    }
    new File(dir, nombre).write(f.base64, { encoding: 'base64' });
  }

  // 3. Las claves, con las rutas pasadas a la carpeta de este móvil.
  const destino = Paths.document.uri;
  await AsyncStorage.multiSet(
    Object.entries(copia.claves).map(([k, v]) => [k, rehacerRutas(v, copia.documentos, destino)]),
  );
}
