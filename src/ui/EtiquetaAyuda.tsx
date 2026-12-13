// Etiqueta de un dato con ayuda: al tocarla sale un globo junto a ella con
// una explicación breve de qué es. Se cierra tocando en cualquier sitio.
//
// Sin `ayuda` es un <Text> normal, así que los componentes pueden pasarla
// opcional. La marca «ⓘ» tras el texto indica que se puede tocar.

import { useRef, useState } from 'react';
import {
  Modal, Pressable, StyleSheet, Text, View, useWindowDimensions,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';

import { useIdioma } from '../i18n/IdiomaContext';
import { colors, radius, spacing } from './theme';

interface Props {
  texto: string;
  ayuda?: string | null;
  style?: StyleProp<TextStyle>;
  /** Estilo del contenedor tocable (p. ej. `flex: 1` en una fila). */
  contenedorStyle?: StyleProp<ViewStyle>;
  numberOfLines?: number;
}

interface Ancla { x: number; y: number; w: number; h: number }

export default function EtiquetaAyuda({ texto, ayuda, style, contenedorStyle, numberOfLines = 1 }: Props) {
  const ref = useRef<View>(null);
  const [ancla, setAncla] = useState<Ancla | null>(null);
  const { t } = useIdioma();

  if (!ayuda) return <Text style={style} numberOfLines={numberOfLines}>{texto}</Text>;

  const abrir = () => {
    ref.current?.measureInWindow((x, y, w, h) => setAncla({ x, y, w, h }));
  };

  return (
    <>
      <Pressable
        ref={ref}
        onPress={abrir}
        hitSlop={8}
        style={contenedorStyle}
        accessibilityRole="button"
        accessibilityLabel={texto}
        accessibilityHint={t.ui.verAyuda}
      >
        <Text style={style} numberOfLines={numberOfLines}>
          {texto}
          <Text style={styles.marca}>{' ⓘ'}</Text>
        </Text>
      </Pressable>
      {ancla && <Globo ancla={ancla} titulo={texto} texto={ayuda} onCerrar={() => setAncla(null)} />}
    </>
  );
}

const MARGEN = 12;
const ANCHO_MAX = 300;
/** Alto que se reserva para decidir si el globo cabe debajo de la etiqueta. */
const ALTO_PREVISTO = 160;
const FLECHA = 12;

function Globo({ ancla, titulo, texto, onCerrar }: {
  ancla: Ancla; titulo: string; texto: string; onCerrar: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const ancho = Math.min(width - MARGEN * 2, ANCHO_MAX);
  const centro = ancla.x + ancla.w / 2;
  const left = Math.max(MARGEN, Math.min(centro - ancho / 2, width - ancho - MARGEN));
  const debajo = ancla.y + ancla.h + ALTO_PREVISTO < height;
  const posicion: ViewStyle = debajo
    ? { top: ancla.y + ancla.h + FLECHA / 2 + 4 }
    : { bottom: height - ancla.y + FLECHA / 2 + 4 };
  // La flecha apunta al centro de la etiqueta, sin salirse de las esquinas.
  const flechaLeft = Math.max(radius.md, Math.min(centro - left - FLECHA / 2, ancho - radius.md - FLECHA));

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onCerrar}>
      <Pressable style={styles.fondo} onPress={onCerrar} accessibilityRole="button">
        <View style={[styles.globo, { width: ancho, left }, posicion]}>
          <View
            style={[
              styles.flecha,
              { left: flechaLeft },
              debajo ? styles.flechaArriba : styles.flechaAbajo,
            ]}
          />
          <Text style={styles.titulo}>{titulo}</Text>
          <Text style={styles.texto}>{texto}</Text>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  marca: { color: colors.textFaint, fontWeight: '400' },
  fondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  globo: {
    position: 'absolute',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  flecha: {
    position: 'absolute',
    width: FLECHA,
    height: FLECHA,
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.border,
    transform: [{ rotate: '45deg' }],
  },
  flechaArriba: { top: -FLECHA / 2 - 1, borderLeftWidth: 1, borderTopWidth: 1 },
  flechaAbajo: { bottom: -FLECHA / 2 - 1, borderRightWidth: 1, borderBottomWidth: 1 },
  titulo: {
    color: colors.text, fontSize: 13, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 0.6,
  },
  texto: { color: colors.textSoft, fontSize: 14, lineHeight: 20, marginTop: spacing.xs },
});
