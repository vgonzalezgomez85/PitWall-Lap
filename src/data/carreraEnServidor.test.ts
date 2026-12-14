import { candidatas, carreraEnServidor, mismosResultados, type CarreraListada } from './carreraEnServidor';
import type { RaceStatsSnapshot } from './types';

type Clasificacion = RaceStatsSnapshot['standings'];

function clasif(filas: [string, number][]): Clasificacion {
  return filas.map(([name, totalLaps], i) => ({
    position: i + 1, entityId: i + 1, entityType: 'team', name, totalLaps,
    bestLapMs: null, avgLapMs: null, totalTimeMs: null, mangasRaced: 1,
  }));
}

const equipos = clasif([['Rojo', 500], ['Azul', 498], ['Verde', 490], ['Negro', 480], ['Blanco', 470]]);

const lista: CarreraListada[] = [
  // Reabierta hoy: las horas ya no son las del día que se corrió.
  { id: 82, name: '1000 KM EL SOT', startedAt: '2026-12-14T10:30:54.780Z', finishedAt: '2026-12-14T10:31:19.791Z' },
  { id: 12, name: 'Copa Slot.it Llinars', startedAt: '2026-12-10T18:00:00.000Z', finishedAt: '2026-12-10T21:40:00.000Z' },
];

/** Servidor falso: la lista y los resultados de cada carrera. */
function servidor(resultados: Record<number, { format: string; standings: Clasificacion }>, carreras = lista) {
  return jest.fn(async (url: string) => {
    if (url.endsWith('/api/mobile/races')) return new Response(JSON.stringify({ races: carreras }));
    const m = /\/races\/(\d+)\/results$/.exec(url);
    const r = m ? resultados[Number(m[1])] : undefined;
    return r
      ? new Response(JSON.stringify({ race: { format: r.format }, standings: r.standings }))
      : new Response('', { status: 404 });
  }) as unknown as typeof fetch & jest.Mock;
}

const guardada = {
  raceId: 40, name: '1000 KM EL SOT', format: 'team' as const,
  startedAt: '2026-12-12T08:15:21.419Z', finishedAt: '2026-12-12T20:27:39.154Z', standings: equipos,
};

describe('candidatas', () => {
  it('por nombre; seguras si además coincide la hora', () => {
    const c = candidatas(lista, { raceId: 1, name: ' copa slot.it llinars ', startedAt: '2026-12-10T18:00:00.000Z', finishedAt: '' });
    expect(c.seguras.map(r => r.id)).toEqual([12]);
    expect(c.porComprobar).toEqual([]);
  });

  it('mismo nombre con otras horas: por comprobar', () => {
    const c = candidatas(lista, guardada);
    expect(c.seguras).toEqual([]);
    expect(c.porComprobar.map(r => r.id)).toEqual([82]);
  });

  it('otro nombre no es candidata aunque coincidan id u hora', () => {
    const c = candidatas(lista, { raceId: 82, name: 'Otra', startedAt: '2026-12-14T10:30:54.780Z', finishedAt: '' });
    expect(c.seguras).toEqual([]);
    expect(c.porComprobar).toEqual([]);
  });

  it('la misma hora escrita de otra forma vale', () => {
    const c = candidatas(lista, { raceId: 1, name: '1000 KM EL SOT', startedAt: '2026-12-14T11:30:54.780+01:00', finishedAt: '' });
    expect(c.seguras.map(r => r.id)).toEqual([82]);
  });
});

describe('mismosResultados', () => {
  it('los mismos participantes con las mismas vueltas', () => {
    expect(mismosResultados(equipos, equipos)).toBe(true);
  });

  it('guardada a media carrera (menos vueltas) también vale', () => {
    expect(mismosResultados(clasif([['Rojo', 200], ['Azul', 199], ['Verde', 190], ['Negro', 180], ['Blanco', 170]]), equipos)).toBe(true);
  });

  it('otra edición con los mismos equipos no: alguno tiene menos vueltas', () => {
    expect(mismosResultados(equipos, clasif([['Rojo', 520], ['Azul', 480], ['Verde', 495], ['Negro', 485], ['Blanco', 471]]))).toBe(false);
  });

  it('pocos participantes en común no', () => {
    expect(mismosResultados(equipos, clasif([['Rojo', 600], ['Azul', 600], ['Otro', 600]]))).toBe(false);
  });

  it('sin resultados guardados no se puede comprobar', () => {
    expect(mismosResultados([], equipos)).toBe(false);
  });
});

describe('carreraEnServidor', () => {
  it('la carrera reabierta (otras horas) se reconoce por sus resultados', async () => {
    const pedir = servidor({ 82: { format: 'team', standings: equipos } });
    expect((await carreraEnServidor('http://10.0.0.2:3000', guardada, pedir))?.id).toBe(82);
    expect(pedir).toHaveBeenCalledWith('http://10.0.0.2:3000/api/mobile/races/82/results');
  });

  it('con la hora coincidente no hace falta mirar resultados', async () => {
    const pedir = servidor({});
    const snap = { ...guardada, startedAt: '2026-12-14T10:30:54.780Z' };
    expect((await carreraEnServidor('http://x', snap, pedir))?.id).toBe(82);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it('mismo nombre pero otros resultados u otro formato: no está', async () => {
    const otra = clasif([['Rojo', 10], ['Azul', 10], ['Verde', 10], ['Negro', 10], ['Blanco', 10]]);
    expect(await carreraEnServidor('http://x', guardada, servidor({ 82: { format: 'team', standings: otra } }))).toBeNull();
    expect(await carreraEnServidor('http://x', guardada, servidor({ 82: { format: 'individual', standings: equipos } }))).toBeNull();
  });

  it('null si el servidor falla o no contesta', async () => {
    const mal = jest.fn(async () => new Response('', { status: 500 }));
    expect(await carreraEnServidor('http://x', guardada, mal as unknown as typeof fetch)).toBeNull();
    const caido = jest.fn(async () => { throw new TypeError('Network request failed'); });
    expect(await carreraEnServidor('http://x', guardada, caido as unknown as typeof fetch)).toBeNull();
  });
});
