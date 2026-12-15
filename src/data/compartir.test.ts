import { aCsv, filasCarrera, filasStints, nombreArchivo, segundos, type Columnas } from './compartir';

const c: Columnas = {
  vuelta: 'Vuelta', tiempo: 'Tiempo (s)', mejor: 'Mejor (s)', media: 'Media (s)', vueltas: 'Vueltas',
  posicion: 'Pos.', nombre: 'Nombre', tiempoTotal: 'Tiempo total (s)', mangas: 'Mangas', fecha: 'Fecha',
  pista: 'Pista', modelo: 'Modelo', motor: 'Motor', neumatico: 'Neumático', llanta: 'Llanta',
  corona: 'Corona', pinon: 'Piñón',
};

describe('segundos', () => {
  it('con el separador decimal del idioma', () => {
    expect(segundos(7812, ',')).toBe('7,812');
    expect(segundos(7812, '.')).toBe('7.812');
  });
  it('sin tiempo, vacío', () => {
    expect(segundos(null, ',')).toBe('');
  });
});

describe('aCsv', () => {
  it('coma decimal → columnas con «;», con BOM y saltos de Windows', () => {
    expect(aCsv([['a', 1.5], ['b', null]], ',')).toBe('\uFEFFa;1,5\r\nb;\r\n');
  });
  it('punto decimal → columnas con «,»', () => {
    expect(aCsv([['a', 1.5]], '.')).toBe('\uFEFFa,1.5\r\n');
  });
  it('entrecomilla lo que lleva el separador o comillas', () => {
    expect(aCsv([['Copa; final', 'dice "hola"', 'a, b']], ',')).toBe('\uFEFF"Copa; final";"dice ""hola""";a, b\r\n');
    expect(aCsv([['a, b']], '.')).toBe('\uFEFF"a, b"\r\n');
  });
});

describe('filasStints', () => {
  const stint = {
    etiqueta: 'Slot.it', fecha: '14/12 10:00',
    setup: { track: 'Llinars', carModel: 'Slot.it', motor: ' ' },
    lapTimes: [7900, 7812], bestMs: 7812, avgMs: 7856,
  };

  it('un stint: fecha, pista y coche (sin los vacíos), vueltas y resumen', () => {
    expect(filasStints([stint], c, ',')).toEqual([
      ['Fecha', '14/12 10:00'],
      ['Pista', 'Llinars'],
      ['Modelo', 'Slot.it'],
      [],
      ['Vuelta', 'Tiempo (s)'],
      [1, '7,900'],
      [2, '7,812'],
      [],
      ['Mejor (s)', '7,812'],
      ['Media (s)', '7,856'],
      ['Vueltas', 2],
    ]);
  });

  it('varios: una columna por stint, y los cortos acaban en blanco', () => {
    const otro = { ...stint, etiqueta: 'NSR', lapTimes: [8000], bestMs: 8000, avgMs: 8000 };
    const filas = filasStints([stint, otro], c, ',');
    expect(filas[0]).toEqual(['Vuelta', 'Slot.it', 'NSR']);
    expect(filas[2]).toEqual([2, '7,812', '']);
    expect(filas.at(-1)).toEqual(['Vueltas', 2, 1]);
  });
});

describe('filasCarrera', () => {
  it('nombre, fecha y la clasificación por posición', () => {
    const fila = (position: number, name: string) => ({
      position, entityId: position, entityType: 'driver' as const, name, totalLaps: 100 - position,
      bestLapMs: 7800, avgLapMs: 8000, totalTimeMs: 600000, mangasRaced: 4,
    });
    const filas = filasCarrera({ name: 'Copa', standings: [fila(2, 'Beto'), fila(1, 'Ana')] }, '14/12/2026', c, ',');
    expect(filas.slice(0, 4)).toEqual([
      ['Copa'], ['Fecha', '14/12/2026'], [],
      ['Pos.', 'Nombre', 'Vueltas', 'Mejor (s)', 'Media (s)', 'Tiempo total (s)', 'Mangas'],
    ]);
    expect(filas[4]).toEqual([1, 'Ana', 99, '7,800', '8,000', '600,000', 4]);
    expect(filas[5]![1]).toBe('Beto');
  });
});

describe('nombreArchivo', () => {
  it('quita lo que no vale en un nombre de fichero', () => {
    expect(nombreArchivo('Copa: 1/2 "final"', 'csv')).toBe('Copa 1 2 final.csv');
  });
  it('sin título, uno por defecto', () => {
    expect(nombreArchivo('  ', 'png')).toBe('PitWall.png');
  });
});
