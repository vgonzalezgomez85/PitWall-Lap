// Reintenta algo que ya ha fallado: espera, prueba otra vez y así hasta dar
// con un resultado o agotar los reintentos. Pura, para testearla.
//
// Lo usa la búsqueda del servidor: justo después de actualizar la app, iOS
// tarda un rato en volver a dejarla salir a la red local (revisa el permiso de
// Red local) y los primeros intentos fallan aunque el servidor esté ahí.

/** Resultado del primer reintento que no dé null; null si ninguno. Cada
 *  reintento espera `pausaMs` antes de probar. */
export async function reintentar<T>(
  intento: () => Promise<T | null>,
  veces: number,
  pausaMs: number,
  esperar: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms)),
): Promise<T | null> {
  for (let i = 0; i < veces; i++) {
    await esperar(pausaMs);
    const r = await intento().catch(() => null);
    if (r != null) return r;
  }
  return null;
}
