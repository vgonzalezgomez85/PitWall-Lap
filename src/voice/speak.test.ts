jest.mock('react-native-tts', () => ({}));
jest.mock('../../modules/backgroundtts', () => ({}));

import { speakTime } from './speak';
import { fmtTiempo } from '../ui/formatoTiempo';

describe('speakTime', () => {
  it('segundos y centésimas, sin "con"', () => {
    expect(speakTime(12_450)).toBe('12 45');
    expect(speakTime(10_050)).toBe('10 05');
  });

  it('las centésimas exactas se dicen "cero cero", no "segundos"', () => {
    expect(speakTime(10_000)).toBe('10 cero cero');
    expect(speakTime(10_009)).toBe('10 cero cero');   // truncado, no redondeado
  });

  it('sin tiempo', () => {
    expect(speakTime(null)).toBe('sin tiempo');
  });
});

describe('pantalla y voz dicen lo mismo', () => {
  // La pantalla copia el corte de la voz: «7.81» en pantalla es «7 81» al oído.
  it.each([7816, 7810, 7809, 10_005, 12_345, 7819.6, 59_999])('%p ms', ms => {
    const [s, cs] = fmtTiempo(ms).split('.');
    expect(speakTime(ms)).toBe(cs === '00' ? `${s} cero cero` : `${s} ${cs}`);
  });
});
