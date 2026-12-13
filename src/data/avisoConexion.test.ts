import { AvisoConexion, RETARDO_AVISO_CAIDA_MS } from './avisoConexion';

describe('AvisoConexion', () => {
  it('un corte breve no se avisa ni a la caída ni a la vuelta', () => {
    const a = new AvisoConexion();
    a.perdida(0);
    expect(a.revisar(RETARDO_AVISO_CAIDA_MS - 1)).toBe(false);
    expect(a.recuperada()).toBe(false);
    expect(a.revisar(RETARDO_AVISO_CAIDA_MS * 3)).toBe(false);
    expect(a.sinConexion).toBe(false);
  });

  it('una caída larga se avisa una vez y su vuelta también', () => {
    const a = new AvisoConexion();
    a.perdida(1000);
    a.perdida(3000);   // otro `connection-lost` no reinicia la cuenta
    expect(a.revisar(1000 + RETARDO_AVISO_CAIDA_MS)).toBe(true);
    expect(a.sinConexion).toBe(true);
    expect(a.revisar(60_000)).toBe(false);
    expect(a.recuperada()).toBe(true);
    expect(a.sinConexion).toBe(false);
    expect(a.recuperada()).toBe(false);
  });
});
