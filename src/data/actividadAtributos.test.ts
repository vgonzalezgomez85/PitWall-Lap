// La Live Activity tiene dos copias de `PitWallActividadAtributos`: la del
// módulo nativo (la app la crea y actualiza) y la de la extensión de widget
// (la pinta). ActivityKit las empareja por nombre y campos: si difieren, la
// actividad no se ve. Esta guarda falla si alguien cambia solo una.

import { readFileSync } from 'fs';
import { join } from 'path';

function struct(ruta: string): string {
  const src = readFileSync(join(__dirname, '..', '..', ruta), 'utf8');
  const ini = src.indexOf('struct PitWallActividadAtributos');
  expect(ini).toBeGreaterThanOrEqual(0);
  // Hasta la llave que cierra el struct (al principio de línea).
  const fin = src.indexOf('\n}', ini);
  return src.slice(ini, fin + 2).replace(/\/\/\/.*$/gm, '').replace(/\s+/g, ' ');
}

it('el módulo y la extensión de widget tienen los mismos atributos', () => {
  expect(struct('targets/widget/Atributos.swift'))
    .toBe(struct('modules/backgroundtts/ios/ActividadPista.swift'));
});
