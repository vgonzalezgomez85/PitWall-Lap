import { INTERVALO_SONDEO_MS, SILENCIO_SONDEO_MS, SIN_RESPUESTA_MS, VigiaUdp } from './vigiaUdp';

describe('VigiaUdp', () => {
  it('con paquetes llegando no sondea ni da la conexión por perdida', () => {
    const v = new VigiaUdp(0);
    for (let t = 1000; t <= 60_000; t += 1000) {
      v.recibido(t - 500);
      expect(v.revisar(t)).toEqual({ sondear: false, primerSondeo: false, perdida: false });
    }
  });

  it('tras el silencio sondea cada intervalo y, sin respuesta, la da por perdida una vez', () => {
    const v = new VigiaUdp(0);
    expect(v.revisar(SILENCIO_SONDEO_MS - 1).sondear).toBe(false);
    const primero = v.revisar(SILENCIO_SONDEO_MS);
    expect(primero).toEqual({ sondear: true, primerSondeo: true, perdida: false });
    expect(v.revisar(SILENCIO_SONDEO_MS + 1000).sondear).toBe(false);
    expect(v.revisar(SILENCIO_SONDEO_MS + INTERVALO_SONDEO_MS)).toEqual({ sondear: true, primerSondeo: false, perdida: false });
    const caida = v.revisar(SILENCIO_SONDEO_MS + SIN_RESPUESTA_MS);
    expect(caida.perdida).toBe(true);
    expect(v.perdida).toBe(true);
    // Sigue sondeando, pero la pérdida no se repite.
    const despues = v.revisar(SILENCIO_SONDEO_MS + SIN_RESPUESTA_MS + INTERVALO_SONDEO_MS);
    expect(despues).toEqual({ sondear: true, primerSondeo: false, perdida: false });
  });

  it('un TicTac parado que contesta al sondeo no cuenta como caída', () => {
    const v = new VigiaUdp(0);
    let t = SILENCIO_SONDEO_MS;
    for (let i = 0; i < 10; i++) {
      expect(v.revisar(t)).toMatchObject({ sondear: true, perdida: false });
      v.recibido(t + 50);   // «OK» del TicTac
      t += SILENCIO_SONDEO_MS + 50;
    }
    expect(v.perdida).toBe(false);
  });

  it('el primer paquete tras la caída la da por recuperada', () => {
    const v = new VigiaUdp(0);
    v.revisar(SILENCIO_SONDEO_MS);
    v.revisar(SILENCIO_SONDEO_MS + SIN_RESPUESTA_MS);
    expect(v.recibido(20_000)).toBe(true);
    expect(v.recibido(20_100)).toBe(false);
    expect(v.perdida).toBe(false);
  });

  it('forzarSondeo sondea ya, sin esperar al silencio', () => {
    const v = new VigiaUdp(0);
    v.recibido(10_000);
    v.forzarSondeo(10_500);
    expect(v.revisar(10_500)).toMatchObject({ sondear: true, primerSondeo: true });
  });
});
