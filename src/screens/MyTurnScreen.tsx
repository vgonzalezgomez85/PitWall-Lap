// Pantalla "mi turno": cronometraje personal en vivo + voz.
//
// Jerarquía pensada para mirarse de reojo en pista:
//   1. Tarjeta principal: carril, tiempo restante y la última vuelta en
//      grande, coloreada frente a la mejor (morado / verde / ámbar) + delta.
//   2. Carrera: posición, gaps (con el nombre del rival) y media para subir.
//   3. Accesos (estrategia, seguimiento) y, plegados, los ajustes de voz.
//
// La voz se activa con `useVoice()` y se controla en vivo: el interruptor
// general está siempre a mano en la cabecera; el resto, en "Voz y ajustes".
// Los toggles son persistentes (AsyncStorage).

import { useEffect, useState } from 'react';
import {
  Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';

import { useDataSource } from '../data/sourceContext';
import { estimarVueltasManga, partesEstimacion } from '../data/estimacionManga';
import { useMangaDurationMin } from '../data/infolapSettings';
import { useStintRecorder } from '../data/useStintRecorder';
import { listStints, saveStint, type StintMeta, type StintSetup } from '../data/trainingStore';
import { setupDelCoche, ultimoStint } from '../data/setupsPista';
import { useVoice } from '../voice/useVoice';
import { useTireStrategy } from '../strategy/useTireStrategy';
import type { VoiceSettings } from '../voice/settings';
import type { LiveState } from '../data/types';
import type { Textos } from '../i18n';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import Button from '../ui/Button';
import Card from '../ui/Card';
import AvisoSinConexion from '../ui/AvisoSinConexion';
import Chip from '../ui/Chip';
import EtiquetaAyuda from '../ui/EtiquetaAyuda';
import NavRow from '../ui/NavRow';
import Section from '../ui/Section';
import Stat from '../ui/Stat';
import VoiceControls from '../ui/VoiceControls';
import { locutaAvisosDeClasificacion } from '../voice/avisos';
import { lapDeltaLabel, lapTone, type LapTone } from '../ui/lapTone';
import { colors, radius, spacing, type } from '../ui/theme';
import type { RootStackParamList } from '../navigation';

type Props = NativeStackScreenProps<RootStackParamList, 'MyTurn'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

function fmt(ms: number | null): string {
  if (ms == null) return '—';
  const totalCs = Math.round(ms / 10);
  const s = Math.floor(totalCs / 100);
  const cs = totalCs % 100;
  return `${s}.${String(cs).padStart(2, '0')}`;
}

// Gap en vueltas para mostrar en pantalla. 0 = mismo número de vueltas.
function fmtGapLaps(laps: number | null, t: Textos): string {
  if (laps == null) return '—';
  if (laps === 0) return t.turno.aLaPar;
  return t.comun.vueltas(laps);
}

// Gap en vueltas (PitWall) o, si la fuente solo lo da en tiempo (TicTac
// nuevo), en segundos.
function fmtGap(laps: number | null, ms: number | null, t: Textos): string {
  if (laps != null || ms == null) return fmtGapLaps(laps, t);
  return `${fmt(ms)} s`;
}

// Etiqueta visible de la fuente (el id interno sigue siendo 'pitwall'/'infolap').
function sourceLabel(source: string | undefined): string {
  if (source === 'pitwall') return 'PitWall';
  if (source === 'infolap') return 'TicTac';
  if (source === 'asistente') return 'Asistente';
  return '—';
}

function fmtRemaining(ms: number | null): string {
  if (ms == null) return '—';
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const TONE_COLOR: Record<LapTone, string> = {
  best: colors.best,
  good: colors.good,
  slow: colors.slow,
  neutral: colors.text,
};

export default function MyTurnScreen(_props: Props) {
  void _props;
  const { state, raceInfo, source } = useDataSource();
  const { pendingCount, available: strategyAvailable } = useTireStrategy();
  const { settings, toggle, update } = useVoice();
  const navigation = useNavigation<Nav>();
  const { t } = useIdioma();
  const a = t.ayuda;

  const isPitWall = raceInfo?.source === 'pitwall';
  // TicTac nuevo (WSS): mismos datos que PitWall salvo salidas/pits/plan.
  const isTicTacLive = raceInfo?.source === 'infolap' && (raceInfo.capabilities.positions ?? false);
  const fullData = isPitWall || isTicTacLive;
  // TicTac antiguo: sin clasificación del cronómetro (media de carrera, gaps,
  // media para subir) → esos avisos salen desactivados.
  const clasificacion = locutaAvisosDeClasificacion(raceInfo, state.protocoloTicTac);
  const isTraining = raceInfo?.mode === 'training';
  // Seguimiento de rivales: TicTac (local) y carreras de PitWall (por equipos
  // lo da el servidor; individuales, se calcula en el móvil).
  const trackingAvailable = !isTraining && !!source?.getTracking && (
    raceInfo?.source === 'infolap'
    || (isPitWall && (raceInfo.mode ?? 'race') === 'race')
  );

  // Grabación de stints (solo modo entrenamiento).
  const recorder = useStintRecorder();
  const [pending, setPending] = useState<number[] | null>(null);
  const [setup, setSetup] = useState<StintSetup>({});
  /** Los stints ya guardados, para rellenar la pista y copiar el último setup. */
  const [guardados, setGuardados] = useState<StintMeta[]>([]);

  const recLaps = recorder.laps;
  const recBest = recLaps.length ? Math.min(...recLaps) : null;
  const recAvg = recLaps.length
    ? Math.round(recLaps.reduce((a, b) => a + b, 0) / recLaps.length)
    : null;

  function onStop() {
    const laps = recorder.stop();
    if (laps.length === 0) {
      Alert.alert(t.turno.stintVacio, t.turno.stintVacioTexto);
      return;
    }
    setSetup({});
    setGuardados([]);
    setPending(laps);
    // Normalmente se entrena en la misma pista que la última vez: se propone.
    void listStints().then(lista => {
      setGuardados(lista);
      const pista = ultimoStint(lista)?.setup.track;
      if (pista) setSetup(s => (s.track == null ? { ...s, track: pista } : s));
    });
  }

  /** Copia el setup del coche del último stint (de esta pista, si la tiene). */
  function copiarUltimoSetup() {
    const ultimo = ultimoStint(guardados, setup.track);
    if (ultimo) setSetup(s => ({ ...setupDelCoche(ultimo.setup), track: s.track ?? ultimo.setup.track }));
  }

  async function confirmSave() {
    if (!pending) return;
    const n = pending.length;
    await saveStint(pending, state.myLane ?? null, setup);
    setPending(null);
    Alert.alert(t.turno.stintGuardado, t.turno.stintGuardadoTexto(n), [
      { text: t.turno.verEntrenamientos, onPress: () => navigation.push('Training') },
      { text: 'OK', style: 'cancel' },
    ]);
  }

  const header = (
    <Header
      source={sourceLabel(raceInfo?.source)}
      name={state.selfName ?? null}
      voiceOn={settings.enabled}
      onToggleVoice={() => toggle('enabled')}
    />
  );

  // ── Vista de espera: PRE-CARRERA (aún no empieza) o DESCANSO (no corres la
  // manga en curso). En ambos casos mostramos el horario y, sobre todo, dejamos
  // configurar la app (voz + estrategia) mientras esperas tu turno. Sin voz
  // (la app silencia eventos cuando no es turno; cuando llegue su manga, se
  // pasa solo a 'my-turn').
  if (state.status === 'resting' || state.status === 'pre-race') {
    const isPre = state.status === 'pre-race';
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.content}>
        <BackButton />
        {header}
        <AvisoSinConexion />
        <AvisoManga state={state} conSiguiente={false} />

        {state.isFinal ? (
          <Card style={styles.hero}>
            <Text style={styles.finalTitle}>FINAL</Text>
            <Text style={[type.body, styles.centerText]}>{t.turno.finalTexto}</Text>
          </Card>
        ) : (
          <Card style={styles.hero}>
            <Text style={styles.waitTitle}>
              {isPre ? t.turno.noEmpezada : t.turno.descansas}
            </Text>
            {!isPre && state.currentMangaNum != null && !mangaCerrada(state) && (
              <Text style={[type.body, styles.waitSub]}>
                {t.turno.ahoraManga(state.currentMangaNum)}
                {state.totalMangas != null && ` / ${state.totalMangas}`}
                {state.remainingMs != null && t.turno.quedan(fmtRemaining(state.remainingMs))}
              </Text>
            )}
            {state.nextMangaInfo ? (
              <View style={styles.waitStats}>
                <Stat
                  label={isPre ? t.turno.primeraManga : t.turno.proximaManga}
                  ayuda={a.proximaManga}
                  value={String(state.nextMangaInfo.mangaNum)}
                  align="center"
                  style={styles.waitStat}
                />
                <View style={styles.vDivider} />
                <Stat
                  label={t.comun.tituloCarril}
                  ayuda={a.carrilProximo}
                  value={String(state.nextMangaInfo.lane)}
                  color={colors.accent}
                  align="center"
                  style={styles.waitStat}
                />
              </View>
            ) : (
              <Text style={[type.body, styles.waitSub]}>
                {isPre
                  ? t.turno.descansasToda
                  : isPitWall
                    ? t.turno.sinProxima
                    : t.turno.tictacSinPlan}
              </Text>
            )}
          </Card>
        )}

        {/* Config disponible mientras esperas (PitWall y TicTac nuevo). */}
        {fullData && !isTraining && (
          <>
            <Accesos
              navigation={navigation}
              strategy={strategyAvailable}
              tracking={trackingAvailable}
              pendingCount={pendingCount}
            />
            <Section title={t.turno.vozYAjustes}>
              {isTicTacLive && <MangaDurationControl />}
              <VoiceControls settings={settings} toggle={toggle} update={update} full={fullData} clasificacion={clasificacion} />
            </Section>
          </>
        )}
      </ScrollView>
    );
  }

  // ── Vista "mi turno" ───────────────────────────────────────────────────
  const tone = lapTone(state.lastLapMs, state.bestLapMs);
  const delta = lapDeltaLabel(state.lastLapMs, state.bestLapMs, t.ui);
  // Vueltas que completaré en esta manga si mantengo la media. También en
  // pausa (el restante no avanza y la cifra sigue valiendo); no con la manga
  // terminada o cancelada.
  const estimacion = state.estadoManga !== 'terminada' && state.estadoManga !== 'cancelada'
    ? estimarVueltasManga({ lapCount: state.lapCount, remainingMs: state.remainingMs, avgLapMs: state.avgLapMs })
    : null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <BackButton />
      {header}
      <AvisoSinConexion />
      <AvisoManga state={state} conSiguiente />
      {/* TicTac nuevo con la carrera vista desde el principio. */}
      {state.totalMangas != null && state.currentMangaNum != null && (
        <Text style={[type.label, styles.mangaDe]}>
          {state.currentMangaNum === state.totalMangas
            ? t.turno.ultimaMangaDe(state.totalMangas)
            : t.turno.mangaDe(state.currentMangaNum, state.totalMangas)}
        </Text>
      )}

      {/* ── Tarjeta principal ─────────────────────────────────────────── */}
      <Card style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.lanePill}>
            <Text style={styles.lanePillText}>{t.comun.carril(state.myLane ?? '—')}</Text>
          </View>
          <View style={styles.heroTopRight}>
            {estimacion != null && (
              <View style={styles.remaining}>
                <EtiquetaAyuda texto={t.turno.vueltasEstimadas} ayuda={a.vueltasEstimadas} style={type.label} />
                <Text style={styles.remainingValue}>
                  ≈ {partesEstimacion(estimacion).enteras}
                  <Text style={styles.estimacionComa}>
                    {t.comun.sepDecimal}{partesEstimacion(estimacion).coma}
                  </Text>
                </Text>
              </View>
            )}
            {state.remainingMs != null && (
              <View style={styles.remaining}>
                <EtiquetaAyuda texto={t.turno.restante} ayuda={a.restante} style={type.label} />
                <Text style={styles.remainingValue}>{fmtRemaining(state.remainingMs)}</Text>
              </View>
            )}
          </View>
        </View>

        <EtiquetaAyuda
          texto={t.turno.ultimaVuelta}
          ayuda={a.ultimaVuelta}
          style={type.label}
          contenedorStyle={styles.heroLabel}
        />
        <Text
          style={[type.hero, styles.heroValue, { color: TONE_COLOR[tone] }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {fmt(state.lastLapMs)}
        </Text>
        <Text style={[styles.delta, { color: TONE_COLOR[tone] }]}>{delta ?? ' '}</Text>

        <View style={styles.divider} />
        <View style={styles.statsRow}>
          <Stat label={t.turno.rapida} ayuda={a.rapida} value={fmt(state.bestLapMs)} color={state.bestLapMs != null ? colors.best : undefined} />
          <Stat label={t.turno.mediaCarril} ayuda={a.mediaCarril} value={fmt(state.avgLapMs)} />
          <Stat label={t.comun.tituloVueltas} ayuda={a.vueltas} value={String(state.lapCount)} />
        </View>
      </Card>

      {/* ── Carrera ───────────────────────────────────────────────────── */}
      {state.position != null && (
        <Card style={styles.card}>
          <View style={styles.statsRow}>
            <View style={styles.positionBox}>
              <EtiquetaAyuda texto={t.comun.tituloPosicion} ayuda={a.posicion} style={type.label} />
              <Text style={styles.positionValue} numberOfLines={1} adjustsFontSizeToFit>
                P{state.position}
                <Text style={styles.positionTotal}> / {state.totalParticipants ?? '?'}</Text>
              </Text>
            </View>
            <Stat
              label={t.comun.delante}
              ayuda={a.delante}
              value={fmtGap(state.gapAheadLaps, state.gapAheadMs, t)}
              sub={state.aheadName}
              small
            />
            <Stat
              label={t.comun.detras}
              ayuda={a.detras}
              value={fmtGap(state.gapBehindLaps, state.gapBehindMs, t)}
              sub={state.behindName}
              small
            />
          </View>
          {fullData && (
            <>
              <View style={styles.divider} />
              <View style={styles.inlineStat}>
                <EtiquetaAyuda texto={t.turno.mediaParaSubir} ayuda={a.mediaParaSubir} style={type.label} />
                <Text style={styles.inlineValue}>{fmt(state.avgToCatchMs)}</Text>
              </View>
            </>
          )}
        </Card>
      )}

      {isPitWall && (
        <Card style={styles.card}>
          <View style={styles.statsRow}>
            <Stat label={t.turno.salidas} ayuda={a.salidas} value={String(state.exitCount)} small />
            <Stat label={t.turno.pitStops} ayuda={a.pitStops} value={String(state.pitStopCount)} small />
          </View>
        </Card>
      )}

      {!isTraining && (
        <Accesos
          navigation={navigation}
          strategy={strategyAvailable}
          tracking={trackingAvailable}
          pendingCount={pendingCount}
        />
      )}

      {/* ── Entreno GO (solo modo entrenamiento) ───────────────────────── */}
      {isTraining && (
        <Section title={t.turno.registroEntreno}>
          <Pressable
            onPress={() => (recorder.recording ? onStop() : recorder.start())}
            style={({ pressed }) => [
              styles.goBtn,
              recorder.recording ? styles.goBtnStop : styles.goBtnStart,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.goBtnText}>
              {recorder.recording ? t.turno.detenerGuardar : t.turno.entrenoGo}
            </Text>
          </Pressable>
          {recorder.recording && (
            <Card style={styles.card}>
              <View style={styles.statsRow}>
                <Stat label={t.comun.tituloVueltas} value={String(recLaps.length)} />
                <Stat label={t.comun.tituloMejor} value={fmt(recBest)} />
                <Stat label={t.comun.tituloMedia} value={fmt(recAvg)} />
              </View>
            </Card>
          )}
          <View style={styles.card}>
            <NavRow title={t.entrenos.titulo} onPress={() => navigation.push('Training')} />
          </View>
        </Section>
      )}

      {/* ── Ajustes (plegados: en carrera lo importante son los datos) ─── */}
      <Section
        title={t.turno.vozYAjustes}
        collapsible
        initiallyOpen={false}
        summary={voiceSummary(settings, fullData, clasificacion, t)}
      >
        {isTicTacLive && <MangaDurationControl />}
        <VoiceControls settings={settings} toggle={toggle} update={update} full={fullData} clasificacion={clasificacion} />
      </Section>

      {/* ── Modal: datos del stint al detener ──────────────────────────── */}
      <Modal
        visible={pending != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPending(null)}
      >
        <View style={styles.modalBackdrop}>
          {/* Desplazable: con siete campos y el teclado abierto no cabe en un móvil pequeño. */}
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t.turno.guardarStint}</Text>
            <Text style={styles.modalSub}>{t.turno.guardarStintSub(pending?.length ?? 0)}</Text>
            <SetupField
              label={t.coche.pista}
              value={setup.track}
              onChange={v => setSetup(s => ({ ...s, track: v }))}
            />
            {guardados.length > 0 && (
              <Pressable onPress={copiarUltimoSetup} style={styles.copiarBtn} hitSlop={8}>
                <Text style={styles.copiarTexto}>⧉ {t.turno.copiarUltimo}</Text>
              </Pressable>
            )}
            <SetupField
              label={t.coche.modeloCoche}
              value={setup.carModel}
              onChange={v => setSetup(s => ({ ...s, carModel: v }))}
            />
            <SetupField
              label={t.coche.motor}
              value={setup.motor}
              onChange={v => setSetup(s => ({ ...s, motor: v }))}
            />
            <SetupField
              label={t.coche.neumatico}
              value={setup.tire}
              onChange={v => setSetup(s => ({ ...s, tire: v }))}
            />
            <SetupField
              label={t.coche.medidaLlanta}
              value={setup.rim}
              onChange={v => setSetup(s => ({ ...s, rim: v }))}
            />
            <SetupField
              label={t.coche.corona}
              value={setup.crown}
              onChange={v => setSetup(s => ({ ...s, crown: v }))}
            />
            <SetupField
              label={t.coche.pinon}
              value={setup.pinion}
              onChange={v => setSetup(s => ({ ...s, pinion: v }))}
            />
            <View style={styles.modalBtns}>
              <Button label={t.turno.descartar} variant="ghost" onPress={() => setPending(null)} style={styles.flex} />
              <Button label={t.comun.guardar} onPress={confirmSave} style={styles.flex} />
            </View>
          </View>
          </ScrollView>
        </View>
      </Modal>

    </ScrollView>
  );
}

