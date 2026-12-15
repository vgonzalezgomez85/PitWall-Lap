// Manda los tiempos a la pantalla bloqueada (Live Activity / Dynamic Island en
// iOS, notificación fija en Android) mientras hay una fuente conectada y el
// ajuste está encendido. Solo cuando cambia algo visible: la cuenta atrás de
// la manga la lleva el propio sistema.

import { useEffect, useRef } from 'react';

import { fijarTiemposBloqueo, type TiemposBloqueo } from '../../modules/backgroundtts';
import { useAjustes } from './AjustesContext';
import { useDataSource } from './sourceContext';
import {
  cambiaLoVisible, datosPantallaBloqueada, lineaPrincipal, lineaSecundaria,
  type DatosPantallaBloqueada,
} from './pantallaBloqueada';
import { useIdioma } from '../i18n/IdiomaContext';
import type { Textos } from '../i18n';

function aNativo(d: DatosPantallaBloqueada, t: Textos): TiemposBloqueo {
  return {
    titulo: lineaPrincipal(d, t),
    texto: lineaSecundaria(d, t),
    carrera: d.titulo,
    estado: d.estado,
    ultima: d.ultima ?? '',
    mejor: d.mejor ?? '',
    posicion: d.posicion ?? '',
    vueltas: d.vueltas > 0 ? t.bloqueo.vueltas(d.vueltas) : '',
    restante: d.restante ?? '',
    finMs: d.finMs ?? 0,
    etUltima: t.bloqueo.ultima,
    etMejor: t.bloqueo.mejor,
    etQuedan: t.bloqueo.quedan,
  };
}

export function usePantallaBloqueada(): void {
  const { source, raceInfo, state } = useDataSource();
  const { ajustes, listo } = useAjustes();
  const { t } = useIdioma();
  const enviado = useRef<DatosPantallaBloqueada | null>(null);

  const activa = !!source && listo && ajustes.pantallaBloqueada;

  useEffect(() => {
    if (!activa) return;
    const d = datosPantallaBloqueada(state, raceInfo?.name ?? 'PitWall Lap', t, Date.now());
    if (!cambiaLoVisible(enviado.current, d)) return;
    enviado.current = d;
    fijarTiemposBloqueo(aNativo(d, t));
  }, [activa, state, raceInfo, t]);

  // Al desconectar o apagar el ajuste se quita (y al cerrar la app).
  useEffect(() => {
    if (!activa) return;
    return () => {
      enviado.current = null;
      fijarTiemposBloqueo(null);
    };
  }, [activa]);
}
