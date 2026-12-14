// Orientación de la pantalla. La app va en vertical; las pantallas que lo
// necesitan (la página de resultados, con tablas anchas) dejan girar el móvil
// mientras están delante y, al salir, vuelven a vertical.
//
// En `app.json` la orientación es libre (`default`): es lo que permite girar
// esas pantallas. El vertical lo pone la app al arrancar (`fijarVertical`).

import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import * as ScreenOrientation from 'expo-screen-orientation';

/** Vuelve a vertical (o se queda en vertical). */
export function fijarVertical(): void {
  void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
}

/** Mientras la pantalla está delante, el móvil se puede girar. */
export function useGiroLibre(): void {
  useFocusEffect(
    useCallback(() => {
      void ScreenOrientation.unlockAsync().catch(() => {});
      return fijarVertical;
    }, []),
  );
}
