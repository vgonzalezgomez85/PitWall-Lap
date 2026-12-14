import { hostDe, servidorResponde } from './alcanceServidor';

describe('servidorResponde', () => {
  it('cualquier respuesta HTTP cuenta como que responde', async () => {
    const pedir = jest.fn(async () => new Response('', { status: 404 }));
    expect(await servidorResponde('http://10.0.0.5:3000', 1000, pedir as unknown as typeof fetch)).toBe(true);
    expect(pedir).toHaveBeenCalledWith('http://10.0.0.5:3000/api/mobile/session', expect.anything());
  });

  it('un error de red es que no responde', async () => {
    const pedir = jest.fn(async () => { throw new TypeError('Network request failed'); });
    expect(await servidorResponde('http://10.0.0.5:3000', 1000, pedir as unknown as typeof fetch)).toBe(false);
  });

  it('no espera más de lo indicado a un servidor que no contesta', async () => {
    jest.useFakeTimers();
    try {
      const pedir = (_: unknown, init?: RequestInit) => new Promise<Response>((_r, rechazar) => {
        init?.signal?.addEventListener('abort', () => rechazar(new Error('abort')));
      });
      const p = servidorResponde('http://10.0.0.5:3000', 1000, pedir as unknown as typeof fetch);
      jest.advanceTimersByTime(1000);
      expect(await p).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('hostDe', () => {
  it('se queda con el host', () => {
    expect(hostDe('http://192.168.1.20:3000')).toBe('192.168.1.20');
    expect(hostDe('http://pista.local')).toBe('pista.local');
  });
});
