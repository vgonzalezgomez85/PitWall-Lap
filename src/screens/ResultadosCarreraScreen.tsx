// Página de resultados de una carrera guardada: la exportación autocontenida
// de PitWall Manager («Exportar para GitHub»: clasificación, gráficos y datos
// dentro), descargada al móvil. Se ve sin conexión, dentro de la app.
// La descarga la hace el detalle del histórico antes de abrir esta pantalla.
// Es la única pantalla que deja girar el móvil: en horizontal caben mejor las
// tablas anchas.

import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WebView } from 'react-native-webview';
import { Paths } from 'expo-file-system';

import { rutaLocalVigente } from '../data/descargasCarrera';
import { getSnapshot } from '../data/historyStore';
import { useIdioma } from '../i18n/IdiomaContext';
import BackButton from '../ui/BackButton';
import { useGiroLibre } from '../ui/orientacion';
import type { RootStackParamList } from '../navigation';
import { colors } from '../ui/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'ResultadosCarrera'>;

export default function ResultadosCarreraScreen({ route }: Props) {
  const { clave } = route.params;
  /** undefined = cargando; null = no está en el móvil. */
  const [pagina, setPagina] = useState<{ uri: string; nombre: string } | null | undefined>(undefined);
  const { t } = useIdioma();
  useGiroLibre();
  const { width, height } = useWindowDimensions();
  const horizontal = width > height;
  // En horizontal, la muesca va a un lado: que no tape la página ni el botón.
  const insets = useSafeAreaInsets();
  const lados = { paddingLeft: insets.left, paddingRight: insets.right };

  useEffect(() => {
    let vivo = true;
    void getSnapshot(clave).then(snap => {
      if (!vivo) return;
      const uri = rutaLocalVigente(snap?.resultadosLocalPath);
      setPagina(snap && uri ? { uri, nombre: snap.name } : null);
    });
    return () => { vivo = false; };
  }, [clave]);

  return (
    <View style={[styles.root, lados]}>
      {/* En horizontal, cabecera en una sola línea: el alto es lo que falta. */}
      <View style={[styles.cabecera, horizontal && styles.cabeceraHorizontal]}>
        <BackButton />
        {pagina && (
          <Text style={[styles.titulo, horizontal && styles.tituloHorizontal]} numberOfLines={1}>{pagina.nombre}</Text>
        )}
      </View>
      {pagina === undefined ? (
        <View style={styles.centro}><ActivityIndicator color={colors.accent} /></View>
      ) : pagina === null ? (
        <View style={styles.centro}><Text style={styles.aviso}>{t.historial.resultadosNoGuardados}</Text></View>
      ) : (
        <WebView
          style={styles.web}
          source={{ uri: pagina.uri }}
          originWhitelist={['*']}
          // iOS: la página es un fichero del móvil; puede leer la carpeta de la app.
          allowingReadAccessToURL={Paths.document.uri}
          allowFileAccess
          startInLoadingState
          renderLoading={() => <View style={styles.cargando}><ActivityIndicator color={colors.accent} /></View>}
          // Los enlaces de fuera (licencia, GitHub…) al navegador, no aquí dentro.
          onShouldStartLoadWithRequest={req => {
            if (/^https?:/i.test(req.url)) {
              void Linking.openURL(req.url);
              return false;
            }
            return true;
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0d13' },
  cabecera: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  cabeceraHorizontal: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 0, paddingBottom: 0 },
  titulo: { color: colors.text, fontSize: 18, fontWeight: '700' },
  tituloHorizontal: { flex: 1, fontSize: 16 },
  web: { flex: 1, backgroundColor: '#0a0d13' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  cargando: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0a0d13' },
  aviso: { color: '#9aa3ad', fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
