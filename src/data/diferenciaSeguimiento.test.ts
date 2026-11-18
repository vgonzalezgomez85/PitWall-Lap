import { diferenciasSeguimiento, EMPATE_VUELTAS, ladoDiferencia } from './diferenciaSeguimiento';
import type { ProjectionRow, TrackingTeam } from './types';

const equipo = (name: string, laps: number, isMe = false): TrackingTeam => ({
  name, isMe, color: null, laps, bestMs: null, avgMs: null, avgCleanMs: null, lanes: [],
});
const fila = (name: string, total: number, projectedTotal: number | null): ProjectionRow => ({
  position: 1, entityId: 1, entityType: 'driver', name, total, projectedTotal,
  gapV: null, avgToCatch: null, avgLapMs: null,
});

describe('diferencia de vueltas con los seguidos', () => {
  const teams = [equipo('Ana', 100, true), equipo('Beto', 103), equipo('Carla', 98)];

  it('con proyección: reales de ahora y proyectadas al final', () => {
    const d = diferenciasSeguimiento(teams, [
      fila('ana', 120, 300.5), fila('Beto ', 123, 299.3), fila('Carla', 117, 301),
    ]);
    expect(d.get('Beto')!.ahora).toBe(3);
    expect(d.get('Beto')!.final).toBeCloseTo(-1.2, 6);
    expect(d.get('Carla')).toEqual({ ahora: -3, final: 0.5 });
    expect(d.has('Ana')).toBe(false);
  });

  it('sin proyección: las vueltas de las mangas terminadas y sin final', () => {
    const d = diferenciasSeguimiento(teams, null);
    expect(d.get('Beto')).toEqual({ ahora: 3, final: null });
    expect(d.get('Carla')).toEqual({ ahora: -2, final: null });
  });

  it('un rival fuera de la proyección cae a las mangas terminadas', () => {
    const d = diferenciasSeguimiento(teams, [fila('Ana', 120, 300)]);
    expect(d.get('Beto')).toEqual({ ahora: 3, final: null });
  });

  it('sin mi fila en el seguimiento no hay diferencias', () => {
    expect(diferenciasSeguimiento([equipo('Beto', 3)], null).size).toBe(0);
  });

  it('delante, detrás o empate', () => {
    expect(ladoDiferencia(2)).toBe('delante');
    expect(ladoDiferencia(-1)).toBe('detras');
    expect(ladoDiferencia(0)).toBe('empate');
    expect(ladoDiferencia(0.03, EMPATE_VUELTAS)).toBe('empate');
  });
});
