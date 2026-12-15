// Resumen hablado al acabar la manga: «Manga 3: 42 vueltas, mejor 7 81,
// media 7 96, has ganado una posición». Va detrás del aviso de fin («Fin de la
// manga, tercero»), que ya dice la posición final.
//
// Los datos los acumula el motor de voz durante la manga (no la fuente), así
// que vale igual con PitWall, TicTac y Radio.

import type { TextosVoz } from '../i18n';
import { mediaAnunciable } from './avisos';

export interface DatosManga {
  mangaNum: number | null;
  /** Vueltas completadas en la manga (las que da el cronómetro). */
  vueltas: number;
  /** Tiempos de las vueltas que cuentan para la media (sin salidas ni primer paso). */
  tiemposValidos: number[];
  /** Posición al empezar la manga y al acabarla (null si la fuente no la da). */
  posInicio: number | null;
  posFin: number | null;
}

/** La frase, o null si no hay nada que resumir (ninguna vuelta). */
export function resumenManga(d: DatosManga, v: TextosVoz, tiempo: (ms: number) => string): string | null {
  if (d.vueltas <= 0) return null;
  const partes: string[] = [v.resumenVueltas(d.vueltas)];
  if (d.tiemposValidos.length > 0) partes.push(v.resumenMejor(tiempo(Math.min(...d.tiemposValidos))));
  // Con una sola vuelta, la media es esa vuelta: no se repite.
  if (mediaAnunciable(d.tiemposValidos.length)) {
    const media = d.tiemposValidos.reduce((a, b) => a + b, 0) / d.tiemposValidos.length;
    partes.push(v.resumenMedia(tiempo(Math.round(media))));
  }
  if (d.posInicio != null && d.posFin != null && d.posInicio !== d.posFin) {
    // Posición menor = mejor: de 4.º a 3.º se gana una.
    const diferencia = d.posInicio - d.posFin;
    partes.push(diferencia > 0 ? v.posicionesGanadas(diferencia) : v.posicionesPerdidas(-diferencia));
  }
  const cuerpo = partes.join(', ');
  return d.mangaNum != null ? `${v.resumenManga(d.mangaNum)}: ${cuerpo}` : cuerpo;
}
