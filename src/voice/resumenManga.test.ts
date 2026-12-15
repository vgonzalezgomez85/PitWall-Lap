import { textosDe } from '../i18n';
import { resumenManga, type DatosManga } from './resumenManga';

const v = textosDe('es').voz;
const tiempo = (ms: number) => (ms / 1000).toFixed(2).replace('.', ' ');

const base: DatosManga = {
  mangaNum: 3, vueltas: 42, tiemposValidos: [7810, 7960, 8110], posInicio: 4, posFin: 3,
};

describe('resumenManga', () => {
  it('la frase completa', () => {
    expect(resumenManga(base, v, tiempo))
      .toBe('Manga 3: 42 vueltas, mejor 7 81, media 7 96, has ganado una posición');
  });

  it('posiciones perdidas, en plural', () => {
    expect(resumenManga({ ...base, posInicio: 2, posFin: 5 }, v, tiempo)).toMatch(/has perdido 3 posiciones$/);
  });

  it('misma posición: no se dice nada de ella', () => {
    expect(resumenManga({ ...base, posFin: 4 }, v, tiempo)).toBe('Manga 3: 42 vueltas, mejor 7 81, media 7 96');
  });

  it('sin posición (la fuente no la da)', () => {
    expect(resumenManga({ ...base, posInicio: null, posFin: null }, v, tiempo)).not.toMatch(/posici/);
  });

  it('sin número de manga, sin «Manga N»', () => {
    expect(resumenManga({ ...base, mangaNum: null }, v, tiempo)).toMatch(/^42 vueltas/);
  });

  it('con una sola vuelta válida no hay media', () => {
    expect(resumenManga({ ...base, vueltas: 2, tiemposValidos: [7810], posFin: 4 }, v, tiempo))
      .toBe('Manga 3: 2 vueltas, mejor 7 81');
  });

  it('una vuelta, en singular', () => {
    expect(resumenManga({ ...base, vueltas: 1, tiemposValidos: [], posFin: 4 }, v, tiempo)).toBe('Manga 3: una vuelta');
  });

  it('sin vueltas no hay resumen', () => {
    expect(resumenManga({ ...base, vueltas: 0, tiemposValidos: [] }, v, tiempo)).toBeNull();
  });

  it('en otro idioma', () => {
    expect(resumenManga(base, textosDe('en').voz, tiempo))
      .toBe('Heat 3: 42 laps, best 7 81, average 7 96, up one position');
  });
});
