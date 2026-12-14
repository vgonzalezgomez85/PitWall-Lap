import { buscarCarrera, carreraEnServidor, type CarreraListada } from './carreraEnServidor';

const lista: CarreraListada[] = [
  { id: 82, name: '1000 KM EL SOT', startedAt: '2026-12-14T10:30:54.780Z', finishedAt: '2026-12-14T10:31:19.791Z' },
  { id: 12, name: 'Copa Slot.it Llinars', startedAt: '2026-12-10T18:00:00.000Z', finishedAt: '2026-12-10T21:40:00.000Z' },
];

describe('buscarCarrera', () => {
  it('la reconoce por nombre y hora de fin aunque el id sea otro', () => {
    const r = buscarCarrera(lista, { raceId: 40, name: ' copa slot.it llinars ', startedAt: '', finishedAt: '2026-12-10T21:40:00.000Z' });
    expect(r?.id).toBe(12);
  });

  it('el mismo id con otra carrera no vale', () => {
    expect(buscarCarrera(lista, { raceId: 82, name: 'Otra carrera', startedAt: '', finishedAt: '2026-12-14T10:31:19.791Z' })).toBeNull();
  });

  it('el mismo nombre con otra hora de fin es otra carrera', () => {
    expect(buscarCarrera(lista, { raceId: 82, name: '1000 KM EL SOT', startedAt: '', finishedAt: '2026-11-01T10:00:00.000Z' })).toBeNull();
  });

  it('guardada al cerrar una tanda (sin hora de fin): vale la de inicio', () => {
    const r = buscarCarrera(lista, { raceId: 3, name: 'Copa Slot.it Llinars', startedAt: '2026-12-10T18:00:00.000Z', finishedAt: '' });
    expect(r?.id).toBe(12);
  });

  it('acepta la misma hora escrita de otra forma', () => {
    const r = buscarCarrera(lista, { raceId: 82, name: '1000 KM EL SOT', startedAt: '', finishedAt: '2026-12-14T11:31:19.791+01:00' });
    expect(r?.id).toBe(82);
  });

  it('con dos iguales prefiere la del mismo id', () => {
    const dobles = [...lista, { id: 99, name: '1000 KM EL SOT', startedAt: null, finishedAt: '2026-12-14T10:31:19.791Z' }];
    expect(buscarCarrera(dobles, { raceId: 99, name: '1000 KM EL SOT', startedAt: '', finishedAt: '2026-12-14T10:31:19.791Z' })?.id).toBe(99);
  });
});

describe('carreraEnServidor', () => {
  const snap = { raceId: 1, name: 'Copa Slot.it Llinars', startedAt: '', finishedAt: '2026-12-10T21:40:00.000Z' };

  it('pide la lista de terminadas y busca en ella', async () => {
    const pedir = jest.fn(async () => new Response(JSON.stringify({ races: lista })));
    expect((await carreraEnServidor('http://10.0.0.2:3000', snap, pedir as unknown as typeof fetch))?.id).toBe(12);
    expect(pedir).toHaveBeenCalledWith('http://10.0.0.2:3000/api/mobile/races');
  });

  it('null si el servidor falla o no contesta', async () => {
    const mal = jest.fn(async () => new Response('', { status: 500 }));
    expect(await carreraEnServidor('http://x', snap, mal as unknown as typeof fetch)).toBeNull();
    const caido = jest.fn(async () => { throw new TypeError('Network request failed'); });
    expect(await carreraEnServidor('http://x', snap, caido as unknown as typeof fetch)).toBeNull();
  });
});
