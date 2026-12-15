// Tiempos en la pantalla bloqueada: qué se enseña en la Live Activity y la
// Dynamic Island del iPhone, y en la notificación fija de Android. Lógica
// pura: a partir del LiveState saca los textos ya formateados (los mismos
// tiempos truncados que la pantalla y la voz) y decide cuándo merece la pena
// mandarlos al sistema, que no hace falta en cada tic del reloj.

import type { LiveState } from './types';
import type { Textos } from '../i18n';
import { fmtTiempo } from '../ui/formatoTiempo';

export interface DatosPantallaBloqueada {
  /** Nombre de la carrera o del entreno. */
  titulo: string;
  /** «Manga 3 · Carril 2», «Descansas esta manga», «Carrera terminada»… */
  estado: string;
  /** Última vuelta («7.81») o null si aún no hay. */
  ultima: string | null;
  mejor: string | null;
  /** «P3/12» o null sin posición. */
  posicion: string | null;
  vueltas: number;
  /** Hora (epoch ms) a la que acaba la manga, para que el sistema cuente
   *  hacia atrás solo. null si no se sabe o la manga está parada. */
  finMs: number | null;
  /** Tiempo que queda, fijo («2:15»), para cuando la manga está en pausa. */
  restante: string | null;
}

/** «2:15» (minutos y segundos, redondeando hacia arriba como un reloj). */
export function fmtRestante(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function textoEstado(s: LiveState, t: Textos): string {
  const b = t.bloqueo;
  switch (s.status) {
    case 'my-turn': {
      const partes: string[] = [];
      if (s.currentMangaNum != null) partes.push(b.manga(s.currentMangaNum));
      if (s.myLane != null) partes.push(t.comun.carril(s.myLane));
      if (s.estadoManga === 'pausada') partes.push(b.enPausa);
      return partes.length ? partes.join(' · ') : b.enPista;
    }
    case 'resting':
      return s.isFinal ? b.terminaste : b.descansas;
    case 'race-finished':
      return b.terminada;
    case 'disconnected':
      return b.sinConexion;
    default:
      return b.esperando;
  }
}

/** Los datos para la pantalla bloqueada; `ahora` es Date.now() (inyectable en los tests). */
export function datosPantallaBloqueada(
  s: LiveState, titulo: string, t: Textos, ahora: number,
): DatosPantallaBloqueada {
  const corre = s.status === 'my-turn' || s.status === 'resting';
  const conTiempo = corre && s.remainingMs != null && s.remainingMs > 0;
  const pausada = s.estadoManga === 'pausada';
  return {
    titulo,
    estado: textoEstado(s, t),
    ultima: s.lastLapMs != null ? fmtTiempo(s.lastLapMs) : null,
    mejor: s.bestLapMs != null ? fmtTiempo(s.bestLapMs) : null,
    posicion: s.position != null
      ? (s.totalParticipants != null ? `P${s.position}/${s.totalParticipants}` : `P${s.position}`)
      : null,
    vueltas: s.lapCount,
    finMs: conTiempo && !pausada ? Math.round(ahora + (s.remainingMs as number)) : null,
    restante: conTiempo ? fmtRestante(s.remainingMs as number) : null,
  };
}

/** Margen con el que se da por buena la hora de fin ya enviada: el reloj del
 *  servidor llega a saltos y no hace falta corregir cada pocos ms. */
export const MARGEN_FIN_MS = 2000;

/**
 * ¿Hay que mandar los datos nuevos al sistema? Solo si cambia algo visible:
 * la hora de fin se tolera con un margen y el «restante» fijo solo cuenta en
 * pausa (con la manga en marcha lo cuenta el propio sistema).
 */
export function cambiaLoVisible(
  antes: DatosPantallaBloqueada | null, ahora: DatosPantallaBloqueada,
): boolean {
  if (!antes) return true;
  if (antes.titulo !== ahora.titulo || antes.estado !== ahora.estado
    || antes.ultima !== ahora.ultima || antes.mejor !== ahora.mejor
    || antes.posicion !== ahora.posicion || antes.vueltas !== ahora.vueltas) return true;
  if ((antes.finMs == null) !== (ahora.finMs == null)) return true;
  if (antes.finMs != null && ahora.finMs != null
    && Math.abs(antes.finMs - ahora.finMs) > MARGEN_FIN_MS) return true;
  if (ahora.finMs == null && antes.restante !== ahora.restante) return true;
  return false;
}

/** Línea principal de la notificación de Android: «P3/12 · Última 7.81». */
export function lineaPrincipal(d: DatosPantallaBloqueada, t: Textos): string {
  const partes: string[] = [];
  if (d.posicion) partes.push(d.posicion);
  if (d.ultima) partes.push(`${t.bloqueo.ultima} ${d.ultima}`);
  return partes.length ? partes.join(' · ') : d.estado;
}

/** Segunda línea: «Manga 3 · Carril 2 · Mejor 7.64 · 45 vueltas». */
export function lineaSecundaria(d: DatosPantallaBloqueada, t: Textos): string {
  const partes: string[] = [];
  if (d.posicion || d.ultima) partes.push(d.estado);
  if (d.mejor) partes.push(`${t.bloqueo.mejor} ${d.mejor}`);
  if (d.vueltas > 0) partes.push(t.bloqueo.vueltas(d.vueltas));
  if (d.finMs == null && d.restante) partes.push(`${t.bloqueo.quedan} ${d.restante}`);
  return partes.length ? partes.join(' · ') : d.titulo;
}
