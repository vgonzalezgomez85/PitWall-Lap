// Listado de stints de entrenamiento guardados localmente.
//
// Permite abrir un stint para ver su gráfica, o seleccionar varios y
// compararlos superpuestos en una sola gráfica. Se filtra por pista y, con una
// pista elegida, arriba salen los setups que mejor han ido en ella.

import { useCallback, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { pistasDe, rankingSetups, stintsDePista } from '../data/setupsPista';
import { listStints, stintSetupLabel, type StintMeta } from '../data/trainingStore';
import Chip from '../ui/Chip';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import type { RootStackParamList } from '../navigation';
import { colors } from '../ui/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Training'>;

function fmt(ms: number | null): string {
  if (ms == null) return '—';
  const cs = Math.round(ms / 10);
  return `${Math.floor(cs / 100)}.${String(cs % 100).padStart(2, '0')}`;
}

function formatDate(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale, {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

export default function TrainingScreen({ navigation }: Props) {
  const [stints, setStints] = useState<StintMeta[] | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  /** Pista elegida en el filtro (null = todas). */
  const [pista, setPista] = useState<string | null>(null);
  const { t, locale } = useIdioma();

  const pistas = stints ? pistasDe(stints) : [];
  // Si la pista elegida ya no existe (se borró su último stint), se vuelve a todas.
  const pistaActiva = pista != null && pistas.includes(pista) ? pista : null;
  const visibles = stints ? stintsDePista(stints, pistaActiva) : [];
  const ranking = pistaActiva != null && stints ? rankingSetups(stints, pistaActiva).slice(0, 3) : [];

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      listStints().then(list => { if (!cancelled) setStints(list); });
      return () => { cancelled = true; };
    }, []),
  );

  function toggleSelect(id: string) {
    setSelected(prev =>
      prev.includes(id)
        ? prev.filter(x => x !== id)
        : prev.length >= 4 ? prev : [...prev, id],
    );
  }

  function openOne(id: string) {
    navigation.push('StintDetail', { id });
  }

  function openComparison() {
    if (selected.length < 2) return;
    const [first, ...rest] = selected;
    if (!first) return;
    navigation.push('StintDetail', { id: first, compareIds: rest });
  }

  return (
    <View style={styles.root}>
      <BackButton />
      <View style={styles.headerRow}>
        <Text style={styles.title}>{t.entrenos.titulo}</Text>
        {stints != null && stints.length >= 2 && (
          <TouchableOpacity
            onPress={() => { setCompareMode(m => !m); setSelected([]); }}
          >
            <Text style={styles.compareToggle}>
              {compareMode ? t.comun.cancelar : t.entrenos.comparar}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {stints === null ? (
        <Text style={styles.empty}>{t.comun.cargando}</Text>
      ) : stints.length === 0 ? (
        <Text style={styles.empty}>{t.entrenos.vacio}</Text>
      ) : (
        <>
          {compareMode && (
            <Text style={styles.hint}>{t.entrenos.selecciona(selected.length)}</Text>
          )}
          <FlatList
            data={visibles}
            keyExtractor={s => s.id}
            contentContainerStyle={{ paddingVertical: 12 }}
            ListHeaderComponent={pistas.length > 0 ? (
              <View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pistas}>
                  <Chip label={t.entrenos.todas} active={pistaActiva == null} onPress={() => setPista(null)} />
                  {pistas.map(p => (
                    <Chip key={p} label={p} active={pistaActiva === p} onPress={() => setPista(p)} />
                  ))}
                </ScrollView>
                {pistaActiva != null && (
                  <View style={styles.ranking}>
                    <Text style={styles.rankingTitulo}>{t.entrenos.mejoresSetups(pistaActiva)}</Text>
                    {ranking.length === 0 ? (
                      <Text style={styles.rankingNota}>{t.entrenos.sinSetups}</Text>
                    ) : (
                      <>
                        {ranking.map((g, i) => (
                          <View key={i} style={styles.rankingFila}>
                            <Text style={styles.rankingPuesto}>{i + 1}</Text>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.rankingSetup}>{stintSetupLabel(g.setup)}</Text>
                              <Text style={styles.rowStats}>
                                {t.comun.mejor(fmt(g.mejorMs))}
                                {g.mejorMediaMs != null && ` · ${t.comun.media(fmt(g.mejorMediaMs))}`}
                                {' · '}{t.entrenos.nStints(g.stints)}
                              </Text>
                            </View>
                          </View>
                        ))}
                        <Text style={styles.rankingNota}>{t.entrenos.notaSetups}</Text>
                      </>
                    )}
                  </View>
                )}
              </View>
            ) : null}
            renderItem={({ item }) => {
              const isSel = selected.includes(item.id);
              const label = stintSetupLabel(item.setup);
              return (
                <TouchableOpacity
                  style={[styles.row, compareMode && isSel && styles.rowSelected]}
                  onPress={() => (compareMode ? toggleSelect(item.id) : openOne(item.id))}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName}>
                      {label || t.entrenos.stintDe(formatDate(item.savedAt, locale))}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {formatDate(item.savedAt, locale)}
                      {pistaActiva == null && item.setup.track?.trim() ? ` · ${item.setup.track.trim()}` : ''}
                      {item.lane != null && ` · ${t.comun.carrilMin(item.lane)}`}
                      {' · '}{t.comun.vueltas(item.lapCount)}
                    </Text>
                    <Text style={styles.rowStats}>
                      {t.comun.mejor(fmt(item.bestMs))} · {t.comun.media(fmt(item.avgMs))}
                    </Text>
                  </View>
                  {compareMode && (
                    <View style={[styles.check, isSel && styles.checkOn]}>
                      {isSel && <Text style={styles.checkMark}>✓</Text>}
                    </View>
                  )}
                </TouchableOpacity>
              );
            }}
          />
          {compareMode && (
            <TouchableOpacity
              style={[styles.compareBtn, selected.length < 2 && styles.compareBtnDisabled]}
              disabled={selected.length < 2}
              onPress={openComparison}
            >
              <Text style={styles.compareBtnText}>{t.entrenos.compararN(selected.length)}</Text>
            </TouchableOpacity>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 20, backgroundColor: '#0a0d13' },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 4,
  },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  compareToggle: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  hint: { color: '#9aa3ad', fontSize: 13, marginTop: 8 },
  empty: {
    color: '#9aa3ad', fontSize: 14, textAlign: 'center',
    marginTop: 48, lineHeight: 22,
  },
  row: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#141923', paddingVertical: 14, paddingHorizontal: 16,
    marginVertical: 6, borderRadius: 8,
  },
  rowSelected: { borderWidth: 1, borderColor: colors.accent },
  rowName: { color: '#fff', fontSize: 17, fontWeight: '600' },
  rowMeta: { color: '#9aa3ad', fontSize: 12, marginTop: 4 },
  rowStats: { color: '#cfd5dc', fontSize: 13, marginTop: 4 },
  check: {
    width: 26, height: 26, borderRadius: 13, borderWidth: 1.5,
    borderColor: '#3a4350', alignItems: 'center', justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accentFill, borderColor: colors.accent },
  checkMark: { color: colors.onAccent, fontSize: 15, fontWeight: '800' },
  pistas: { gap: 8, paddingBottom: 8 },
  ranking: {
    backgroundColor: '#141923', borderRadius: 8, padding: 16, marginTop: 6, marginBottom: 6,
    borderWidth: 1, borderColor: colors.borderSoft,
  },
  rankingTitulo: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 6 },
  rankingFila: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 8 },
  rankingPuesto: { color: colors.accent, fontSize: 18, fontWeight: '800', width: 18 },
  rankingSetup: { color: '#fff', fontSize: 15, fontWeight: '600' },
  rankingNota: { color: '#9aa3ad', fontSize: 12, marginTop: 10, lineHeight: 17 },
  compareBtn: {
    backgroundColor: colors.accentFill, paddingVertical: 14, borderRadius: 10,
    alignItems: 'center', marginBottom: 8,
  },
  compareBtnDisabled: { opacity: 0.4 },
  compareBtnText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
});
