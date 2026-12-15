// Mi progreso: cómo mejoras, con lo que ya está en el móvil.
//
//   • Entrenos por pista: récord y mejor media limpia, la evolución de stint
//     en stint (mejor vuelta y media limpia) y la regularidad de cada uno.
//   • Carreras del histórico: tu posición, mejor vuelta y media en cada una.
//
// Los cálculos, en `data/progreso.ts`.

import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { getSnapshot, listHistory } from '../data/historyStore';
import { miResultado, progresoPista, type ProgresoPista, type ResultadoCarrera } from '../data/progreso';
import { pistasDe, stintsDePista, ultimoStint } from '../data/setupsPista';
import { getStint, listStints, stintSetupLabel, type Stint, type StintMeta } from '../data/trainingStore';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import Card from '../ui/Card';
import Chip from '../ui/Chip';
import { fmtTiempo } from '../ui/formatoTiempo';
import LapChart from '../ui/LapChart';
import Section from '../ui/Section';
import Stat from '../ui/Stat';
import { colors, spacing, type } from '../ui/theme';
import type { RootStackParamList } from '../navigation';

type Props = NativeStackScreenProps<RootStackParamList, 'Progreso'>;

interface FilaCarrera {
  clave: string;
  nombre: string;
  fecha: string;
  resultado: ResultadoCarrera | null;
}