// Cabecera: fuente + nombre a la izquierda; interruptor general de voz a la
// derecha, siempre visible (es lo que más se toca en pista).
function Header({ source, name, voiceOn, onToggleVoice }: {
  source: string;
  name: string | null;
  voiceOn: boolean;
  onToggleVoice: () => void;
}) {
  const { t } = useIdioma();
  return (
    <View style={styles.header}>
      <View style={styles.flex}>
        <Text style={type.label}>{source}</Text>
        {!!name && <Text style={[type.heading, styles.headerName]} numberOfLines={1}>{name}</Text>}
      </View>
      <Chip label={voiceOn ? t.turno.vozOn : t.turno.vozOff} active={voiceOn} onPress={onToggleVoice} />
    </View>
  );
}

function mangaCerrada(s: LiveState): boolean {
  return s.estadoManga === 'terminada' || s.estadoManga === 'cancelada';
}

// Aviso del estado de la manga (PitWall): pausada, terminada o detenida con
// STOP. En curso no se muestra nada. `conSiguiente`: añadir la próxima manga
// del piloto (en la vista de espera ya sale en su tarjeta).
function AvisoManga({ state, conSiguiente }: { state: LiveState; conSiguiente: boolean }) {
  const { t } = useIdioma();
  const { raceInfo } = useDataSource();
  // El TicTac no manda el plan: tras cerrar una manga solo sabemos que viene otra.
  const sinPlan = raceInfo?.source === 'infolap' && !state.isFinal;
  const e = state.estadoManga;
  if (e == null || e === 'en-curso') return null;
  let titulo: string;
  let texto: string | null;
  let color: string;
  if (e === 'pausada') {
    titulo = t.turno.mangaPausa;
    texto = t.turno.mangaPausaTexto;
    color = colors.slow;
  } else if (e === 'cancelada') {
    titulo = t.turno.mangaDetenida;
    texto = t.turno.mangaDetenidaTexto;
    color = colors.danger;
  } else {
    titulo = t.turno.mangaTerminada;
    const sig = state.nextMangaInfo;
    texto = !conSiguiente ? null
      : sig ? t.turno.proximaMangaCarril(sig.mangaNum, sig.lane)
      : sinPlan ? t.turno.esperandoSiguiente
      : t.turno.sinMasMangas;
    color = colors.accent;
  }
  return (
    <View style={[styles.aviso, { borderColor: color }]}>
      <Text style={[styles.avisoTitulo, { color }]}>{titulo}</Text>
      {!!texto && <Text style={styles.avisoTexto}>{texto}</Text>}
    </View>
  );
}

