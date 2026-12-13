// Dato numérico con su etiqueta: "VUELTA RÁPIDA / 5.23". Cifras tabulares
// para que no bailen al actualizarse. `sub` es una línea pequeña debajo
// (p. ej. el nombre del rival en los gaps). Con `ayuda`, tocar la etiqueta
// abre un globo que explica el dato.

import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import EtiquetaAyuda from './EtiquetaAyuda';
import { colors, spacing, type } from './theme';

interface Props {
  label: string;
  ayuda?: string | null;
  value: string;
  sub?: string | null;
  small?: boolean;
  color?: string;
  align?: 'left' | 'center';
  style?: StyleProp<ViewStyle>;
}

export default function Stat({ label, ayuda, value, sub, small, color, align = 'left', style }: Props) {
  const textAlign = align;
  return (
    <View style={[styles.root, style]}>
      <EtiquetaAyuda texto={label} ayuda={ayuda} style={[type.label, { textAlign }]} />
      <Text
        style={[small ? type.statSmall : type.stat, styles.value, { textAlign }, color != null && { color }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      {!!sub && <Text style={[styles.sub, { textAlign }]} numberOfLines={1}>{sub}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minWidth: 0 },
  value: { marginTop: spacing.xs },
  sub: { color: colors.textFaint, fontSize: 12, marginTop: 2 },
});
