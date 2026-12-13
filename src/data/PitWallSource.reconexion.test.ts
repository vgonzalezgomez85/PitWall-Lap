// Reconexión con PitWall Manager: lo que pasó mientras no había socket no
// llega por eventos, así que al reconectar se relee la carrera.

jest.mock('socket.io-client', () => {
  const { EventEmitter } = require('events');
  const socket = new EventEmitter();
  Object.assign(socket, {
    connected: false,
    connect: jest.fn(),
    disconnect: jest.fn(),
  });
  return { io: () => socket, __socket: socket };
});

import { PitWallSource } from './PitWallSource';
import type { LiveState } from './types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const socket = require('socket.io-client').__socket as import('events').EventEmitter & {
  connect: jest.Mock; disconnect: jest.Mock;
};

function carrera(manga: number, arrancada: boolean) {
  return {
    race: {
      id: 7, name: 'Sprint', format: 'individual', type: 'velocidad', status: 'running',
      lanesCount: 4, mangaDurationMin: 3, startedAt: null,
    },
    activeManga: { id: manga, number: manga, tandaNum: 1, startedAt: arrancada ? '2026-12-13T10:00:00Z' : null },
    participants: [
      {
        id: 1, name: 'Ana', color: '#f00',
        mangas: [
          { tandaNum: 1, mangaNum: 1, lane: 2, isRest: false },
          { tandaNum: 1, mangaNum: 2, lane: 0, isRest: true },
          { tandaNum: 1, mangaNum: 3, lane: 4, isRest: false },
        ],
      },
    ],
  };
}

const abiertas: PitWallSource[] = [];
afterEach(() => { for (const s of abiertas.splice(0)) s.disconnect(); });

async function conectar() {
  socket.removeAllListeners();
  let respuesta = carrera(1, true);
  (global as { fetch: unknown }).fetch = jest.fn().mockImplementation(async () => ({
    ok: true, status: 200, json: async () => respuesta,
  }));
  const src = new PitWallSource({ host: '1.2.3.4', port: 3000 }, 7);
  abiertas.push(src);
  let estado: LiveState | null = null;
  src.onStateChange(s => { estado = s; });
  await src.connect();
  src.selectParticipant('1');
  socket.emit('connect');
  return {
    estado: () => estado as LiveState | null,
    servidor: (r: ReturnType<typeof carrera>) => { respuesta = r; },
  };
}

const esperar = () => new Promise(r => setTimeout(r, 0));

describe('PitWall: reconexión', () => {
  it('si la manga cambió sin socket, al reconectar recoloca al piloto', async () => {
    const { estado, servidor } = await conectar();
    expect(estado()).toMatchObject({ status: 'my-turn', myLane: 2, currentMangaNum: 1 });

    socket.emit('disconnect', 'transport close');
    servidor(carrera(2, true));   // terminó la 1 y arrancó la 2, en la que descansa
    socket.emit('connect');
    await esperar();
    expect(estado()).toMatchObject({ status: 'resting', myLane: null, currentMangaNum: 2 });

    socket.emit('disconnect', 'transport close');
    servidor(carrera(3, true));   // y vuelve a correr en la 3
    socket.emit('connect');
    await esperar();
    expect(estado()).toMatchObject({ status: 'my-turn', myLane: 4, currentMangaNum: 3, estadoManga: 'en-curso' });
  });

  it('si la manga es la misma, no toca el estado', async () => {
    const { estado } = await conectar();
    const antes = estado();
    socket.emit('disconnect', 'transport close');
    socket.emit('connect');
    await esperar();
    expect(estado()).toMatchObject({ status: 'my-turn', myLane: 2, currentMangaNum: 1 });
    expect(estado()?.lapCount).toBe(antes?.lapCount);
  });

  it('si el servidor cierra la conexión, se pide reconectar a mano', async () => {
    jest.useFakeTimers();
    try {
      await conectar();
      socket.connect.mockClear();
      socket.emit('disconnect', 'io server disconnect');
      jest.advanceTimersByTime(1000);
      expect(socket.connect).toHaveBeenCalledTimes(1);
      socket.emit('disconnect', 'transport close');   // esta la reintenta socket.io
      jest.advanceTimersByTime(5000);
      expect(socket.connect).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
