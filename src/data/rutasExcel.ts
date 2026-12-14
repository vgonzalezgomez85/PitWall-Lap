// Rutas desde las que bajar el Excel comparativa de una carrera, en orden.
//
// PitWall Manager ≥ 1.76.0 lo sirve por la API móvil
// (`/api/mobile/races/:id/results/xlsx`). La ruta de la web
// (`/races/:id/results/xlsx`) la cierra al móvil el control de acceso por IP
// (403), pero es la única que tienen los servidores anteriores, así que queda
// de reserva. Vale también para los históricos guardados con la ruta vieja.

const WEB = /^\/races\/(\d+)\/results\/xlsx$/;
const MOVIL = /^\/api\/mobile\/races\/(\d+)\/results\/xlsx$/;

export const rutaExcelMovil = (raceId: number | string) => `/api/mobile/races/${raceId}/results/xlsx`;
const rutaExcelWeb = (raceId: string) => `/races/${raceId}/results/xlsx`;

export function rutasExcel(excelPath: string): string[] {
  const web = WEB.exec(excelPath);
  if (web) return [rutaExcelMovil(web[1]!), excelPath];
  const movil = MOVIL.exec(excelPath);
  if (movil) return [excelPath, rutaExcelWeb(movil[1]!)];
  return [excelPath];
}
