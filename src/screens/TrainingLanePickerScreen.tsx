// Selector de carril cuando el servidor PitWall está en modo
// entrenamiento. Cada carril es un "participante" — al elegirlo, se
// crea el PitWallSource en modo 'training' y vamos a MyTurn.

import { useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PitWallSource } from '../data/PitWallSource';
import { pedirConEspera, textoDeError } from '../data/pedirConEspera';
import { useDataSource } from '../data/sourceContext';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import type { RootStackParamList } from '../navigation';
import { colors } from '../ui/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'TrainingLanePicker'>;

interface TrainingLane {
  lane: number;
  /** Solo en un entreno de competición: quién rueda en ese carril. */
  participantName?: string | null;
  color: string;
  count: number;
  avgMs: number | null;
  bestMs: number | null;
}

interface Participante {
  name: string;
  color: string | null;
  /** Carril que ocupa en el heat actual; null si descansa. */
  lane: number | null;
}

interface TrainingStatus {
  active: boolean;
  /** Entreno de competición: se elige al participante, no el carril. */
  competition?: boolean;
  participants?: Participante[];
  durationMs: number | null;
  lanes: TrainingLane[];
}

function fmt(ms: number | null): string {
  if (ms == null) return '—';
  const totalCs = Math.round(ms / 10);
  const s = Math.floor(totalCs / 100);
  const cs = totalCs % 100;
  return `${s}.${String(cs).padStart(2, '0')}`;
}

export default function TrainingLanePickerScreen({ route, navigation }: Props) {
  const { host, port } = route.params;
  const { setSource } = useDataSource();
  const [status, setStatus] = useState<TrainingStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const { t } = useIdioma();

  useEffect(() => {
    let cancelled = false;
    pedirConEspera(`http://${host}:${port}/api/mobile/training`)
      .then(r => r.json())
      .then((data: TrainingStatus) => { if (!cancelled) setStatus(data); })
      .catch(err => { if (!cancelled) setError(textoDeError(err, () => t.comun.servidorNoResponde(host))); });
    return () => { cancelled = true; };
  }, [host, port]);

  async function pickLane(id: string) {
    setConnecting(true);
    try {
      const src = new PitWallSource({ host, port }, { mode: 'training' });
      const raceInfo = await src.connect();
      setSource(src, raceInfo);
      src.selectParticipant(id);
      navigation.replace('MyTurn');
    } catch (err) {
      setConnecting(false);
      setError(textoDeError(err, () => t.comun.servidorNoResponde(host)));
    }
  }

  if (error) {
    return (
      <View style={styles.root}>
        <BackButton />
        <View style={styles.center}>
          <Text style={styles.errorTitle}>{t.comun.error}</Text>
          <Text style={styles.errorBody}>{error}</Text>
        </View>
      </View>
    );
  }

  if (!status || connecting) {
    return (
      <View style={styles.root}>
        <BackButton />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loading}>{connecting ? t.comun.conectando : t.entrenoCarril.cargando}</Text>
        </View>
      </View>
    );
  }

  if (!status.active || status.lanes.length === 0) {
    return (
      <View style={styles.root}>
        <BackButton />
        <View style={styles.center}>
          <Text style={styles.errorTitle}>{t.entrenoCarril.noActivo}</Text>
          <Text style={styles.errorBody}>{t.entrenoCarril.noActivoTexto}</Text>
        </View>
      </View>
    );
  }

  // Entreno de competición: se elige a quién seguir; los equipos rotan de carril
  // en cada heat y la app los sigue por nombre.
  const porParticipante = !!status.competition && (status.participants?.length ?? 0) > 0;

  return (
    <View style={styles.root}>
      <BackButton />
      <Text style={styles.title}>{t.comun.entrenamiento}</Text>
      <Text style={styles.subtitle}>
        {porParticipante ? t.entrenoCarril.eligeParticipante : t.entrenoCarril.eligeCarril}
      </Text>
      {porParticipante ? (
        <FlatList
          data={status.participants}
          keyExtractor={p => p.name}
          contentContainerStyle={{ paddingVertical: 12 }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.row, { borderLeftColor: item.color ?? '#8b949e' }]}
              onPress={() => pickLane(item.name)}
            >
              <Text style={styles.rowName}>{item.name}</Text>
              <Text style={styles.rowMeta}>
                {item.lane != null ? t.comun.carril(item.lane) : t.entrenoCarril.descansa}
              </Text>
            </TouchableOpacity>
          )}
        />
      ) : (
        <FlatList
          data={status.lanes}
          keyExtractor={l => String(l.lane)}
          contentContainerStyle={{ paddingVertical: 12 }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.row, { borderLeftColor: item.color }]}
              onPress={() => pickLane(String(item.lane))}
            >
              <Text style={styles.rowName}>{t.comun.carril(item.lane)}</Text>
              <Text style={styles.rowMeta}>
                {[t.comun.vueltas(item.count), t.comun.mejor(fmt(item.bestMs)), t.comun.media(fmt(item.avgMs))].join(' · ')}
              </Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 20, backgroundColor: '#0a0d13' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700', marginTop: 4 },
  subtitle: { color: '#9aa3ad', fontSize: 14, marginTop: 6 },
  loading: { color: '#cfd5dc', fontSize: 14, marginTop: 12 },
  errorTitle: { color: '#ff6b6b', fontSize: 20, fontWeight: '600' },
  errorBody: { color: '#9aa3ad', fontSize: 14, textAlign: 'center', marginTop: 12, lineHeight: 20 },
  row: {
    backgroundColor: '#141923', paddingVertical: 16, paddingHorizontal: 16,
    marginVertical: 6, borderRadius: 8, borderLeftWidth: 4,
  },
  rowName: { color: '#fff', fontSize: 18, fontWeight: '600' },
  rowMeta: { color: '#9aa3ad', fontSize: 12, marginTop: 4 },
});
