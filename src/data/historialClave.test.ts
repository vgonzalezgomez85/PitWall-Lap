import { claveNueva, esLaMismaCarrera, nombreFichero, yaGuardada } from './historialClave';
import type { RaceStatsSnapshot } from './types';

type Clasificacion = RaceStatsSnapshot['standings'];

function clasif(filas: [string, number][]): Clasificacion {
  return filas.map(([name, totalLaps], i) => ({
    position: i + 1, entityId: i + 1, entityType: 'team', name, totalLaps,
    bestLapMs: null, avgLapMs: null, totalTimeMs: null, mangasRaced: 1,
  }));
}

const guardada = {
  raceId: 5, name: 'Copa Llinars',
  startedAt: '2026-12-10T18:00:00.000Z',
  standings: clasif([['Rojo', 300], ['Azul', 298], ['Verde', 290]]),
};

describe('esLaMismaCarrera', () => {
  it('la misma que vuelve a llegar al cerrar otra tanda', () => {
    const siguiente = { ...guardada, standings: clasif([['Rojo', 400], ['Azul', 395], ['Verde', 380]]) };
    expect(esLaMismaCarrera(guardada, siguiente)).toBe(true);
  });

  it('reabierta en PitWall Manager: hora nueva, mismos resultados o más vueltas', () => {
    const reabierta = { ...guardada, startedAt: '2026-12-14T10:30:00.000Z' };
    expect(esLaMismaCarrera(guardada, reabierta)).toBe(true);
  });

  it('otra carrera con el mismo número en otro PitWall no lo es', () => {
    const delClub = {
      raceId: 5, name: 'Resistencia 6h', startedAt: '2026-12-12T09:00:00.000Z',
      standings: clasif([['Rojo', 900], ['Azul', 898]]),
    };
    expect(esLaMismaCarrera(guardada, delClub)).toBe(false);
  });

  it('mismo número y nombre, pero otra edición (otra hora y menos vueltas)', () => {
    const otraEdicion = {
      ...guardada, startedAt: '2027-12-10T18:00:00.000Z',
      standings: clasif([['Rojo', 40], ['Azul', 38], ['Verde', 35]]),
    };
    expect(esLaMismaCarrera(guardada, otraEdicion)).toBe(false);
  });

  it('el número tiene que coincidir', () => {
    expect(esLaMismaCarrera(guardada, { ...guardada, raceId: 6 })).toBe(false);
  });

  it('número como texto o como número da igual', () => {
    expect(esLaMismaCarrera(guardada, { ...guardada, raceId: '5' })).toBe(true);
  });

  it('las de TicTac (id único por sesión) se reconocen por la hora', () => {
    const tictac = {
      raceId: 'tictac-1765390000000', name: 'TicTac 10/12/2026 18:00',
      startedAt: '2026-12-10T18:00:00.000Z', standings: [],
    };
    expect(esLaMismaCarrera(tictac, { ...tictac, standings: clasif([['Ana', 10]]) })).toBe(true);
  });
});

describe('claveNueva', () => {
  it('el número si está libre', () => {
    expect(claveNueva(5, ['4', '6'])).toBe('5');
  });

  it('con el número ocupado, «número~2», «número~3»…', () => {
    expect(claveNueva(5, ['5'])).toBe('5~2');
    expect(claveNueva(5, ['5', '5~2'])).toBe('5~3');
  });
});

describe('nombreFichero', () => {
  it('deja las claves normales como están', () => {
    expect(nombreFichero('5')).toBe('5');
    expect(nombreFichero('5~2')).toBe('5~2');
    expect(nombreFichero('tictac-1765390000000')).toBe('tictac-1765390000000');
  });

  it('cambia lo que no vale en un nombre de fichero', () => {
    expect(nombreFichero('a/b:c')).toBe('a_b_c');
  });
});

describe('yaGuardada', () => {
  const locales = [{ raceId: 5, name: 'Copa Llinars' }];

  it('la misma carrera del servidor no se repite en la lista', () => {
    expect(yaGuardada(locales, { id: 5, name: ' copa llinars ' })).toBe(true);
  });

  it('otra con el mismo número (otro PitWall) sí se enseña', () => {
    expect(yaGuardada(locales, { id: 5, name: 'Resistencia 6h' })).toBe(false);
  });
});
