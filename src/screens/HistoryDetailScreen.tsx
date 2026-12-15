// Detalle de una carrera pasada (clasificación final + datos por
// participante). Lee del store local — no necesita servidor online.

import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Sharing from 'expo-sharing';

import { getSnapshot, saveSnapshot } from '../data/historyStore';
import { asegurarArchivo } from '../data/descargasCarrera';
import { hostDe } from '../data/alcanceServidor';
import { getCachedServer } from '../data/discovery';
import { pedirConEspera } from '../data/pedirConEspera';
import { rutaMovil, type ArchivoCarrera } from '../data/rutasArchivos';
import type { RaceStatsSnapshot } from '../data/types';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import type { RootStackParamList } from '../navigation';
import { colors } from '../ui/theme';
import { fmtTiempo as fmtMs } from '../ui/formatoTiempo';
import { filasCarrera } from '../data/compartir';
import { columnasCsv, compartirCsv, compartirImagen, ofrecerCompartir } from '../ui/compartir';
import { FueraDePantalla, TarjetaCarrera } from '../ui/TarjetaCompartir';

type Props = NativeStackScreenProps<RootStackParamList, 'HistoryDetail'>;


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
  const params = route.params;
  // Guardada en el móvil (por su clave) o solo en el último PitWall (por su número).
  const clave = 'clave' in params ? params.clave : null;
  const raceId = 'raceId' in params ? params.raceId : null;
  const [snap, setSnap] = useState<RaceStatsSnapshot | null | undefined>(undefined);
  /** Archivo que se está bajando (o abriendo), y si se busca servidor en la red. */
  const [ocupado, setOcupado] = useState<ArchivoCarrera | null>(null);
  const [buscando, setBuscando] = useState(false);
  const { t, locale } = useIdioma();
  /** La tarjeta que se comparte como imagen. */
  const tarjeta = useRef<View>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (clave != null) {
        const local = await getSnapshot(clave);
        if (!cancelled) setSnap(local);
        return;
      }
      // No está en local → rescatarlo del servidor (si es accesible) y cachearlo.
      const servidor = await getCachedServer();
      if (!servidor || raceId == null) { if (!cancelled) setSnap(null); return; }
      const base = `http://${servidor.host}:${servidor.port}`;
      try {
        const res = await pedirConEspera(`${base}/api/mobile/races/${raceId}/results`);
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
          excelPath: rutaMovil('excel', data.race.id),
          serverBaseUrl: base,
          standings: data.standings,
        };
        // Se guarda con su clave: la que tenga, si esta carrera ya estaba.
        const guardado = await saveSnapshot(snapshot);
        if (!cancelled) setSnap(guardado);
      } catch {
        if (!cancelled) setSnap(null);
      }
    })();
    return () => { cancelled = true; };
  }, [clave, raceId]);

  /** Baja el archivo (si no está ya en el móvil) y avisa si no se pudo. */
  async function conseguir(archivo: ArchivoCarrera): Promise<string | null> {
    if (!snap) return null;
    const r = await asegurarArchivo(snap, archivo, { buscarEnRed: true, alBuscar: () => setBuscando(true) });
    setBuscando(false);
    if (!r.ok) {
      const h = t.historial;
      Alert.alert(
        archivo === 'excel' ? h.excelNoDisp : h.resultadosNoDisp,
        r.motivo === 'no-esta' ? h.descargaNoEsta(r.servidor)
          : r.motivo === 'inalcanzable' && snap.serverBaseUrl ? h.descargaInalcanzable(hostDe(snap.serverBaseUrl))
          : r.motivo === 'rechazado' ? h.descargaRechazada(archivo === 'excel' ? '1.76.0' : '1.77.0')
          : h.excelNoDispTexto,
      );
      return null;
    }
    // Se relee: la descarga guardó la ruta local y, si salió de otro servidor, cuál.
    const actualizado = snap.claveHistorial ? await getSnapshot(snap.claveHistorial) : null;
    if (actualizado) setSnap(actualizado);
    return r.uri;
  }

  async function verResultados() {
    if (!snap) return;
    setOcupado('resultados');
    try {
      if (await conseguir('resultados') && snap.claveHistorial) {
        navigation.push('ResultadosCarrera', { clave: snap.claveHistorial });
      }
    } catch (e) {
      Alert.alert(t.comun.error, (e as Error)?.message ?? String(e));
    } finally {
      setOcupado(null);
      setBuscando(false);
    }
  }

  async function openExcel() {
    if (!snap) return;
    setOcupado('excel');
    try {
      const local = await conseguir('excel');
      if (!local) return;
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
      setOcupado(null);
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

  const claveGuardada = snap.claveHistorial;
  const subtitulo = `${snap.format === 'team' ? t.historial.porEquipos : t.historial.individual} · ${formatDate(snap.finishedAt, locale)}`;

  function compartir() {
    if (!snap) return;
    const actual = snap;
    void ofrecerCompartir(t, {
      imagen: () => compartirImagen(actual.name, tarjeta),
      csv: () => compartirCsv(
        actual.name,
        filasCarrera(actual, formatDate(actual.finishedAt, locale), columnasCsv(t), t.comun.sepDecimal),
        t.comun.sepDecimal,
      ),
    });
  }

  return (
    <View style={styles.root}>
      <BackButton />
      <Text style={styles.title}>{snap.name}</Text>
      <Text style={styles.subtitle}>
        {subtitulo}
      </Text>

      {(snap.resultadosLocalPath || snap.excelPath) && (
        <TouchableOpacity
          style={[styles.resultadosBtn, ocupado != null && styles.excelBtnDisabled]}
          onPress={verResultados}
          disabled={ocupado != null}
        >
          <Text style={styles.resultadosBtnText}>
            {ocupado === 'resultados' ? (buscando ? t.historial.buscandoServidor : t.historial.abriendo)
              : t.historial.verResultados}
          </Text>
        </TouchableOpacity>
      )}

      {(snap.excelLocalPath || snap.excelPath) && (
        <TouchableOpacity
          style={[styles.excelBtn, ocupado != null && styles.excelBtnDisabled]}
          onPress={openExcel}
          disabled={ocupado != null}
        >
          <Text style={styles.excelBtnText}>
            {ocupado === 'excel' ? (buscando ? t.historial.buscandoServidor : t.historial.abriendo)
              : snap.excelLocalPath ? t.historial.abrirExcel
              : t.historial.descargarExcel}
          </Text>
        </TouchableOpacity>
      )}

      {snap.seguimiento && claveGuardada != null && (
        <TouchableOpacity
          style={styles.seguimientoBtn}
          onPress={() => navigation.push('Tracking', { clave: claveGuardada })}
        >
          <Text style={styles.seguimientoBtnText}>{t.historial.verSeguimiento}</Text>
        </TouchableOpacity>
      )}

      {snap.standings.length > 0 && (
        <TouchableOpacity style={styles.compartirBtn} onPress={compartir}>
          <Text style={styles.compartirBtnText}>↗ {t.compartir.boton}</Text>
        </TouchableOpacity>
      )}

      <FueraDePantalla>
        <TarjetaCarrera ref={tarjeta} snap={snap} subtitulo={subtitulo} />
      </FueraDePantalla>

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

  resultadosBtn: {
    marginTop: 16, paddingVertical: 12, paddingHorizontal: 16,
    backgroundColor: colors.accentFill, borderRadius: 8, alignItems: 'center',
  },
  resultadosBtnText: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  excelBtn: {
    marginTop: 10, paddingVertical: 12, paddingHorizontal: 16,
    backgroundColor: '#1f5f2a', borderRadius: 8, alignItems: 'center',
  },
  excelBtnDisabled: { opacity: 0.5 },
  excelBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  seguimientoBtn: {
    marginTop: 10, paddingVertical: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: colors.accent, borderRadius: 8, alignItems: 'center',
  },
  seguimientoBtnText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  compartirBtn: {
    marginTop: 10, paddingVertical: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: '#3a4350', borderRadius: 8, alignItems: 'center',
  },
  compartirBtnText: { color: '#cfd5dc', fontSize: 15, fontWeight: '600' },
});
