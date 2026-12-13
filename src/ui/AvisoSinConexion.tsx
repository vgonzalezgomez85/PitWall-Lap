// Aviso rojo de conexión perdida con el cronómetro (más de unos segundos, ver
// `avisoConexion`): los datos de la pantalla pueden ser viejos. La app
// reconecta sola. No pinta nada mientras haya conexión.

import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useDataSource } from '../data/sourceContext';
import { useIdioma } from '../i18n/IdiomaContext';
import { colors, radius, spacing, type } from './theme';

export default function AvisoSinConexion({ style }: { style?: StyleProp<ViewStyle> }) {
  const { sinConexion } = useDataSource();
  const { t } = useIdioma();
  if (!sinConexion) return null;
  return (
    <View style={[styles.aviso, style]} accessibilityRole="alert">
      <Text style={styles.titulo}>{t.turno.sinConexion}</Text>
      <Text style={styles.texto}>{t.turno.sinConexionTexto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  aviso: {
    marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface,
  },
  titulo: { fontSize: 18, fontWeight: '800', color: colors.danger },
  texto: { ...type.body, marginTop: spacing.xs },
});
