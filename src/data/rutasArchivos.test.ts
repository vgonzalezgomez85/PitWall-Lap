import { rutaMovil, rutasArchivo } from './rutasArchivos';

describe('rutasArchivo', () => {
  it('Excel: primero la API móvil, la de la web de reserva', () => {
    expect(rutasArchivo('excel', 82)).toEqual([
      '/api/mobile/races/82/results/xlsx',
      '/races/82/results/xlsx',
    ]);
  });

  it('página de resultados: igual', () => {
    expect(rutasArchivo('resultados', 7)).toEqual([
      '/api/mobile/races/7/results/export.html',
      '/races/7/results/export.html',
    ]);
  });

  it('rutaMovil', () => {
    expect(rutaMovil('excel', 5)).toBe('/api/mobile/races/5/results/xlsx');
  });
});
