// Compartir un stint o una carrera: como CSV (fichero de texto) o como imagen
// (una tarjeta de la pantalla, capturada con react-native-view-shot). Abre el
// menú de compartir del sistema (WhatsApp, Telegram, correo, Archivos…).

import type { RefObject } from 'react';
import { Alert, type View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import { aCsv, nombreArchivo, type Celda, type Columnas } from '../data/compartir';
import type { Textos } from '../i18n';

/** false si el móvil no deja compartir (no pasa en iPhone ni Android reales). */
export async function puedeCompartir(): Promise<boolean> {
  try { return await Sharing.isAvailableAsync(); } catch { return false; }
}

export async function compartirCsv(titulo: string, filas: Celda[][], sepDecimal: string): Promise<void> {
  const fichero = new File(Paths.cache, nombreArchivo(titulo, 'csv'));
  if (fichero.exists) fichero.delete();
  fichero.write(aCsv(filas, sepDecimal));
  await Sharing.shareAsync(fichero.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle: titulo,
  });
}

export async function compartirImagen(titulo: string, vista: RefObject<View | null>): Promise<void> {
  const uri = await captureRef(vista, { format: 'png', quality: 1, result: 'tmpfile' });
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: titulo });
}

/** Pregunta cómo compartir (imagen o CSV) y lo hace; avisa si falla. */
export async function ofrecerCompartir(
  t: Textos,
  acciones: { imagen: () => Promise<void>; csv: () => Promise<void> },
): Promise<void> {
  const c = t.compartir;
  if (!(await puedeCompartir())) {
    Alert.alert(c.boton, c.noDisponible);
    return;
  }
  const hacer = (accion: () => Promise<void>) => () => {
    accion().catch(e => {
      console.warn('[compartir]', e);
      Alert.alert(t.comun.error, c.error);
    });
  };
  Alert.alert(c.boton, undefined, [
    { text: c.comoImagen, onPress: hacer(acciones.imagen) },
    { text: c.comoCsv, onPress: hacer(acciones.csv) },
    { text: t.comun.cancelar, style: 'cancel' },
  ]);
}

/** Textos de las columnas del CSV, en el idioma de la app. */
export function columnasCsv(t: Textos): Columnas {
  const c = t.compartir;
  return {
    vuelta: c.colVuelta, tiempo: c.colTiempo, mejor: c.colMejor, media: c.colMedia,
    vueltas: c.colVueltas, posicion: c.colPosicion, nombre: c.colNombre,
    tiempoTotal: c.colTiempoTotal, mangas: c.colMangas, fecha: c.colFecha,
    pista: t.coche.pista, modelo: t.coche.modelo, motor: t.coche.motor,
    neumatico: t.coche.neumatico, llanta: t.coche.llanta, corona: t.coche.corona, pinon: t.coche.pinon,
  };
}
