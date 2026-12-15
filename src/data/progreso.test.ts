import { mediaLimpiaMs, miResultado, progresoPista, regularidadMs, vueltasLimpias } from './progreso';
import type { Stint } from './trainingStore';

describe('vueltas limpias', () => {
  it('fuera las que pasan de la mejor en más de un 10 %', () => {
    expect(vueltasLimpias([8000, 8100, 9000, 7900])).toEqual([8000, 8100, 7900]);
  });

  it('media limpia y regularidad, solo con 3 limpias o más', () => {
    expect(mediaLimpiaMs([8000, 8200, 12000])).toBeNull();
    expect(mediaLimpiaMs([8000, 8200, 8100, 12000])).toBe(8100);
    expect(regularidadMs([8000, 8000, 8000])).toBe(0);
    expect(regularidadMs([8000, 8200, 8100])).toBeCloseTo(81.65, 1);
    expect(regularidadMs([8000])).toBeNull();
  });
});

function stint(id: string, fecha: string, track: string, lapTimes: number[]): Stint {
  return {
    id, savedAt: `2026-12-${fecha}T10:00:00.000Z`, lane: 1, lapCount: lapTimes.length,
    bestMs: Math.min(...lapTimes), avgMs: lapTimes.reduce((a, b) => a + b, 0) / lapTimes.length,
    setup: { track, carModel: 'Slot.it' }, lapTimes,
  };
}

describe('progresoPista', () => {
  const stints = [
    stint('b', '10', 'Llinars', [7900, 8000, 8100, 7950]),
    stint('a', '01', 'llinars ', [8100, 8200, 8300, 8150]),
    stint('c', '12', 'Llinars', [7800, 9500, 8400, 8600]),
    stint('x', '05', 'El Sot', [6000, 6100, 6050]),
  ];
  const p = progresoPista(stints, 'Llinars');

  it('los stints de la pista, del más antiguo al más reciente', () => {
    expect(p.puntos.map(x => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('récord: la mejor vuelta; mejor media: la mejor media limpia', () => {
    expect(p.record?.id).toBe('c');
    expect(p.mejorMedia?.id).toBe('b');
  });

  it('sin stints en la pista, vacío', () => {
    expect(progresoPista(stints, 'Montmeló')).toEqual({ puntos: [], record: null, mejorMedia: null });
  });
});

describe('miResultado', () => {
  const fila = (position: number, name: string) => ({
    position, entityId: position, entityType: 'driver' as const, name, totalLaps: 100 - position,
    bestLapMs: 7800 + position, avgLapMs: 8000 + position, totalTimeMs: null, mangasRaced: 4,
  });
  const standings = [fila(1, 'Ana'), fila(2, 'Beto'), fila(3, 'Carla')];

  it('por el nombre elegido al terminar', () => {
    expect(miResultado({ standings, yo: ' beto ' })).toMatchObject({ posicion: 2, total: 3, nombre: 'Beto', mejorMs: 7802 });
  });

  it('las guardadas antes, por el seguimiento', () => {
    const seguimiento = {
      max: 5, tracked: [], candidates: [], hasClean: false, pinRequired: false, local: true,
      teams: [{ name: 'Carla', isMe: true, color: null, laps: 0, bestMs: null, avgMs: null, avgCleanMs: null, lanes: [] }],
    };
    expect(miResultado({ standings, seguimiento })?.posicion).toBe(3);
  });

  it('sin saber quién eras, o sin estar en la clasificación, null', () => {
    expect(miResultado({ standings })).toBeNull();
    expect(miResultado({ standings, yo: 'Dani' })).toBeNull();
  });
});
