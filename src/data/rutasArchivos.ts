// Rutas desde las que bajar los archivos de una carrera terminada, en orden.
//
//   • excel      — el Excel comparativa;
//   • resultados — la página de resultados autocontenida («Exportar para
//                  GitHub»: gráficos y datos dentro, se ve sin conexión).
//
// PitWall Manager los sirve por la API móvil (el Excel desde 1.76.0, la página
// desde 1.77.0). Las rutas de la web los tienen también, pero el control de
// acceso por IP se las cierra al móvil (403): quedan de reserva para
// servidores anteriores que dejen entrar al móvil.

export type ArchivoCarrera = 'excel' | 'resultados';

const SUFIJO: Record<ArchivoCarrera, string> = {
  excel: 'results/xlsx',
  resultados: 'results/export.html',
};

export const rutaMovil = (archivo: ArchivoCarrera, raceId: number | string) =>
  `/api/mobile/races/${raceId}/${SUFIJO[archivo]}`;

export function rutasArchivo(archivo: ArchivoCarrera, raceId: number | string): string[] {
  return [rutaMovil(archivo, raceId), `/races/${raceId}/${SUFIJO[archivo]}`];
}
