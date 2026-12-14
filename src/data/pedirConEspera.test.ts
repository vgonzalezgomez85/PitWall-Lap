import { pedirConEspera, pedirJsonConEspera, ServidorNoResponde } from './pedirConEspera';

/** Un `fetch` que no contesta nunca, salvo que se aborte su señal. */
function colgado(): typeof fetch & jest.Mock {
  return jest.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, rechazar) => {
    init?.signal?.addEventListener('abort', () => rechazar(new Error('Aborted')));
  })) as unknown as typeof fetch & jest.Mock;
}

describe('pedirConEspera', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('devuelve la respuesta si llega a tiempo', async () => {
    const pedir = jest.fn(async () => new Response('hola')) as unknown as typeof fetch;
    const res = await pedirConEspera('http://x/a', { pedir });
    expect(await res.text()).toBe('hola');
  });

  it('se rinde con ServidorNoResponde al pasar la espera', async () => {
    const promesa = pedirConEspera('http://x/a', { pedir: colgado(), esperaMs: 3_000 });
    jest.advanceTimersByTime(3_000);
    await expect(promesa).rejects.toBeInstanceOf(ServidorNoResponde);
  });

  it('antes de la espera, sigue esperando', async () => {
    let resuelta = false;
    const promesa = pedirConEspera('http://x/a', { pedir: colgado(), esperaMs: 3_000 })
      .catch(() => { resuelta = true; });
    jest.advanceTimersByTime(2_999);
    await Promise.resolve();
    expect(resuelta).toBe(false);
    jest.advanceTimersByTime(1);
    await promesa;
    expect(resuelta).toBe(true);
  });

  it('un error de red normal no se disfraza de «no responde»', async () => {
    const pedir = jest.fn(async () => { throw new Error('Network request failed'); }) as unknown as typeof fetch;
    await expect(pedirConEspera('http://x/a', { pedir })).rejects.toThrow('Network request failed');
  });
});

describe('pedirJsonConEspera', () => {
  it('devuelve el JSON', async () => {
    const pedir = jest.fn(async () => new Response(JSON.stringify({ a: 1 }))) as unknown as typeof fetch;
    await expect(pedirJsonConEspera<{ a: number }>('http://x/a', { pedir })).resolves.toEqual({ a: 1 });
  });

  it('un estado que no es 2xx es un error', async () => {
    const pedir = jest.fn(async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    await expect(pedirJsonConEspera('http://x/a', { pedir })).rejects.toThrow('http-404');
  });

  it('se rinde si el servidor no contesta', async () => {
    jest.useFakeTimers();
    try {
      const promesa = pedirJsonConEspera('http://x/a', { pedir: colgado(), esperaMs: 1_000 });
      jest.advanceTimersByTime(1_000);
      await expect(promesa).rejects.toBeInstanceOf(ServidorNoResponde);
    } finally {
      jest.useRealTimers();
    }
  });
});
