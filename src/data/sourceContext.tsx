// Context global con la fuente de datos activa (PitWall o Infolap).
//
// El proveedor expone:
//   • source            — DataSource activo (o null antes de descubrir / si falla)
//   • raceInfo          — info estática devuelta por connect()
//   • state             — snapshot vivo (LiveState) actualizado por suscripción
//   • sinConexion       — se perdió la conexión con el cronómetro hace más de
//                         unos segundos y aún no ha vuelto (ver avisoConexion)
//   • setSource()       — la pantalla de Discovery lo llama tras connect()
//   • clearSource()     — desconecta y limpia (e.g. al volver al inicio)
//
// Las pantallas individuales (Select, MyTurn, Rest, History) leen del context.
// Para suscribirse a eventos discretos usa `useSourceEvent(handler)`.

import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';

import type {
  DataSource, LiveState, RaceInfo, RaceStatsSnapshot, SourceEvent,
} from './types';
import { emptyLiveState } from './types';
import { AvisoConexion } from './avisoConexion';
import { startKeepAlive, stopKeepAlive } from '../../modules/backgroundtts';

interface SourceContextValue {
  source: DataSource | null;
  raceInfo: RaceInfo | null;
  state: LiveState;
  sinConexion: boolean;
  setSource: (source: DataSource, raceInfo: RaceInfo) => void;
  clearSource: () => void;
  subscribeEvent: (cb: (e: SourceEvent) => void) => () => void;
  subscribeSnapshot: (cb: (s: RaceStatsSnapshot) => void) => () => void;
}

const Context = createContext<SourceContextValue | null>(null);

export function SourceProvider({ children }: { children: ReactNode }) {
  const [source, setSourceState] = useState<DataSource | null>(null);
  const [raceInfo, setRaceInfo]  = useState<RaceInfo | null>(null);
  const [state, setState]        = useState<LiveState>(emptyLiveState());
  const [sinConexion, setSinConexion] = useState(false);

  // Listeners externos a eventos: cada hook que llame subscribeEvent se
  // registra aquí; cuando llega un SourceEvent lo despachamos a todos.
  const eventListeners = useRef<Set<(e: SourceEvent) => void>>(new Set());
  const snapshotListeners = useRef<Set<(s: RaceStatsSnapshot) => void>>(new Set());

  // Suscripciones al source actual. Se renuevan al cambiar de source.
  useEffect(() => {
    if (!source) {
      setState(emptyLiveState());
      // Sin fuente activa: liberamos la sesión de audio para que iOS pueda
      // suspender la app y dormir la radio WiFi (ahorro de batería).
      stopKeepAlive();
      return;
    }
    // Con una fuente conectada arrancamos el keep-alive para que la voz
    // siga sonando con la pantalla bloqueada.
    startKeepAlive();
    const unsubState = source.onStateChange(s => setState(s));
    // Caídas de la conexión: solo se avisan si duran (ver avisoConexion).
    const aviso = new AvisoConexion();
    let vigia: ReturnType<typeof setInterval> | null = null;
    const pararVigia = () => { if (vigia) { clearInterval(vigia); vigia = null; } };
    const unsubEvent = source.onEvent(e => {
      if (e.type === 'connection-lost') {
        aviso.perdida(Date.now());
        if (!vigia) {
          vigia = setInterval(() => {
            if (aviso.revisar(Date.now())) { setSinConexion(true); pararVigia(); }
          }, 1000);
        }
      } else if (e.type === 'connection-restored') {
        pararVigia();
        if (aviso.recuperada()) setSinConexion(false);
      }
      for (const cb of eventListeners.current) cb(e);
    });
    const unsubSnap = source.onRaceStatsSnapshot(s => {
      for (const cb of snapshotListeners.current) cb(s);
    });
    return () => {
      pararVigia();
      setSinConexion(false);
      unsubState();
      unsubEvent();
      unsubSnap();
    };
  }, [source]);

  // Cleanup defensivo: si el SourceProvider se desmonta (cierre de la app,
  // recarga JS), desconectamos cualquier fuente viva para que no quede un
  // socket abierto. En force-close iOS mata el proceso y el server lo
  // detecta solo, pero esto cubre los demás casos (recarga, etc).
  const sourceForUnmountRef = useRef<DataSource | null>(null);
  sourceForUnmountRef.current = source;
  useEffect(() => {
    return () => {
      if (sourceForUnmountRef.current) {
        try { sourceForUnmountRef.current.disconnect(); } catch { /* ignore */ }
      }
    };
  }, []);

  const setSource = useCallback((src: DataSource, info: RaceInfo) => {
    // Si ya había una fuente activa, la desconectamos para que no quede
    // un socket fantasma empujando ticks en paralelo.
    setSourceState(prev => {
      if (prev && prev !== src) {
        try { prev.disconnect(); } catch { /* ignore */ }
      }
      return src;
    });
    setRaceInfo(info);
  }, []);

  const clearSource = useCallback(() => {
    if (source) {
      try { source.disconnect(); } catch { /* ignore */ }
    }
    setSourceState(null);
    setRaceInfo(null);
    setState(emptyLiveState());
  }, [source]);

  const subscribeEvent = useCallback((cb: (e: SourceEvent) => void) => {
    eventListeners.current.add(cb);
    return () => { eventListeners.current.delete(cb); };
  }, []);

  const subscribeSnapshot = useCallback((cb: (s: RaceStatsSnapshot) => void) => {
    snapshotListeners.current.add(cb);
    return () => { snapshotListeners.current.delete(cb); };
  }, []);

  const value = useMemo<SourceContextValue>(() => ({
    source, raceInfo, state, sinConexion, setSource, clearSource, subscribeEvent, subscribeSnapshot,
  }), [source, raceInfo, state, sinConexion, setSource, clearSource, subscribeEvent, subscribeSnapshot]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDataSource(): SourceContextValue {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useDataSource must be used within SourceProvider');
  return ctx;
}

/** Helper para reaccionar a un evento concreto del source. */
export function useSourceEvent(handler: (e: SourceEvent) => void): void {
  const { subscribeEvent } = useDataSource();
  // Mantenemos handler estable via ref para no resuscribir en cada render.
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    return subscribeEvent(e => ref.current(e));
  }, [subscribeEvent]);
}
