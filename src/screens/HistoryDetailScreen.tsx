// Detalle de una carrera pasada (clasificación final + datos por
// participante). Lee del store local — no necesita servidor online.

import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Sharing from 'expo-sharing';

import { getSnapshot, saveSnapshot } from '../data/historyStore';
import { ensureExcelLocal } from '../data/excelCache';
import { hostDe } from '../data/alcanceServidor';
import { getCachedHost } from '../data/discovery';
import { rutaExcelMovil } from '../data/rutasExcel';
import type { RaceStatsSnapshot } from '../data/types';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import type { RootStackParamList } from '../navigation';
import { colors } from '../ui/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'HistoryDetail'>;

function fmtMs(ms: number | null): string {
  if (ms == null) return '—';
  const totalCs = Math.round(ms / 10);
  const s = Math.floor(totalCs / 100);
  const cs = totalCs % 100;
  return `${s}.${String(cs).padStart(2, '0')}`;
}

function formatDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale, {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export default function HistoryDetailScreen({ route, navigation }: Props) {
  const { raceId } = route.params;
  const [snap, setSnap] = useState<RaceStatsSnapshot | null | undefined>(undefined);
  const [downloading, setDownloading] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const { t, locale } = useIdioma();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const local = await getSnapshot(raceId);
      if (local) { if (!cancelled) setSnap(local); return; }
      // No está en local → rescatarlo del servidor (si es accesible) y cachearlo.
      const host = await getCachedHost();
      if (!host) { if (!cancelled) setSnap(null); return; }
      try {
        const res = await fetch(`http://${host}:3000/api/mobile/races/${raceId}/results`);
        if (!res.ok) { if (!cancelled) setSnap(null); return; }
        const data: {
          race: { id: number; name: string; format: 'team' | 'individual'; startedAt: string; finishedAt: string };
          standings: RaceStatsSnapshot['standings'];
        } = await res.json();
        const snapshot: RaceStatsSnapshot = {
          raceId: data.race.id,
          name: data.race.name,
          format: data.race.format,
          startedAt: data.race.startedAt,
          finishedAt: data.race.finishedAt,
          excelPath: rutaExcelMovil(data.race.id),
          serverBaseUrl: `http://${host}:3000`,
          standings: data.standings,
        };
        await saveSnapshot(snapshot);
        if (!cancelled) setSnap(snapshot);
      } catch {
        if (!cancelled) setSnap(null);
      }
    })();
    return () => { cancelled = true; };
  }, [raceId]);

  async function openExcel() {
    if (!snap) return;
    setDownloading(true);
    try {
      const excel = await ensureExcelLocal(snap, { buscarEnRed: true, alBuscar: () => setBuscando(true) });
      setBuscando(false);
      if (!excel.ok) {
        Alert.alert(
          t.historial.excelNoDisp,
          excel.motivo === 'no-esta' ? t.historial.excelNoEsta(excel.servidor)
            : excel.motivo === 'inalcanzable' && snap.serverBaseUrl
              ? t.historial.excelInalcanzable(hostDe(snap.serverBaseUrl))
            : excel.motivo === 'rechazado' ? t.historial.excelRechazado
            : t.historial.excelNoDispTexto,
        );
        return;
      }
      const local = excel.uri;
      // Lo vuelve a leer: si salió de otro servidor, la descarga guardó cuál.
      const actualizado = await getSnapshot(snap.raceId);
      setSnap(s => (s ? { ...(actualizado ?? s), excelLocalPath: local } : s));
      const can = await Sharing.isAvailableAsync();
      if (!can) {
        Alert.alert(t.historial.compartirNoDisp, t.historial.compartirNoDispTexto);
        return;
      }
      await Sharing.shareAsync(local, {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: snap.name,
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
      });
    } catch (e) {
      Alert.alert(t.comun.error, (e as Error)?.message ?? String(e));
    } finally {
      setDownloading(false);
      setBuscando(false);
    }
  }

  if (snap === undefined) {
    return (
      <View style={styles.center}>
        <BackButton />
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }
  if (snap === null) {
    return (
      <View style={styles.center}>
        <BackButton />
        <Text style={styles.error}>{t.historial.noCargada}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <BackButton />
      <Text style={styles.title}>{snap.name}</Text>
      <Text style={styles.subtitle}>
        {snap.format === 'team' ? t.historial.porEquipos : t.historial.individual} · {formatDate(snap.finishedAt, locale)}
      </Text>

      {(snap.excelLocalPath || (snap.excelPath && snap.serverBaseUrl)) && (
        <TouchableOpacity
          style={[styles.excelBtn, downloading && styles.excelBtnDisabled]}
          onPress={openExcel}
          disabled={downloading}
        >
          <Text style={styles.excelBtnText}>
            {buscando ? t.historial.buscandoServidor
              : downloading ? t.historial.abriendo
              : snap.excelLocalPath ? t.historial.abrirExcel
              : t.historial.descargarExcel}
          </Text>
        </TouchableOpacity>
      )}

      {snap.seguimiento && (
        <TouchableOpacity
          style={styles.seguimientoBtn}
          onPress={() => navigation.push('Tracking', { raceId: snap.raceId })}
        >
          <Text style={styles.seguimientoBtnText}>{t.historial.verSeguimiento}</Text>
        </TouchableOpacity>
      )}

      <FlatList
        data={snap.standings}
        keyExtractor={s => `${s.entityType}-${s.entityId}`}
        contentContainerStyle={{ paddingVertical: 12 }}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderLeftColor: item.color ?? '#8b949e' }]}>
            <View style={styles.posCol}>
              <Text style={styles.pos}>{item.position}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowName}>{item.name}</Text>
              <Text style={styles.rowMeta}>
                {t.comun.vueltas(item.totalLaps)} · {t.comun.mejor(fmtMs(item.bestLapMs))}
                {item.avgLapMs != null && ` · ${t.comun.media(fmtMs(item.avgLapMs))}`}
              </Text>
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root:   { flex: 1, padding: 20, backgroundColor: '#0a0d13' },
  center: { flex: 1, padding: 20, backgroundColor: '#0a0d13', alignItems: 'center', justifyContent: 'center' },
  title:    { color: colors.text, fontSize: 24, fontWeight: '700', marginTop: 4 },
  subtitle: { color: '#9aa3ad', fontSize: 13, marginTop: 4 },
  error:    { color: '#ff6b6b', fontSize: 14, textAlign: 'center', marginTop: 20 },
  row: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#141923', paddingVertical: 14, paddingHorizontal: 14,
    marginVertical: 4, borderRadius: 8, borderLeftWidth: 4,
  },
  posCol:  { width: 36 },
  pos:     { color: colors.accent, fontSize: 22, fontWeight: '800' },
  rowName: { color: '#fff', fontSize: 17, fontWeight: '600' },
  rowMeta: { color: '#9aa3ad', fontSize: 12, marginTop: 4 },

  excelBtn: {
    marginTop: 16, paddingVertical: 12, paddingHorizontal: 16,
    backgroundColor: '#1f5f2a', borderRadius: 8, alignItems: 'center',
  },
  excelBtnDisabled: { opacity: 0.5 },
  excelBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  seguimientoBtn: {
    marginTop: 10, paddingVertical: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: colors.accent, borderRadius: 8, alignItems: 'center',
  },
  seguimientoBtnText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
