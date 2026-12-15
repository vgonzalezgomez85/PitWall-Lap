import { lapDeltaLabel, lapTone } from './lapTone';

describe('lapTone', () => {
  it('sin datos es neutral', () => {
    expect(lapTone(null, 5000)).toBe('neutral');
    expect(lapTone(5000, null)).toBe('neutral');
    expect(lapTone(5000, 0)).toBe('neutral');
  });

  it('igual o por debajo de la mejor es mejor vuelta', () => {
    expect(lapTone(5000, 5000)).toBe('best');
    expect(lapTone(4990, 5000)).toBe('best');
  });

  it('dentro del 2 % es buena; por encima, lenta', () => {
    expect(lapTone(5100, 5000)).toBe('good');
    expect(lapTone(5101, 5000)).toBe('slow');
  });
});

describe('lapDeltaLabel', () => {
  it('indica la mejor vuelta o el delta', () => {
    expect(lapDeltaLabel(5000, 5000)).toBe('Mejor vuelta');
    expect(lapDeltaLabel(5230, 5000)).toBe('+0.23 vs mejor');
    expect(lapDeltaLabel(null, 5000)).toBeNull();
  });

  it('la diferencia cuadra con los tiempos que se ven (truncados)', () => {
    // 7.81 frente a 7.80 en pantalla: +0.01, aunque en ms sean 0,018 s.
    expect(lapDeltaLabel(7819, 7801)).toBe('+0.01 vs mejor');
  });
});
