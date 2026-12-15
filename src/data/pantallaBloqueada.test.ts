import {
  cambiaLoVisible, datosPantallaBloqueada, fmtRestante, lineaPrincipal, lineaSecundaria,
  MARGEN_FIN_MS,
} from './pantallaBloqueada';
import { emptyLiveState, type LiveState } from './types';
import { textosDe } from '../i18n';

const t = textosDe('es');
const AHORA = 1_000_000;

function estado(parche: Partial<LiveState>): LiveState {
  return { ...emptyLiveState(), ...parche };
}

const corriendo = estado({
  status: 'my-turn', currentMangaNum: 3, myLane: 2, lapCount: 45,
  lastLapMs: 7816, bestLapMs: 7649, position: 3, totalParticipants: 12,
  remainingMs: 135_000,
});

describe('fmtRestante', () => {
  it('minutos y segundos, redondeando hacia arriba', () => {
    expect(fmtRestante(135_000)).toBe('2:15');
    expect(fmtRestante(134_001)).toBe('2:15');
    expect(fmtRestante(5_000)).toBe('0:05');
    expect(fmtRestante(-300)).toBe('0:00');
  });
});

describe('datosPantallaBloqueada', () => {
  it('en pista: tiempos truncados, posición y hora de fin', () => {
    const d = datosPantallaBloqueada(corriendo, 'Copa', t, AHORA);
    expect(d).toEqual({
      titulo: 'Copa',
      estado: 'Manga 3 · Carril 2',
      ultima: '7.81',
      mejor: '7.64',
      posicion: 'P3/12',
      vueltas: 45,
      finMs: AHORA + 135_000,
      restante: '2:15',
    });
  });

  it('en pausa: sin hora de fin, con el restante fijo', () => {
    const d = datosPantallaBloqueada({ ...corriendo, estadoManga: 'pausada' }, 'Copa', t, AHORA);
    expect(d.estado).toBe('Manga 3 · Carril 2 · En pausa');
    expect(d.finMs).toBeNull();
    expect(d.restante).toBe('2:15');
  });

  it('sin vueltas ni posición', () => {
    const d = datosPantallaBloqueada(estado({}), 'Copa', t, AHORA);
    expect(d.estado).toBe('Esperando la salida');
    expect(d.ultima).toBeNull();
    expect(d.posicion).toBeNull();
    expect(d.finMs).toBeNull();
  });

  it('descanso, final y carrera terminada', () => {
    expect(datosPantallaBloqueada(estado({ status: 'resting' }), '', t, AHORA).estado)
      .toBe('Descansas esta manga');
    expect(datosPantallaBloqueada(estado({ status: 'resting', isFinal: true }), '', t, AHORA).estado)
      .toBe('Ya has corrido todas tus mangas');
    const fin = datosPantallaBloqueada(estado({ status: 'race-finished', remainingMs: 5000 }), '', t, AHORA);
    expect(fin.estado).toBe('Carrera terminada');
    expect(fin.finMs).toBeNull();
  });

  it('posición sin total', () => {
    expect(datosPantallaBloqueada(estado({ position: 4 }), '', t, AHORA).posicion).toBe('P4');
  });
});

describe('cambiaLoVisible', () => {
  const base = datosPantallaBloqueada(corriendo, 'Copa', t, AHORA);

  it('la primera vez, siempre', () => {
    expect(cambiaLoVisible(null, base)).toBe(true);
  });

  it('el reloj que avanza solo no obliga a mandar nada', () => {
    const luego = datosPantallaBloqueada({ ...corriendo, remainingMs: 134_000 }, 'Copa', t, AHORA + 1000);
    expect(cambiaLoVisible(base, luego)).toBe(false);
  });

  it('la hora de fin que se mueve más del margen, sí', () => {
    const saltada = { ...base, finMs: (base.finMs as number) + MARGEN_FIN_MS + 1 };
    expect(cambiaLoVisible(base, saltada)).toBe(true);
  });

  it('una vuelta nueva o un cambio de posición, sí', () => {
    expect(cambiaLoVisible(base, { ...base, ultima: '7.70', vueltas: 46 })).toBe(true);
    expect(cambiaLoVisible(base, { ...base, posicion: 'P2/12' })).toBe(true);
  });

  it('en pausa cuenta el restante fijo', () => {
    const p1 = { ...base, finMs: null, restante: '2:15' };
    expect(cambiaLoVisible(base, p1)).toBe(true);
    expect(cambiaLoVisible(p1, { ...p1 })).toBe(false);
    expect(cambiaLoVisible(p1, { ...p1, restante: '2:14' })).toBe(true);
  });
});

describe('líneas de la notificación', () => {
  it('con datos', () => {
    const d = datosPantallaBloqueada(corriendo, 'Copa', t, AHORA);
    expect(lineaPrincipal(d, t)).toBe('P3/12 · Última 7.81');
    expect(lineaSecundaria(d, t)).toBe('Manga 3 · Carril 2 · Mejor 7.64 · 45 vueltas');
  });

  it('en pausa añade lo que queda', () => {
    const d = datosPantallaBloqueada({ ...corriendo, estadoManga: 'pausada' }, 'Copa', t, AHORA);
    expect(lineaSecundaria(d, t)).toContain('Quedan 2:15');
  });

  it('sin datos: el estado y el título', () => {
    const d = datosPantallaBloqueada(estado({}), 'Copa', t, AHORA);
    expect(lineaPrincipal(d, t)).toBe('Esperando la salida');
    expect(lineaSecundaria(d, t)).toBe('Copa');
  });
});
