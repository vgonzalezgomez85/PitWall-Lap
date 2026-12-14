import { rutaExcelMovil, rutasExcel } from './rutasExcel';

describe('rutasExcel', () => {
  it('la ruta de la web (históricos y servidores antiguos) prueba antes la móvil', () => {
    expect(rutasExcel('/races/82/results/xlsx')).toEqual([
      '/api/mobile/races/82/results/xlsx',
      '/races/82/results/xlsx',
    ]);
  });

  it('la ruta móvil deja la de la web de reserva', () => {
    expect(rutasExcel('/api/mobile/races/7/results/xlsx')).toEqual([
      '/api/mobile/races/7/results/xlsx',
      '/races/7/results/xlsx',
    ]);
  });

  it('una ruta desconocida se usa tal cual', () => {
    expect(rutasExcel('/otra/cosa.xlsx')).toEqual(['/otra/cosa.xlsx']);
  });

  it('rutaExcelMovil', () => {
    expect(rutaExcelMovil(5)).toBe('/api/mobile/races/5/results/xlsx');
  });
});
