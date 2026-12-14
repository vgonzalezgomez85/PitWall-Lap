// Peticiones HTTP al servidor de la pista con un tiempo máximo.
//
// `fetch` no tiene tiempo límite: si el portátil se apaga o el WiFi se cae a
// mitad, la petición espera a que el sistema corte la conexión (en iOS, más de
// un minuto) y la pantalla se queda en «Cargando…» o «Conectando…». En la red
// local el servidor contesta en milisegundos; si no lo ha hecho en unos
// segundos, no va a hacerlo.

/** Lo más que se espera a una respuesta del servidor de la pista. */
export const ESPERA_SERVIDOR_MS = 8_000;

/** El servidor no contestó a tiempo (o no se llegó a él). */
export class ServidorNoResponde extends Error {
  constructor(readonly url: string) {
    super(`servidor-no-responde: ${url}`);
    this.name = 'ServidorNoResponde';
  }
}

export interface OpcionesEspera {
  esperaMs?: number;
  /** Para los tests. */
  pedir?: typeof fetch;
  init?: RequestInit;
}

/** Ejecuta `paso` con una señal que se aborta a los `esperaMs`. */
async function conEspera<T>(
  url: string,
  esperaMs: number,
  paso: (senal: AbortSignal) => Promise<T>,
): Promise<T> {
  const control = new AbortController();
  const espera = setTimeout(() => control.abort(), esperaMs);
  try {
    return await paso(control.signal);
  } catch (e) {
    if (control.signal.aborted) throw new ServidorNoResponde(url);
    throw e;
  } finally {
    clearTimeout(espera);
  }
}

/** Como `fetch`, pero se rinde a los `esperaMs` con `ServidorNoResponde`. */
export function pedirConEspera(
  url: string,
  { esperaMs = ESPERA_SERVIDOR_MS, pedir = fetch, init }: OpcionesEspera = {},
): Promise<Response> {
  return conEspera(url, esperaMs, senal => pedir(url, { ...init, signal: senal }));
}

/** JSON de una URL con tiempo máximo. Lanza `http-<estado>` si no es 2xx. */
export function pedirJsonConEspera<T>(
  url: string,
  { esperaMs = ESPERA_SERVIDOR_MS, pedir = fetch, init }: OpcionesEspera = {},
): Promise<T> {
  return conEspera(url, esperaMs, async senal => {
    const res = await pedir(url, { ...init, signal: senal });
    if (!res.ok) throw new Error(`http-${res.status}`);
    return (await res.json()) as T;
  });
}

/** Texto de un error para enseñarlo: el de «no responde» si es ese, o el suyo. */
export function textoDeError(err: unknown, noResponde: () => string): string {
  if (err instanceof ServidorNoResponde) return noResponde();
  return (err as Error)?.message ?? String(err);
}
