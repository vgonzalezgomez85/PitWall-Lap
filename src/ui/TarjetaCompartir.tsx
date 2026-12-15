// Tarjetas que se comparten como imagen: un stint (o varios comparados) y la
// clasificación de una carrera. Se dibujan fuera de la pantalla, solo para
// capturarlas (`ui/compartir.ts`): con el estilo de la app, de ancho fijo, y
// con todo lo que en pantalla va en una lista con scroll.

import { forwardRef, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import type { RaceStatsSnapshot } from '../data/types';
import { useIdioma } from '../i18n/IdiomaContext';
import { fmtTiempo } from './formatoTiempo';
import LapChart, { type ChartSeries } from './LapChart';
import { colors } from './theme';

/** Ancho de la imagen (en puntos; se captura a la densidad del móvil). */
const ANCHO = 380;
/** Más filas no caben en una imagen legible en el móvil de quien la recibe. */
const MAX_FILAS_CARRERA = 40;

/** Contenedor fuera de la pantalla: se dibuja, pero no se ve ni se toca. */
export function FueraDePantalla({ children }: { children: ReactNode }) {
  return (
    <View style={styles.fuera} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {children}
    </View>
  );
}

const Marco = forwardRef<View, { titulo: string; subtitulo?: string; children: ReactNode }>(
  function Marco({ titulo, subtitulo, children }, ref) {
    return (
      <View ref={ref} collapsable={false} style={styles.marco}>
        <Text style={styles.titulo}>{titulo}</Text>
        {!!subtitulo && <Text style={styles.subtitulo}>{subtitulo}</Text>}
        {children}
        <View style={styles.pie}>
          <Image source={require('../../assets/logo-pitwall.png')} style={styles.logo} resizeMode="contain" />
          <Text style={styles.pieTexto}>PitWall Lap</Text>
        </View>
      </View>
    );
  },
);

export interface StintEnTarjeta {
  etiqueta: string;
  color: string;
  lapTimes: number[];
  bestMs: number | null;
  avgMs: number | null;
}

export const TarjetaStints = forwardRef<View, {
  titulo: string;
  subtitulo?: string;
  stints: StintEnTarjeta[];
}>(function TarjetaStints({ titulo, subtitulo, stints }, ref) {
  const { t } = useIdioma();
  const series: ChartSeries[] = stints.map(s => ({ label: s.etiqueta, color: s.color, laps: s.lapTimes }));
  return (
    <Marco ref={ref} titulo={titulo} subtitulo={subtitulo}>
      <LapChart series={series} />
      {stints.map((s, i) => (
        <View key={i} style={styles.fila}>
          <View style={[styles.punto, { backgroundColor: s.color }]} />
          <View style={{ flex: 1 }}>
            {stints.length > 1 && <Text style={styles.nombre} numberOfLines={1}>{s.etiqueta}</Text>}
            <Text style={styles.datos}>
              {t.comun.vueltas(s.lapTimes.length)} · {t.comun.mejor(fmtTiempo(s.bestMs))} · {t.comun.media(fmtTiempo(s.avgMs))}
            </Text>
          </View>
        </View>
      ))}
    </Marco>
  );
});

export const TarjetaCarrera = forwardRef<View, {
  snap: Pick<RaceStatsSnapshot, 'name' | 'standings'>;
  subtitulo: string;
}>(function TarjetaCarrera({ snap, subtitulo }, ref) {
  const { t } = useIdioma();
  const filas = [...snap.standings].sort((a, b) => a.position - b.position);
  const visibles = filas.slice(0, MAX_FILAS_CARRERA);
  return (
    <Marco ref={ref} titulo={snap.name} subtitulo={subtitulo}>
      {visibles.map(s => (
        <View key={`${s.entityType}-${s.entityId}`} style={[styles.filaCarrera, { borderLeftColor: s.color ?? '#8b949e' }]}>
          <Text style={styles.posicion}>{s.position}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.nombre} numberOfLines={1}>{s.name}</Text>
            <Text style={styles.datos}>
              {t.comun.vueltas(s.totalLaps)} · {t.comun.mejor(fmtTiempo(s.bestLapMs))}
              {s.avgLapMs != null && ` · ${t.comun.media(fmtTiempo(s.avgLapMs))}`}
            </Text>
          </View>
        </View>
      ))}
      {filas.length > visibles.length && (
        <Text style={styles.mas}>+{filas.length - visibles.length}</Text>
      )}
    </Marco>
  );
});

const styles = StyleSheet.create({
  fuera: { position: 'absolute', left: -10_000, top: 0, width: ANCHO },
  marco: { width: ANCHO, backgroundColor: '#0a0d13', padding: 20 },
  titulo: { color: colors.text, fontSize: 22, fontWeight: '800' },
  subtitulo: { color: colors.textMuted, fontSize: 13, marginTop: 4, marginBottom: 12 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  punto: { width: 10, height: 10, borderRadius: 5 },
  nombre: { color: colors.text, fontSize: 15, fontWeight: '600' },
  datos: { color: '#cfd5dc', fontSize: 13, marginTop: 2 },
  filaCarrera: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.surface, borderRadius: 8, borderLeftWidth: 4,
    paddingVertical: 10, paddingHorizontal: 12, marginTop: 6,
  },
  posicion: { color: colors.accent, fontSize: 20, fontWeight: '800', width: 28 },
  mas: { color: colors.textMuted, fontSize: 13, marginTop: 8, textAlign: 'center' },
  pie: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  logo: { width: 110, height: 110 / (718 / 140) },
  pieTexto: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
});
