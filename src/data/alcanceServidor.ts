// ¿Responde el servidor PitWall de una carrera guardada? Antes de bajar su
// Excel: si la carrera se corrió en otro servidor (el de la pista) y desde
// aquí no se llega, iOS esperaría ~60 s por cada descarga antes de rendirse.

/** Lo más que se espera a que el servidor conteste. */
export const ESPERA_ALCANCE_MS = 5_000;

/** true si el servidor contesta algo (cualquier estado HTTP) a tiempo. */
export async function servidorResponde(
  baseUrl: string,
  esperaMs = ESPERA_ALCANCE_MS,
  pedir: typeof fetch = fetch,
): Promise<boolean> {
  const control = new AbortController();
  const espera = setTimeout(() => control.abort(), esperaMs);
  try {
    await pedir(`${baseUrl}/api/mobile/session`, { signal: control.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(espera);
  }
}

/** «http://192.168.1.20:3000» → «192.168.1.20», para enseñarlo al piloto. */
export function hostDe(baseUrl: string): string {
  return baseUrl.replace(/^[a-z]+:\/\//i, '').replace(/[:/].*$/, '');
}