function fecha(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export default function ProgresoScreen({ navigation }: Props) {
  const { t, locale } = useIdioma();
  const p = t.progreso;
  const [metas, setMetas] = useState<StintMeta[] | null>(null);
  const [pista, setPista] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<ProgresoPista | null>(null);
  const [carreras, setCarreras] = useState<FilaCarrera[] | null>(null);
  // La elegida, para el efecto de foco (que no se rehace al cambiarla).
  const pistaRef = useRef(pista);
  pistaRef.current = pista;

  const cargarPista = useCallback(async (lista: StintMeta[], elegida: string) => {
    const completos = await Promise.all(stintsDePista(lista, elegida).map(s => getStint(s.id)));
    setProgreso(progresoPista(completos.filter((s): s is Stint => s != null), elegida));
  }, []);

  useFocusEffect(useCallback(() => {
    let vivo = true;
    void (async () => {
      const lista = await listStints();
      if (!vivo) return;
      setMetas(lista);
      const pistas = pistasDe(lista);
      // La de antes si sigue; si no, la del último stint con pista.
      const antes = pistaRef.current;
      const elegida = (antes && pistas.includes(antes) ? antes : null)
        ?? ultimoStint(lista.filter(s => s.setup.track?.trim()))?.setup.track?.trim()
        ?? null;
      const conNombre = elegida ? pistas.find(x => x.toLowerCase() === elegida.toLowerCase()) ?? elegida : null;
      setPista(conNombre);
      if (conNombre) await cargarPista(lista, conNombre);

      const filas: FilaCarrera[] = [];
      for (const e of await listHistory()) {
        const snap = await getSnapshot(e.clave);
        filas.push({
          clave: e.clave, nombre: e.name, fecha: e.finishedAt || e.savedAt,
          resultado: snap ? miResultado(snap) : null,
        });
      }
      if (vivo) setCarreras(filas.sort((a, b) => b.fecha.localeCompare(a.fecha)));
    })();
    return () => { vivo = false; };
  }, [cargarPista]));

  function elegirPista(nueva: string) {
    setPista(nueva);
    setProgreso(null);
    if (metas) void cargarPista(metas, nueva);
  }

  const pistas = metas ? pistasDe(metas) : [];
  // Para la gráfica, los stints con mejor vuelta y media limpia.
  const conDatos = progreso?.puntos.filter(x => x.mejorMs != null && x.mediaLimpiaMs != null) ?? [];
  const mejorPuesto = carreras?.reduce<FilaCarrera | null>((m, c) =>
    c.resultado && (!m?.resultado || c.resultado.posicion < m.resultado.posicion) ? c : m, null) ?? null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.contenido}>
      <BackButton />
      <Text style={styles.titulo}>{p.titulo}</Text>

      <Section title={p.entrenos}>
        {metas == null ? (
          <Text style={type.caption}>{t.comun.cargando}</Text>
        ) : pistas.length === 0 ? (
          <Text style={type.caption}>{p.sinPistas}</Text>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {pistas.map(x => (
                <Chip key={x} label={x} active={pista === x} onPress={() => elegirPista(x)} />
              ))}
            </ScrollView>

            {progreso && (
              <>
                <Card style={styles.tarjeta}>
                  <View style={styles.fila}>
                    <Stat
                      label={p.record}
                      value={fmtTiempo(progreso.record?.mejorMs)}
                      color={colors.best}
                      sub={progreso.record ? fecha(progreso.record.fecha, locale) : undefined}
                    />
                    <Stat
                      label={p.mejorMedia}
                      value={fmtTiempo(progreso.mejorMedia?.mediaLimpiaMs)}
                      sub={progreso.mejorMedia ? fecha(progreso.mejorMedia.fecha, locale) : undefined}
                    />
                  </View>
                  {progreso.record && stintSetupLabel(progreso.record.setup) !== '' && (
                    <Text style={[type.caption, styles.setupRecord]}>{stintSetupLabel(progreso.record.setup)}</Text>
                  )}
                </Card>

                {conDatos.length >= 2 ? (
                  <LapChart
                    series={[
                      { label: p.graficaMejor, color: colors.best, laps: conDatos.map(x => x.mejorMs!) },
                      { label: p.graficaMedia, color: colors.accent, laps: conDatos.map(x => x.mediaLimpiaMs!) },
                    ]}
                    ejeInicio={fecha(conDatos[0]!.fecha, locale)}
                    ejeFin={fecha(conDatos[conDatos.length - 1]!.fecha, locale)}
                    nota={p.notaGrafica}
                    mediaMovil={false}
                  />
                ) : (
                  <Text style={[type.caption, styles.nota]}>{p.pocosDatos}</Text>
                )}

                {[...progreso.puntos].reverse().map(x => (
                  <TouchableOpacity key={x.id} style={styles.filaLista} onPress={() => navigation.push('StintDetail', { id: x.id })}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.filaTitulo}>
                        {fecha(x.fecha, locale)}{stintSetupLabel(x.setup) ? ` · ${stintSetupLabel(x.setup)}` : ''}
                      </Text>
                      <Text style={styles.filaDatos}>
                        {t.comun.vueltas(x.vueltas)} · {t.comun.mejor(fmtTiempo(x.mejorMs))}
                        {x.mediaLimpiaMs != null && ` · ${p.graficaMedia.toLowerCase()} ${fmtTiempo(x.mediaLimpiaMs)}`}
                        {x.regularidadMs != null && ` · ±${fmtTiempo(x.regularidadMs)}`}
                      </Text>
                    </View>
                    {progreso.record?.id === x.id && <Text style={styles.estrella}>★</Text>}
                  </TouchableOpacity>
                ))}
              </>
            )}
          </>
        )}
      </Section>

      <Section title={p.carreras}>
        {carreras == null ? (
          <Text style={type.caption}>{t.comun.cargando}</Text>
        ) : carreras.length === 0 ? (
          <Text style={type.caption}>{p.sinCarreras}</Text>
        ) : (
          <>
            {mejorPuesto?.resultado && (
              <Card style={styles.tarjeta}>
                <Stat
                  label={p.mejorResultado}
                  value={`P${mejorPuesto.resultado.posicion} / ${mejorPuesto.resultado.total}`}
                  color={colors.accent}
                  sub={`${mejorPuesto.nombre} · ${fecha(mejorPuesto.fecha, locale)}`}
                />
              </Card>
            )}
            {carreras.map(c => (
              <TouchableOpacity key={c.clave} style={styles.filaLista} onPress={() => navigation.push('HistoryDetail', { clave: c.clave })}>
                <Text style={styles.puesto}>{c.resultado ? `P${c.resultado.posicion}` : '—'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.filaTitulo} numberOfLines={1}>{c.nombre}</Text>
                  <Text style={styles.filaDatos}>
                    {fecha(c.fecha, locale)}
                    {c.resultado && ` · ${c.resultado.posicion}/${c.resultado.total}`}
                    {c.resultado && ` · ${t.comun.mejor(fmtTiempo(c.resultado.mejorMs))}`}
                    {c.resultado?.mediaMs != null && ` · ${t.comun.media(fmtTiempo(c.resultado.mediaMs))}`}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
            <Text style={[type.caption, styles.nota]}>{p.notaCarreras}</Text>
          </>
        )}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  contenido: { padding: spacing.xl, paddingBottom: spacing.xxl },
  titulo: { ...type.title, marginTop: 4, marginBottom: spacing.sm },
  chips: { gap: spacing.sm, paddingBottom: spacing.sm },
  tarjeta: { marginTop: spacing.sm },
  fila: { flexDirection: 'row', gap: spacing.lg },
  setupRecord: { marginTop: spacing.sm },
  nota: { marginTop: spacing.md },
  filaLista: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.surface, borderRadius: 8, paddingVertical: 12, paddingHorizontal: 14, marginTop: 8,
  },
  filaTitulo: { color: colors.text, fontSize: 15, fontWeight: '600' },
  filaDatos: { color: '#cfd5dc', fontSize: 12, marginTop: 3 },
  estrella: { color: colors.best, fontSize: 18 },
  puesto: { color: colors.accent, fontSize: 18, fontWeight: '800', width: 40 },
});
