import { AJUSTES_POR_DEFECTO, normalizarAjustes } from './ajustes';

describe('normalizarAjustes', () => {
  it('sin nada guardado, valores por defecto (estrategia activada)', () => {
    expect(normalizarAjustes(null)).toEqual(AJUSTES_POR_DEFECTO);
    expect(normalizarAjustes(undefined)).toEqual(AJUSTES_POR_DEFECTO);
    expect(AJUSTES_POR_DEFECTO.estrategiaNeumaticos).toBe(true);
    expect(AJUSTES_POR_DEFECTO.radioDesbloqueada).toBe(false);
  });

  it('Radio solo desbloqueada si se guardó así', () => {
    expect(normalizarAjustes({ radioDesbloqueada: true }).radioDesbloqueada).toBe(true);
    expect(normalizarAjustes({ radioDesbloqueada: 'true' }).radioDesbloqueada).toBe(false);
  });

  it('respeta lo guardado', () => {
    expect(normalizarAjustes({ estrategiaNeumaticos: false }).estrategiaNeumaticos).toBe(false);
    expect(normalizarAjustes({ estrategiaNeumaticos: true }).estrategiaNeumaticos).toBe(true);
  });

  it('pantalla bloqueada: encendida salvo que se apagara', () => {
    expect(AJUSTES_POR_DEFECTO.pantallaBloqueada).toBe(true);
    expect(normalizarAjustes({}).pantallaBloqueada).toBe(true);
    expect(normalizarAjustes({ pantallaBloqueada: false }).pantallaBloqueada).toBe(false);
  });

  it('descarta valores que no son booleanos', () => {
    expect(normalizarAjustes({ estrategiaNeumaticos: 'no' })).toEqual(AJUSTES_POR_DEFECTO);
    expect(normalizarAjustes('basura')).toEqual(AJUSTES_POR_DEFECTO);
    expect(normalizarAjustes([])).toEqual(AJUSTES_POR_DEFECTO);
  });
});
