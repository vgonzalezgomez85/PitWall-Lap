// Carreras individuales de PitWall: el servidor solo da seguimiento por
// equipos, así que la app lo acumula con las vueltas del socket.

jest.mock('socket.io-client', () => {
  const { EventEmitter } = require('events');
  const socket = new EventEmitter();
  (socket as { disconnect: () => void }).disconnect = () => {};
  return { io: () => socket, __socket: socket };
});

import AsyncStorage from '@react-native-async-storage/async-storage';

import { PitWallSource } from './PitWallSource';

const abiertas: PitWallSource[] = [];
beforeEach(() => AsyncStorage.clear());
afterEach(() => { for (const s of abiertas.splice(0)) s.disconnect(); });

// eslint-disable-next-line @typescript-eslint/no-require-imports
const socket = require('socket.io-client').__socket as import('events').EventEmitter;

function carrera(format: 'team' | 'individual', name = 'Sprint') {
  return {
    race: {
      id: 7, name, format, type: 'velocidad', status: 'running',
      lanesCount: 4, mangaDurationMin: 3, startedAt: null,
    },
    activeManga: { id: 1, number: 1, tandaNum: 1, startedAt: null },
    participants: [
      { id: 1, name: 'Ana', color: '#f00', mangas: [] },
      { id: 2, name: 'Beto', color: '#0f0', mangas: [] },
      { id: 3, name: 'Carla', color: '#00f', mangas: [] },
    ],
  };
}

async function conectar(format: 'team' | 'individual', name?: string) {
  socket.removeAllListeners();
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => carrera(format, name) });
  (global as { fetch: unknown }).fetch = fetchMock;
  const src = new PitWallSource({ host: '1.2.3.4', port: 3000 }, 7);
  abiertas.push(src);
  await src.connect();
  src.selectParticipant('1');
  return { src, fetchMock };
}

const vuelta = (lane: number, name: string, lapNumber: number, lapTimeMs: number, primera = false) => ({
  lane, name, color: '#fff', lapNumber, lapTimeMs, bestLapMs: null, elapsedMs: 0,
  isExit: false, isFirstCrossing: primera,
});

describe('PitWall individual: seguimiento calculado en el móvil', () => {
  it('solo cuentan las mangas terminadas', async () => {
    const { src } = await conectar('individual');
    socket.emit('lap', [vuelta(1, 'Ana', 1, 0, true), vuelta(1, 'Ana', 2, 7000), vuelta(2, 'Beto', 1, 0, true)]);

    let d = await src.getTracking();
    expect(d).toMatchObject({ local: true, pinRequired: false, hasClean: false });
    expect(d!.teams[0]).toMatchObject({ name: 'Ana', isMe: true, laps: 0 });

    socket.emit('manga:stopped', { nextMangaId: null });
    d = await src.getTracking();
    expect(d!.teams[0]).toMatchObject({ laps: 2, bestMs: 7000, avgMs: 7000 });
    expect(d!.teams[0]!.lanes).toEqual([{ lane: 1, laps: 2, bestMs: 7000, avgMs: 7000, avgCleanMs: null }]);
    expect(d!.candidates.map(c => c.name)).toEqual(['Beto', 'Carla']);
  });

  it('la lista de seguidos se guarda en el móvil', async () => {
    const { src } = await conectar('individual');
    socket.emit('lap', [vuelta(2, 'Beto', 1, 0, true), vuelta(2, 'Beto', 2, 6500)]);
    socket.emit('manga:stopped', { nextMangaId: null });

    await expect(src.setTracked(['Beto', 'Ana'])).resolves.toEqual({ ok: true });
    const d = await src.getTracking();
    expect(d!.tracked).toEqual(['Beto']);
    expect(d!.teams.map(t => t.name)).toEqual(['Ana', 'Beto']);
    expect(d!.teams[1]).toMatchObject({ laps: 2, bestMs: 6500 });
  });

  it('una manga cancelada no cuenta', async () => {
    const { src } = await conectar('individual');
    socket.emit('lap', [vuelta(1, 'Ana', 1, 0, true), vuelta(1, 'Ana', 2, 7000)]);
    socket.emit('manga:cancelled', { raceId: 7 });
    socket.emit('manga:stopped', { nextMangaId: null });
    const d = await src.getTracking();
    expect(d!.teams[0]).toMatchObject({ laps: 0 });
  });

  describe('al volver a conectar (la app se cerró a mitad)', () => {
    /** Corre una manga, sigue a Beto y cierra la app. */
    async function correrYCerrar() {
      const { src } = await conectar('individual');
      socket.emit('lap', [vuelta(2, 'Beto', 1, 0, true), vuelta(2, 'Beto', 2, 6500)]);
      socket.emit('manga:stopped', { nextMangaId: null });
      await src.setTracked(['Beto']);
      src.disconnect();
      abiertas.splice(abiertas.indexOf(src), 1);
      await new Promise(r => setTimeout(r, 0));   // que acabe de guardar
    }
    /** Deja que termine la recuperación, que va en segundo plano al conectar. */
    const recuperar = () => new Promise(r => setTimeout(r, 0));

    it('la misma carrera recupera el acumulado y los seguidos', async () => {
      await correrYCerrar();
      const { src } = await conectar('individual');
      await recuperar();
      const d = await src.getTracking();
      expect(d!.tracked).toEqual(['Beto']);
      expect(d!.teams.find(t => t.name === 'Beto')).toMatchObject({ laps: 2, bestMs: 6500 });
    });

    it('otra carrera con el mismo número (otro PitWall) empieza de cero', async () => {
      await correrYCerrar();
      const { src } = await conectar('individual', 'Copa del club');
      await recuperar();
      const d = await src.getTracking();
      expect(d!.tracked).toEqual([]);
      expect(d!.teams.every(t => t.laps === 0)).toBe(true);
    });

    it('lo guardado por una versión anterior (sin firma) no se recupera', async () => {
      await AsyncStorage.setItem('@pitwall/tracking/pitwall/7/rivals/v1', JSON.stringify(['Beto']));
      const { src } = await conectar('individual');
      await recuperar();
      expect((await src.getTracking())!.tracked).toEqual([]);
    });
  });

  it('por equipos sigue pidiéndolo al servidor', async () => {
    const { src, fetchMock } = await conectar('team');
    socket.emit('lap', [vuelta(1, 'Ana', 1, 0, true)]);
    fetchMock.mockResolvedValueOnce({
      ok: true, status: 200,
      json: async () => ({ max: 5, tracked: [], candidates: [], teams: [], pinRequired: true }),
    });
    const d = await src.getTracking();
    expect(d).toMatchObject({ local: false, pinRequired: true });
    expect(String(fetchMock.mock.calls.at(-1)![0])).toContain('/api/mobile/races/7/tracking?team=1');
  });
});
