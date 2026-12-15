// COPIA de `PitWallActividadAtributos` de modules/backgroundtts/ios/
// ActividadPista.swift: ActivityKit empareja la app y la extensión por el
// nombre del tipo y sus campos, así que las dos copias tienen que ser
// idénticas. Si cambias una, cambia la otra.

import ActivityKit
import Foundation

struct PitWallActividadAtributos: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var estado: String
    var ultima: String
    var mejor: String
    var posicion: String
    var vueltas: String
    /// Lo que queda, fijo (manga en pausa). Vacío si no se sabe.
    var restante: String
    /// Fin de la manga: con él el sistema lleva la cuenta atrás solo.
    var fin: Date?
  }

  var carrera: String
  var etUltima: String
  var etMejor: String
  var etQuedan: String
}
