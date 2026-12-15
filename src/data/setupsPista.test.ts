import {
  pistasDe, rankingSetups, setupDelCoche, stintsDePista, ultimoStint,
} from './setupsPista';
import type { StintMeta, StintSetup } from './trainingStore';

let n = 0;
function stint(setup: StintSetup, bestMs: number | null, avgMs: number | null, lapCount = 10, dia = ++n): StintMeta {
  return {
    id: String(dia), savedAt: `2026-12-${String(dia).padStart(2, '0')}T10:00:00.000Z`,
    lane: 1, lapCount, bestMs, avgMs, setup,
  };
}

const slotit = { carModel: 'Slot.it', motor: 'Flat6', tire: 'P6' };
const nsr = { carModel: 'NSR', motor: 'King', tire: 'Supergrip' };

describe('pistasDe', () => {
  it('sin repetir por mayúsculas ni espacios, con la escritura más reciente, en orden', () => {
    const stints = [
      stint({ track: 'llinars' }, 8000, 8200, 10, 1),
      stint({ track: 'Llinars ' }, 8000, 8200, 10, 2),
      stint({ track: 'El Sot' }, 8000, 8200, 10, 3),
      stint({}, 8000, 8200, 10, 4),
    ];
    expect(pistasDe(stints)).toEqual(['El Sot', 'Llinars']);
  });
});

describe('stintsDePista', () => {
  const a = stint({ track: 'Llinars' }, 1, 1);
  const b = stint({ track: 'El Sot' }, 1, 1);
  it('filtra por pista sin mirar mayúsculas', () => {
    expect(stintsDePista([a, b], 'LLINARS')).toEqual([a]);
  });
  it('null = todos', () => {
    expect(stintsDePista([a, b], null)).toEqual([a, b]);
  });
});

describe('ultimoStint', () => {
  const viejoLlinars = stint({ track: 'Llinars', ...slotit }, 1, 1, 10, 10);
  const nuevoSot = stint({ track: 'El Sot', ...nsr }, 1, 1, 10, 11);
  it('el más reciente de esa pista', () => {
    expect(ultimoStint([nuevoSot, viejoLlinars], 'llinars')).toBe(viejoLlinars);
  });
  it('sin pista (o una sin stints), el más reciente de todos', () => {
    expect(ultimoStint([viejoLlinars, nuevoSot])).toBe(nuevoSot);
    expect(ultimoStint([viejoLlinars, nuevoSot], 'Montmeló')).toBe(nuevoSot);
  });
  it('sin stints, null', () => {
    expect(ultimoStint([])).toBeNull();
  });
});

describe('setupDelCoche', () => {
  it('quita la pista', () => {
    expect(setupDelCoche({ track: 'Llinars', ...slotit })).toEqual(slotit);
  });
});

describe('rankingSetups', () => {
  it('agrupa por setup y ordena por mejor vuelta', () => {
    const r = rankingSetups([
      stint({ track: 'Llinars', ...slotit }, 7900, 8100),
      stint({ track: 'Llinars', ...slotit }, 7810, 7960),
      stint({ track: 'Llinars', ...nsr }, 7850, 7900),
      stint({ track: 'El Sot', ...nsr }, 6000, 6100),   // otra pista: no cuenta
    ], 'Llinars');
    expect(r.map(g => [g.setup.carModel, g.stints, g.mejorMs, g.mejorMediaMs])).toEqual([
      ['Slot.it', 2, 7810, 7960],
      ['NSR', 1, 7850, 7900],
    ]);
  });

  it('el mismo setup aunque cambien mayúsculas o espacios', () => {
    const r = rankingSetups([
      stint({ track: 'Llinars', carModel: 'Slot.it ', motor: 'flat6' }, 7900, 8100),
      stint({ track: 'Llinars', carModel: 'slot.it', motor: 'Flat6' }, 7810, 7960),
    ], 'Llinars');
    expect(r).toHaveLength(1);
    expect(r[0]!.stints).toBe(2);
  });

  it('las tandas cortas no cuentan para la media', () => {
    const r = rankingSetups([stint({ track: 'Llinars', ...slotit }, 7810, 7700, 3)], 'Llinars');
    expect(r[0]).toMatchObject({ mejorMs: 7810, mejorMediaMs: null });
  });

  it('a igual mejor vuelta, gana la mejor media', () => {
    const r = rankingSetups([
      stint({ track: 'Llinars', ...slotit }, 7810, 8000),
      stint({ track: 'Llinars', ...nsr }, 7810, 7950),
    ], 'Llinars');
    expect(r.map(g => g.setup.carModel)).toEqual(['NSR', 'Slot.it']);
  });

  it('los stints sin datos del coche no son un setup', () => {
    expect(rankingSetups([stint({ track: 'Llinars' }, 7800, 7900)], 'Llinars')).toEqual([]);
  });
});
