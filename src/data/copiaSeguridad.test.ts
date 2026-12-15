import {
  entraEnLaCopia, esClaveDeLaApp, leerTextoCopia, nombreCopia, rehacerRutas, resumenCopia,
  type CopiaSeguridad,
} from './copiaSeguridad';

const copia: CopiaSeguridad = {
  app: 'pitwall-lap', formato: 1, version: '2.8.0', creada: '2026-12-14T10:00:00.000Z',
  documentos: 'file:///var/mobile/Containers/Data/Application/AAA/Documents/',
  claves: {
    '@pitwall/history/index/v1': JSON.stringify([{ clave: '5' }, { clave: '6' }]),
    '@pitwall/training/index/v1': JSON.stringify([{ id: '1' }]),
    '@pitwall/calendario/v1': JSON.stringify([]),
  },
  ficheros: [{ ruta: 'historial/5.json', base64: 'e30=' }],
};

describe('esClaveDeLaApp', () => {
  it('solo las de la app', () => {
    expect(esClaveDeLaApp('@pitwall/history/index/v1')).toBe(true);
    expect(esClaveDeLaApp('@slotime/history/index/v1')).toBe(false);
    expect(esClaveDeLaApp('otra')).toBe(false);
  });
});

describe('entraEnLaCopia', () => {
  it('histórico, archivos subidos y descargas de carreras', () => {
    expect(entraEnLaCopia('historial/5.json')).toBe(true);
    expect(entraEnLaCopia('resultados/abc.pdf')).toBe(true);
    expect(entraEnLaCopia('history-5~2.xlsx')).toBe(true);
    expect(entraEnLaCopia('history-5.html')).toBe(true);
  });
  it('nada más', () => {
    expect(entraEnLaCopia('otra/cosa.txt')).toBe(false);
    expect(entraEnLaCopia('history-5.exe')).toBe(false);
  });
});

describe('leerTextoCopia', () => {
  it('lee una copia buena', () => {
    expect(leerTextoCopia(JSON.stringify(copia))).toEqual(copia);
  });

  it('no es JSON / no es una copia / es de una versión más nueva', () => {
    expect(leerTextoCopia('hola')).toBe('no-es-json');
    expect(leerTextoCopia(JSON.stringify({ a: 1 }))).toBe('no-es-copia');
    expect(leerTextoCopia(JSON.stringify({ ...copia, formato: 2 }))).toBe('formato-nuevo');
  });

  it('descarta claves ajenas y rutas que salen de la carpeta', () => {
    const leida = leerTextoCopia(JSON.stringify({
      ...copia,
      claves: { ...copia.claves, '@otra/app': 'x', '@pitwall/raro': 5 },
      ficheros: [...copia.ficheros, { ruta: 'historial/../../etc', base64: '' }, { ruta: 'otra.txt', base64: '' }],
    }));
    expect(leida).not.toBe('no-es-copia');
    if (typeof leida === 'string') return;
    expect(Object.keys(leida.claves)).toEqual(Object.keys(copia.claves));
    expect(leida.ficheros).toEqual(copia.ficheros);
  });
});

describe('rehacerRutas', () => {
  const origen = 'file:///var/mobile/Containers/Data/Application/AAA/Documents/';
  const destino = 'file:///var/mobile/Containers/Data/Application/BBB/Documents/';

  it('pasa las rutas a la carpeta de este móvil', () => {
    const valor = JSON.stringify({ excelLocalPath: `${origen}history-5.xlsx`, name: 'Copa' });
    expect(JSON.parse(rehacerRutas(valor, origen, destino))).toEqual({
      excelLocalPath: `${destino}history-5.xlsx`, name: 'Copa',
    });
  });

  it('también con las barras escapadas', () => {
    const valor = `{"p":"${origen.replace(/\//g, '\\/')}x.html"}`;
    expect(JSON.parse(rehacerRutas(valor, origen, destino))).toEqual({ p: `${destino}x.html` });
  });

  it('origen con o sin barra final', () => {
    expect(rehacerRutas(`${origen}a`, origen.slice(0, -1), destino)).toBe(`${destino}a`);
  });

  it('sin origen o con el mismo, igual', () => {
    expect(rehacerRutas('x', '', destino)).toBe('x');
    expect(rehacerRutas(`${origen}a`, origen, origen)).toBe(`${origen}a`);
  });
});

describe('resumenCopia', () => {
  it('cuenta lo que trae', () => {
    expect(resumenCopia(copia)).toEqual({
      carreras: 2, stints: 1, eventos: 0, entrenosCompeticion: 0, archivos: 0,
    });
  });
});

describe('nombreCopia', () => {
  it('con la fecha', () => {
    expect(nombreCopia(new Date(2026, 11, 4))).toBe('PitWall-Lap-copia-2026-12-04.json');
  });
});
