import {
  BACKOFF_MAX_MS, decidirRecuperacion, esperaReintento, MARGEN_RESPONDEDOR_MS, normalizarEstado,
  type SeguimientoPar,
} from './recuperacion';

const par = (estado: SeguimientoPar['estado'], extra: Partial<SeguimientoPar> = {}): SeguimientoPar => ({
  estado, desde: 0, intentos: 0, ultimoIntento: null, ...extra,
});

describe('recuperación de la malla de voz', () => {
  it('una conexión viva no se toca', () => {
    expect(decidirRecuperacion(par('connected'), true, 10 * 60_000)).toBe('nada');
    expect(decidirRecuperacion(par('connected'), false, 10 * 60_000)).toBe('nada');
  });

  it('caída del todo: el oferente la rehace al momento', () => {
    expect(decidirRecuperacion(par('failed'), true, 0)).toBe('rehacer');
    expect(decidirRecuperacion(par('closed'), true, 0)).toBe('rehacer');
  });

  it('el respondedor espera a que actúe el oferente y luego pide oferta', () => {
    expect(decidirRecuperacion(par('failed'), false, MARGEN_RESPONDEDOR_MS - 1)).toBe('nada');
    expect(decidirRecuperacion(par('failed'), false, MARGEN_RESPONDEDOR_MS)).toBe('pedirOferta');
  });

  it('un corte breve tiene margen para volver solo', () => {
    expect(decidirRecuperacion(par('disconnected'), true, 4999)).toBe('nada');
    expect(decidirRecuperacion(par('disconnected'), true, 5000)).toBe('rehacer');
  });

  it('una negociación que no termina se da por perdida a los 15 s', () => {
    expect(decidirRecuperacion(par('connecting'), true, 14_999)).toBe('nada');
    expect(decidirRecuperacion(par('connecting'), true, 15_000)).toBe('rehacer');
    expect(decidirRecuperacion(par('new'), false, 20_000)).toBe('pedirOferta');
  });

  it('sin conexión porque no llegó la oferta: el respondedor la pide', () => {
    expect(decidirRecuperacion(par('ausente'), false, 19_999)).toBe('nada');
    expect(decidirRecuperacion(par('ausente'), false, 20_000)).toBe('pedirOferta');
    // Al oferente le toca crearla en la reconciliación, no aquí.
    expect(decidirRecuperacion(par('ausente'), true, 60_000)).toBe('nada');
  });

  it('entre intentos la espera crece hasta un tope', () => {
    expect(esperaReintento(0)).toBe(0);
    expect(esperaReintento(1)).toBe(2000);
    expect(esperaReintento(2)).toBe(4000);
    expect(esperaReintento(3)).toBe(8000);
    expect(esperaReintento(20)).toBe(BACKOFF_MAX_MS);
  });

  it('cuenta desde el último intento, no desde que cayó', () => {
    const p = par('failed', { desde: 0, intentos: 2, ultimoIntento: 10_000 });
    expect(decidirRecuperacion(p, true, 13_999)).toBe('nada');
    expect(decidirRecuperacion(p, true, 14_000)).toBe('rehacer');
  });

  it('normaliza los estados de WebRTC', () => {
    expect(normalizarEstado('connected')).toBe('connected');
    expect(normalizarEstado('failed')).toBe('failed');
    expect(normalizarEstado('checking')).toBe('connecting');
    expect(normalizarEstado('')).toBe('connecting');
  });
});
