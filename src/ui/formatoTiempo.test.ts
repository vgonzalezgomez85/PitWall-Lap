import { centesimas, fmtDiferencia, fmtTiempo } from './formatoTiempo';

describe('fmtTiempo', () => {
  it('trunca las centésimas, como el cronómetro y la voz', () => {
    expect(fmtTiempo(7816)).toBe('7.81');
    expect(fmtTiempo(7819)).toBe('7.81');
    expect(fmtTiempo(7810)).toBe('7.81');
    expect(fmtTiempo(7809)).toBe('7.80');
  });

  it('centésimas con dos cifras y segundos de más de una', () => {
    expect(fmtTiempo(10_005)).toBe('10.00');
    expect(fmtTiempo(12_345)).toBe('12.34');
  });

  it('una media con decimales de milisegundo también se corta', () => {
    expect(fmtTiempo(7819.6)).toBe('7.81');
  });

  it('sin tiempo, raya', () => {
    expect(fmtTiempo(null)).toBe('—');
    expect(fmtTiempo(undefined)).toBe('—');
    expect(fmtTiempo(Number.NaN)).toBe('—');
  });
});

describe('centesimas', () => {
  it('trunca hacia cero', () => {
    expect(centesimas(7816)).toBe(781);
    expect(centesimas(-56)).toBe(-5);
  });
});

describe('fmtDiferencia', () => {
  it('con signo, a partir de lo que se ve', () => {
    expect(fmtDiferencia(8046, 7816)).toBe('+0.23');
    expect(fmtDiferencia(7766, 7816)).toBe('−0.05');
    expect(fmtDiferencia(9049, 7816)).toBe('+1.23');
  });

  it('7.80 frente a 7.79 es una centésima aunque sea 1 ms', () => {
    expect(fmtDiferencia(7800, 7799)).toBe('+0.01');
  });

  it('dentro de la misma centésima, 0.00', () => {
    expect(fmtDiferencia(7819, 7811)).toBe('0.00');
  });
});
