import { seguimientoParaHistorial } from './historialSeguimiento';
import type { TrackingData } from './types';

function datos(conYo = true): TrackingData {
  return {
    max: 5,
    tracked: ['Rival'],
    candidates: [{ name: 'Rival', color: null }],
    teams: [
      ...(conYo ? [{ name: 'Yo', isMe: true, color: null, laps: 100, bestMs: 5000, avgMs: 5200, avgCleanMs: null, lanes: [] }] : []),
      { name: 'Rival', isMe: false, color: null, laps: 98, bestMs: 5100, avgMs: 5300, avgCleanMs: null, lanes: [] },
    ],
    hasClean: false,
    pinRequired: false,
    local: false,
  };
}

describe('seguimientoParaHistorial', () => {
  it('guarda el seguimiento de la misma carrera', async () => {
    const d = datos();
    const r = await seguimientoParaHistorial({ raceId: 7 }, { getTracking: async () => d }, { raceId: 7 });
    expect(r).toBe(d);
  });

  it('no mezcla el seguimiento de otra carrera', async () => {
    const getTracking = jest.fn(async () => datos());
    const r = await seguimientoParaHistorial({ raceId: 8 }, { getTracking }, { raceId: 7 });
    expect(r).toBeNull();
    expect(getTracking).not.toHaveBeenCalled();
  });

  it('sin id de carrera (TicTac) se acepta el de la fuente', async () => {
    const d = datos();
    const r = await seguimientoParaHistorial({ raceId: 'tictac-1' }, { getTracking: async () => d }, {});
    expect(r).toBe(d);
  });

  it('nada si la fuente no tiene seguimiento, falla o no hay participante propio', async () => {
    expect(await seguimientoParaHistorial({ raceId: 7 }, {}, { raceId: 7 })).toBeNull();
    expect(await seguimientoParaHistorial({ raceId: 7 }, null, null)).toBeNull();
    expect(await seguimientoParaHistorial(
      { raceId: 7 }, { getTracking: async () => { throw new Error('red'); } }, { raceId: 7 },
    )).toBeNull();
    expect(await seguimientoParaHistorial({ raceId: 7 }, { getTracking: async () => null }, { raceId: 7 })).toBeNull();
    expect(await seguimientoParaHistorial({ raceId: 7 }, { getTracking: async () => datos(false) }, { raceId: 7 })).toBeNull();
  });

  it('no espera indefinidamente a un servidor que no contesta', async () => {
    jest.useFakeTimers();
    try {
      const p = seguimientoParaHistorial(
        { raceId: 7 }, { getTracking: () => new Promise<TrackingData>(() => {}) }, { raceId: 7 }, 1000,
      );
      jest.advanceTimersByTime(1000);
      expect(await p).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});
