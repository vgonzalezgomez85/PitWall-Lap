import { estimarVueltasManga, MIN_VUELTAS_ESTIMACION, partesEstimacion } from './estimacionManga';

describe('estimación de vueltas de la manga', () => {
  it('vueltas hechas + restante ÷ media', () => {
    const v = estimarVueltasManga({ lapCount: 42, remainingMs: 200_000, avgLapMs: 6_800 });
    expect(v).toBeCloseTo(42 + 200 / 6.8, 6);
  });

  it('no estima hasta tener unas vueltas', () => {
    expect(estimarVueltasManga({ lapCount: MIN_VUELTAS_ESTIMACION - 1, remainingMs: 60_000, avgLapMs: 7_000 })).toBeNull();
    expect(estimarVueltasManga({ lapCount: MIN_VUELTAS_ESTIMACION, remainingMs: 60_000, avgLapMs: 7_000 })).not.toBeNull();
  });

  it('sin tiempo restante o sin media no hay estimación', () => {
    expect(estimarVueltasManga({ lapCount: 10, remainingMs: null, avgLapMs: 7_000 })).toBeNull();
    expect(estimarVueltasManga({ lapCount: 10, remainingMs: 60_000, avgLapMs: null })).toBeNull();
    expect(estimarVueltasManga({ lapCount: 10, remainingMs: 60_000, avgLapMs: 0 })).toBeNull();
  });

  it('con la manga acabada da las vueltas hechas', () => {
    expect(estimarVueltasManga({ lapCount: 71, remainingMs: 0, avgLapMs: 6_800 })).toBe(71);
  });

  it('separa vueltas enteras y coma sin redondear hacia arriba', () => {
    expect(partesEstimacion(71.43)).toEqual({ enteras: 71, coma: 4 });
    expect(partesEstimacion(71.99)).toEqual({ enteras: 71, coma: 9 });
    expect(partesEstimacion(72)).toEqual({ enteras: 72, coma: 0 });
    expect(partesEstimacion(0.3)).toEqual({ enteras: 0, coma: 3 });
  });
});