// Accesos a Estrategia y Seguimiento. Reutilizado en "mi turno" y en la vista
// de espera (pre-carrera / descanso) para poder configurar antes.
function Accesos({ navigation, strategy, tracking, pendingCount }: {
  navigation: Nav;
  strategy: boolean;
  tracking: boolean;
  pendingCount: number;
}) {
  const { t } = useIdioma();
  if (!strategy && !tracking) return null;
  return (
    <View style={styles.accesos}>
      {strategy && (
        <NavRow
          title={t.turno.estrategia}
          subtitle={pendingCount > 0 ? t.turno.cambiosPendientes : t.turno.planAvisos}
          badge={pendingCount}
          onPress={() => navigation.push('Strategy')}
        />
      )}
      {tracking && (
        <NavRow
          title={t.turno.seguimiento}
          subtitle={t.turno.seguimientoSub}
          onPress={() => navigation.push('Tracking')}
        />
      )}
    </View>
  );
}

function SetupField({
  label, value, onChange,
}: { label: string; value?: string; onChange: (v: string) => void }) {
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={type.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value ?? ''}
        onChangeText={onChange}
        placeholder="—"
        placeholderTextColor="#4a525e"
      />
    </View>
  );
}

// Resumen de la sección plegada: "Voz ON · 5 avisos".
function voiceSummary(s: VoiceSettings, full: boolean, clasificacion: boolean, t: Textos): string {
  if (!s.enabled) return t.turno.vozOff;
  const avisos = full
    ? [s.sayLaps, s.sayPositionChange, s.sayHalfManga, s.sayLastMinute, s.sayLast30s,
       s.sayAveragesEveryMin > 0,
       ...(clasificacion
         ? [s.sayRaceAvgEveryMin > 0, s.sayGapsEveryMin > 0, s.sayCatchUpEveryMin > 0]
         : [])]
    : [s.sayLaps];
  const n = avisos.filter(Boolean).length;
  return t.turno.vozResumen(n);
}

