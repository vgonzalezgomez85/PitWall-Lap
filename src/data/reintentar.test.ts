import { reintentar } from './reintentar';

describe('reintentar', () => {
  const sinEspera = jest.fn(async () => {});

  it('devuelve el primer resultado y no sigue intentando', async () => {
    const intento = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('servidor');
    expect(await reintentar(intento, 3, 1500, sinEspera)).toBe('servidor');
    expect(intento).toHaveBeenCalledTimes(2);
  });

  it('null si ningún reintento da resultado; espera antes de cada uno', async () => {
    sinEspera.mockClear();
    const intento = jest.fn().mockResolvedValue(null);
    expect(await reintentar(intento, 3, 1500, sinEspera)).toBeNull();
    expect(intento).toHaveBeenCalledTimes(3);
    expect(sinEspera).toHaveBeenCalledTimes(3);
    expect(sinEspera).toHaveBeenCalledWith(1500);
  });

  it('un intento que falla cuenta como sin resultado', async () => {
    const intento = jest.fn().mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce(7);
    expect(await reintentar(intento, 2, 10, sinEspera)).toBe(7);
  });
});
