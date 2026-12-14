// Pantalla "Seguimiento" — seguimiento de rivales por carril.
//
// Mi equipo/piloto (el participante seleccionado, marcado «Tú») y hasta 5
// más que elijo seguir, cada uno con una tabla por carril: vueltas, rápida y
// media (y «Limpia», sin salidas, solo con PitWall). Solo cuentan las mangas
// terminadas. Con PitWall los datos y la lista vienen del servidor (los
// comparte el Lap web del box) y cambiar la lista puede pedir el PIN del
// equipo; con TicTac y en las carreras individuales de PitWall todo se
// calcula y guarda en este móvil.
//
// En cada seguido, la diferencia de vueltas con las mías: ahora y la
// proyectada al final de la carrera, para ver si quedará delante o detrás.
//
// Con `raceId` enseña el seguimiento guardado en el histórico al terminar esa
// carrera: sin conexión y en solo lectura.

import { useCallback, useEffect, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import { getSnapshot } from '../data/historyStore';
import { diferenciasSeguimiento, EMPATE_VUELTAS, ladoDiferencia, type DiferenciaRival } from '../data/diferenciaSeguimiento';
import { useDataSource } from '../data/sourceContext';
import { loadTeamPin, saveTeamPin } from '../data/trackingStore';
import type { TrackingData, TrackingLane, TrackingTeam } from '../data/types';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import EtiquetaAyuda from '../ui/EtiquetaAyuda';
import type { RootStackParamList } from '../navigation';
import { colors } from '../ui/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Tracking'>;

const REFRESH_MS = 60_000;

function fmt(ms: number | null): string {
  if (ms == null) return '—';
  const totalCs = Math.round(ms / 10);
  const s = Math.floor(totalCs / 100);
  const cs = totalCs % 100;
  return `${s}.${String(cs).padStart(2, '0')}`;
}

type Status = 'loading' | 'ok' | 'unavailable' | 'error';

export default function TrackingScreen({ route }: Props) {
  const archivo = route.params?.clave ?? null;
  const { source, raceInfo, state } = useDataSource();
  const [data, setData] = useState<TrackingData | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [askPin, setAskPin] = useState<{ names: string[]; wrong: boolean } | null>(null);
  const [pinText, setPinText] = useState('');
  const { t } = useIdioma();
  const g = t.seguimiento;

  const refresh = useCallback(async () => {
    if (!source?.getTracking) { setStatus('unavailable'); return; }
    try {
      const d = await source.getTracking();
      setData(d);
      setStatus(d ? 'ok' : 'unavailable');
    } catch {
      // Red caída: conservamos lo que se veía.
      setStatus(prev => (prev === 'ok' ? 'ok' : 'error'));
    }
  }, [source]);

  useEffect(() => {
    if (archivo == null) return;
    let vivo = true;
    void getSnapshot(archivo).then(snap => {
      if (!vivo) return;
      setData(snap?.seguimiento ?? null);
      setStatus(snap?.seguimiento ? 'ok' : 'unavailable');
    });
    return () => { vivo = false; };
  }, [archivo]);

  useEffect(() => {
    if (archivo != null) return;
    void refresh();
    const unsub = source?.onTrackingChange?.(() => { void refresh(); });
    const timer = setInterval(() => { void refresh(); }, REFRESH_MS);
    return () => { unsub?.(); clearInterval(timer); };
  }, [archivo, source, refresh]);

  const me = data?.teams.find(t => t.isMe) ?? null;
  // Guardado al terminar: sin proyección, la diferencia es la final de verdad.
  const diferencias = data
    ? diferenciasSeguimiento(data.teams, archivo == null ? state.projection : null)
    : new Map<string, DiferenciaRival>();
  const raceId = raceInfo?.source === 'pitwall' ? raceInfo.raceId ?? null : null;

  function startEditing() {
    setSelected(data?.tracked ?? []);
    setEditing(true);
  }

  function toggle(name: string) {
    setSelected(prev => {
      if (prev.includes(name)) return prev.filter(n => n !== name);
      if (data && prev.length >= data.max) return prev;
      return [...prev, name];
    });
  }

  async function save(names: string[], typedPin?: string) {
    if (!source?.setTracked) return;
    setSaving(true);
    const storedPin = typedPin
      ?? (data?.pinRequired && raceId != null && me ? await loadTeamPin(raceId, me.name) : null);
    const res = await source.setTracked(names, storedPin ?? undefined);
    setSaving(false);
    if (res.ok) {
      if (typedPin && raceId != null && me) await saveTeamPin(raceId, me.name, typedPin);
      setAskPin(null);
      setPinText('');
      setEditing(false);
      void refresh();
    } else if (res.error === 'pin') {
      // «Incorrecto» solo si lo acaba de teclear: el guardado puede ser de otra
      // carrera con el mismo número (otro PitWall), y no lo ha escrito ahora.
      setAskPin({ names, wrong: typedPin != null });
    } else {
      Alert.alert(g.noGuardar, res.error === 'network' ? g.sinConexion : g.noDisponibleCarrera);
    }
  }

  function confirmReset() {
    Alert.alert(
      g.reiniciarDatos,
      g.reiniciarTexto,
      [
        { text: t.comun.cancelar, style: 'cancel' },
        { text: g.reiniciar, style: 'destructive', onPress: () => { source?.resetTracking?.(); } },
      ],
    );
  }

  if (status !== 'ok' || !data) {
    return (
      <View style={styles.root}>
        <BackButton />
        <Text style={styles.title}>{g.titulo}</Text>
        <View style={styles.center}>
          {status === 'loading' ? <ActivityIndicator color={colors.accent} /> : (
            <Text style={styles.muted}>
              {status === 'error' ? g.errorCarga : archivo != null ? g.noGuardado : g.noDisponible}
            </Text>
          )}
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 32 }}>
      <BackButton />
      <Text style={styles.title}>{g.titulo}</Text>
      <Text style={styles.note}>
        {archivo != null ? g.notaArchivo : g.nota}
        {data.local ? g.notaLocal : ''}
        {diferencias.size > 0 ? ` ${archivo != null ? g.notaDiferenciaArchivo : g.notaDiferencia}` : ''}
      </Text>

      {data.teams.map(t => (
        <TeamCard
          key={`${t.isMe ? 'me' : 't'}-${t.name}`}
          team={t}
          hasClean={data.hasClean}
          diferencia={diferencias.get(t.name) ?? null}
          archivo={archivo != null}
        />
      ))}

      {archivo != null ? null : !editing ? (
        <Pressable style={styles.outlineBtn} onPress={startEditing}>
          <Text style={styles.outlineBtnText}>
            {data.tracked.length > 0 ? g.cambiarRivales : g.elegirRivales} ({data.tracked.length}/{data.max})
          </Text>
        </Pressable>
      ) : (
        <View style={styles.block}>
          <Text style={styles.label}>{g.rivalesMax(data.max)}</Text>
          {data.candidates.length === 0 && (
            <Text style={styles.mutedLeft}>{g.nadie}</Text>
          )}
          {data.candidates.map(c => {
            const on = selected.includes(c.name);
            const full = !on && selected.length >= data.max;
            return (
              <Pressable key={c.name} style={styles.checkRow} onPress={() => toggle(c.name)} disabled={full}>
                <Text style={[styles.check, on && styles.checkOn]}>{on ? '☑' : '☐'}</Text>
                {c.color && <View style={[styles.dot, { backgroundColor: c.color }]} />}
                <Text style={[styles.checkName, full && styles.dim]}>{c.name}</Text>
              </Pressable>
            );
          })}
          <View style={styles.btnRow}>
            <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => setEditing(false)}>
              <Text style={styles.btnGhostText}>{t.comun.cancelar}</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => void save(selected)} disabled={saving}>
              <Text style={styles.btnPrimaryText}>{saving ? t.comun.guardando : t.comun.guardar}</Text>
            </Pressable>
          </View>
        </View>
      )}

      {data.local && archivo == null && (
        <Pressable style={styles.resetBtn} onPress={confirmReset}>
          <Text style={styles.resetBtnText}>{g.reiniciarDatos}</Text>
        </Pressable>
      )}

      <Modal visible={askPin != null} transparent animationType="fade" onRequestClose={() => setAskPin(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>{g.pinTitulo}</Text>
            <Text style={styles.modalText}>
              {askPin?.wrong ? g.pinIncorrecto : ''}{g.pinTexto}
            </Text>
            <TextInput
              style={styles.pinInput}
              value={pinText}
              onChangeText={t => setPinText(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              maxLength={4}
              autoFocus
              secureTextEntry
            />
            <View style={styles.btnRow}>
              <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => { setAskPin(null); setPinText(''); }}>
                <Text style={styles.btnGhostText}>{t.comun.cancelar}</Text>
              </Pressable>
              <Pressable
                style={[styles.btn, styles.btnPrimary]}
                disabled={pinText.length !== 4 || saving}
                onPress={() => askPin && void save(askPin.names, pinText)}
              >
                <Text style={styles.btnPrimaryText}>{t.comun.guardar}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function TeamCard({ team, hasClean, diferencia, archivo }: {
  team: TrackingTeam; hasClean: boolean; diferencia: DiferenciaRival | null; archivo: boolean;
}) {
  const { t } = useIdioma();
  const g = t.seguimiento;
  return (
    <View style={[styles.card, team.isMe && styles.cardMe]}>
      <View style={styles.cardHead}>
        {team.color && <View style={[styles.dot, { backgroundColor: team.color }]} />}
        <Text style={styles.cardName} numberOfLines={1}>{team.name}</Text>
        {team.isMe && <Text style={styles.meBadge}>{g.tu}</Text>}
      </View>
      {diferencia && (
        <View style={styles.difRow}>
          {diferencia.ahora != null && (archivo
            ? <Diferencia label={g.difFinal} ayuda={t.ayuda.difArchivo} vueltas={diferencia.ahora} decimales={0} />
            : <Diferencia label={g.difAhora} ayuda={t.ayuda.difAhora} vueltas={diferencia.ahora} decimales={0} />
          )}
          {diferencia.final != null && (
            <Diferencia label={g.difFinal} ayuda={t.ayuda.difFinal} vueltas={diferencia.final} decimales={1} />
          )}
        </View>
      )}
      {team.lanes.length === 0 ? (
        <Text style={styles.mutedLeft}>{g.sinMangas}</Text>
      ) : (
        <>
          <Row
            cells={[t.comun.tituloCarril, t.comun.tituloVueltas, g.colRapida, t.comun.tituloMedia, ...(hasClean ? [g.colLimpia] : [])]}
            ayudas={[null, null, null, null, t.ayuda.limpia]}
            head
          />
          {team.lanes.map(l => <LaneRow key={l.lane} lane={l} hasClean={hasClean} />)}
          <Row
            cells={[g.total, String(team.laps), fmt(team.bestMs), fmt(team.avgMs), ...(hasClean ? [fmt(team.avgCleanMs)] : [])]}
            total
          />
        </>
      )}
    </View>
  );
}

/** «3 v por delante» / «1,2 v por detrás»: rojo si el rival va por delante
 *  de mí, verde si va por detrás. */
function Diferencia({ label, ayuda, vueltas, decimales }: { label: string; ayuda: string; vueltas: number; decimales: number }) {
  const { t } = useIdioma();
  const g = t.seguimiento;
  const lado = ladoDiferencia(vueltas, decimales > 0 ? EMPATE_VUELTAS : 0);
  const cifra = Math.abs(vueltas).toFixed(decimales).replace('.', t.comun.sepDecimal);
  const texto = lado === 'empate' ? g.empatados : lado === 'delante' ? g.porDelante(cifra) : g.porDetras(cifra);
  return (
    <View style={styles.dif}>
      <EtiquetaAyuda texto={label} ayuda={ayuda} style={styles.difLabel} />
      <Text style={[styles.difValue, lado === 'delante' ? styles.difDelante : lado === 'detras' ? styles.difDetras : null]}>
        {texto}
      </Text>
    </View>
  );
}

function LaneRow({ lane, hasClean }: { lane: TrackingLane; hasClean: boolean }) {
  return (
    <Row cells={[
      String(lane.lane), String(lane.laps), fmt(lane.bestMs), fmt(lane.avgMs),
      ...(hasClean ? [fmt(lane.avgCleanMs)] : []),
    ]} />
  );
}

function Row({ cells, ayudas, head, total }: {
  cells: string[]; ayudas?: (string | null)[]; head?: boolean; total?: boolean;
}) {
  return (
    <View style={[styles.row, total && styles.rowTotal]}>
      {cells.map((c, i) => ayudas?.[i] ? (
        <EtiquetaAyuda
          key={i}
          texto={c}
          ayuda={ayudas[i]}
          contenedorStyle={styles.cellCaja}
          style={[styles.cell, styles.cellSinFlex, i === 0 && styles.cellFirst, head && styles.cellHead]}
        />
      ) : (
        <Text
          key={i}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.cell, i === 0 && styles.cellFirst, head && styles.cellHead, total && styles.cellTotal]}
        >
          {c}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 20, backgroundColor: '#0a0d13' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700', marginTop: 12 },
  note: { color: '#7f8a97', fontSize: 13, marginTop: 6, lineHeight: 18 },
  muted: { color: '#9aa3ad', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  mutedLeft: { color: '#9aa3ad', fontSize: 14, marginTop: 8 },
  dim: { color: '#566170' },

  card: { marginTop: 14, padding: 14, backgroundColor: '#141923', borderRadius: 10 },
  cardMe: { borderWidth: 1, borderColor: colors.accent },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  cardName: { color: '#fff', fontSize: 18, fontWeight: '700', flexShrink: 1 },
  meBadge: {
    color: colors.onAccent, backgroundColor: colors.accentFill, fontSize: 12, fontWeight: '800',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },

  difRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  dif: { flex: 1, backgroundColor: '#0f141c', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 },
  difLabel: { color: '#9aa3ad', fontSize: 11, textTransform: 'uppercase' },
  difValue: { color: '#cfd5dc', fontSize: 16, fontWeight: '700', marginTop: 2, fontVariant: ['tabular-nums'] },
  difDelante: { color: '#e07a7a' },
  difDetras: { color: '#5cc98a' },

  row: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#1f2633' },
  rowTotal: { borderBottomWidth: 0, borderTopWidth: 1, borderTopColor: '#3a4350' },
  cell: { flex: 1, minWidth: 0, color: '#cfd5dc', fontSize: 14, textAlign: 'right', fontVariant: ['tabular-nums'] },
  cellFirst: { textAlign: 'left' },
  cellCaja: { flex: 1, minWidth: 0 },
  cellSinFlex: { flex: 0 },
  cellHead: { color: '#9aa3ad', fontSize: 11, textTransform: 'uppercase' },
  cellTotal: { color: '#fff', fontWeight: '700' },

  block: { marginTop: 18, padding: 16, backgroundColor: '#141923', borderRadius: 10 },
  label: { color: '#9aa3ad', fontSize: 12, textTransform: 'uppercase' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  check: { color: '#9aa3ad', fontSize: 20 },
  checkOn: { color: colors.accent },
  checkName: { color: '#fff', fontSize: 16, flexShrink: 1 },

  outlineBtn: {
    marginTop: 18, paddingVertical: 14, borderRadius: 10, alignItems: 'center',
    borderWidth: 1, borderColor: colors.accent,
  },
  outlineBtnText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  resetBtn: { marginTop: 14, paddingVertical: 12, alignItems: 'center' },
  resetBtnText: { color: '#e07a7a', fontSize: 14, fontWeight: '600' },

  btnRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  btnGhost: { borderWidth: 1, borderColor: '#3a4350' },
  btnGhostText: { color: '#cfd5dc', fontSize: 15, fontWeight: '600' },
  btnPrimary: { backgroundColor: colors.accentFill },
  btnPrimaryText: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },

  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  modal: { backgroundColor: '#141923', borderRadius: 12, padding: 20 },
  modalTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  modalText: { color: '#cfd5dc', fontSize: 14, marginTop: 8, lineHeight: 20 },
  pinInput: {
    marginTop: 16, paddingVertical: 12, borderRadius: 8, backgroundColor: '#0a0d13',
    color: '#fff', fontSize: 28, textAlign: 'center', letterSpacing: 12,
    borderWidth: 1, borderColor: '#3a4350',
  },
});