// Duración de manga para TicTac: no la transmite y sin ella no hay tiempo
// restante, avisos de fin, proyección ni media para subir. El TicTac nuevo la
// deja deducir al cerrar la primera manga; lo configurado aquí manda.
function MangaDurationControl() {
  const { source, state } = useDataSource();
  const [min, setMin] = useMangaDurationMin();
  const { t } = useIdioma();
  const detectada = state.detectedMangaMs != null ? Math.round(state.detectedMangaMs / 60_000) : null;
  useEffect(() => {
    source?.setMangaDurationMs?.(min > 0 ? min * 60_000 : null);
  }, [source, min]);
  return (
    <Card style={styles.settingsCard}>
      <Text style={type.label}>{t.turno.duracionManga}</Text>
      <View style={styles.stepperRow}>
        <Pressable
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          onPress={() => setMin(min - 1)}
        >
          <Text style={styles.stepBtnText}>−</Text>
        </Pressable>
        <Text style={styles.stepValue}>
          {min > 0 ? t.turno.minutos(min)
            : detectada != null ? t.turno.minutosDetectada(detectada)
            : t.turno.sinConfigurar}
        </Text>
        <Pressable
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          onPress={() => setMin(min + 1)}
        >
          <Text style={styles.stepBtnText}>+</Text>
        </Pressable>
      </View>
      <Text style={type.caption}>
        {t.turno.duracionTexto} {t.turno.duracionDetecta}
        {detectada != null && min > 0 && detectada !== min && ` ${t.turno.duracionNoCoincide(detectada)}`}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, paddingBottom: 40 },
  flex: { flex: 1 },
  pressed: { opacity: 0.65 },
  mangaDe: { marginBottom: spacing.md },

  // Cabecera
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  headerName: { marginTop: 2 },

  // Aviso de estado de la manga
  aviso: {
    marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.md,
    borderWidth: 1, backgroundColor: colors.surface,
  },
  avisoTitulo: { fontSize: 18, fontWeight: '800' },
  avisoTexto: { ...type.body, marginTop: spacing.xs },

  // Tarjeta principal
  hero: { marginTop: spacing.lg, paddingVertical: spacing.xl },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lanePill: {
    backgroundColor: colors.accentFill, borderRadius: radius.sm,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  lanePillText: { color: colors.onAccent, fontSize: 18, fontWeight: '800' },
  heroTopRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  remaining: { alignItems: 'flex-end' },
  estimacionComa: { fontSize: 16 },
  remainingValue: { ...type.statSmall, fontSize: 24, color: colors.textSoft, marginTop: 2 },
  heroLabel: { marginTop: spacing.xl, textAlign: 'center' },
  heroValue: { textAlign: 'center', marginTop: spacing.xs },
  delta: { textAlign: 'center', fontSize: 16, fontWeight: '700', ...type.tabular },
  divider: { height: 1, backgroundColor: colors.borderSoft, marginVertical: spacing.lg },
  statsRow: { flexDirection: 'row', gap: spacing.md },

  // Carrera
  card: { marginTop: spacing.md },
  positionBox: { flex: 1, minWidth: 0 },
  positionValue: { ...type.stat, fontSize: 34, color: colors.accent, marginTop: spacing.xs },
  positionTotal: { fontSize: 18, color: colors.textMuted, fontWeight: '600' },
  inlineStat: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inlineValue: { ...type.statSmall },

  accesos: { marginTop: spacing.lg, gap: spacing.sm },

  // Vista de espera
  finalTitle: {
    color: colors.accent, fontSize: 48, fontWeight: '800', letterSpacing: 4,
    textAlign: 'center', marginBottom: spacing.sm,
  },
  centerText: { textAlign: 'center' },
  waitTitle: { ...type.title, fontSize: 24, textAlign: 'center' },
  waitSub: { textAlign: 'center', marginTop: spacing.sm, color: colors.textMuted },
  waitStats: { flexDirection: 'row', alignItems: 'stretch', marginTop: spacing.xl },
  waitStat: { paddingVertical: spacing.xs },
  vDivider: { width: 1, backgroundColor: colors.borderSoft },

  // Ajustes
  settingsCard: { marginBottom: spacing.md },
  stepperRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.lg, marginVertical: spacing.md,
  },
  stepBtn: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  stepBtnText: { color: colors.accent, fontSize: 24, fontWeight: '700' },
  stepValue: { ...type.statSmall, minWidth: 130, textAlign: 'center' },

  // Entreno GO
  goBtn: { paddingVertical: 18, borderRadius: radius.md, alignItems: 'center' },
  goBtnStart: { backgroundColor: colors.success },
  goBtnStop:  { backgroundColor: colors.dangerSoft },
  goBtnText:  { color: colors.text, fontSize: 18, fontWeight: '800' },

  // Modal de guardado
  modalBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center', padding: 24,
  },
  modalScroll: { flexGrow: 1, justifyContent: 'center' },
  modalCard: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.xl },
  modalTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  modalSub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  copiarBtn: { marginTop: spacing.md, alignSelf: 'flex-start' },
  copiarTexto: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  input: {
    marginTop: 4, backgroundColor: colors.bg, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border,
    color: colors.text, fontSize: 16, paddingHorizontal: 12, paddingVertical: 10,
  },
  modalBtns: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
});
