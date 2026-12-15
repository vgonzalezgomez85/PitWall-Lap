// Live Activity de la pista (iOS 16.2+): última vuelta, posición y cuenta
// atrás de la manga en la pantalla bloqueada y en la Dynamic Island.
//
// La vista la pinta la extensión de widget (targets/widget). Ella y este
// módulo tienen cada uno su copia de `PitWallActividadAtributos`: ActivityKit
// los empareja por el nombre del tipo y su contenido codificado, así que LAS
// DOS COPIAS TIENEN QUE SER IDÉNTICAS (nombre y campos).
//
// Una Live Activity solo se puede EMPEZAR con la app en primer plano; después
// se actualiza también en segundo plano (la app sigue viva con el keep-alive
// de audio). Si el piloto la quita de la pantalla bloqueada, no se vuelve a
// crear hasta que abre la app.

import Foundation

#if canImport(ActivityKit)
import ActivityKit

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

@available(iOS 16.2, *)
enum ActividadPista {
  private static var actual: Activity<PitWallActividadAtributos>?

  private static func texto(_ d: [String: Any], _ clave: String) -> String {
    d[clave] as? String ?? ""
  }

  /// Crea, actualiza o (con nil) termina la actividad. Devuelve "ok" o el motivo.
  static func fijar(_ datos: [String: Any]?) -> String {
    guard let d = datos else {
      terminarTodas()
      return "ok"
    }
    let finMs = (d["finMs"] as? NSNumber)?.doubleValue ?? 0
    let estado = PitWallActividadAtributos.ContentState(
      estado: texto(d, "estado"),
      ultima: texto(d, "ultima"),
      mejor: texto(d, "mejor"),
      posicion: texto(d, "posicion"),
      vueltas: texto(d, "vueltas"),
      restante: texto(d, "restante"),
      fin: finMs > 0 ? Date(timeIntervalSince1970: finMs / 1000) : nil
    )
    let atributos = PitWallActividadAtributos(
      carrera: texto(d, "carrera"),
      etUltima: texto(d, "etUltima"),
      etMejor: texto(d, "etMejor"),
      etQuedan: texto(d, "etQuedan")
    )
    let contenido = ActivityContent(state: estado, staleDate: nil)

    // La que hay sigue valiendo si es de la misma carrera y no la han quitado.
    if let a = actual, a.activityState == .active, a.attributes.carrera == atributos.carrera {
      Task { await a.update(contenido) }
      return "ok"
    }
    terminarTodas()
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "desactivadas" }
    do {
      actual = try Activity.request(attributes: atributos, content: contenido, pushType: nil)
      return "ok"
    } catch {
      return "no se pudo crear: \(error.localizedDescription)"
    }
  }

  /// Quita todas las nuestras (también las que quedaran de otra ejecución).
  static func terminarTodas() {
    actual = nil
    for a in Activity<PitWallActividadAtributos>.activities {
      Task { await a.end(nil, dismissalPolicy: .immediate) }
    }
  }
}
#endif

/// Punto de entrada para el módulo, válido en cualquier versión de iOS.
enum PantallaBloqueada {
  static func fijar(_ datos: [String: Any]?) -> String {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) { return ActividadPista.fijar(datos) }
    #endif
    return "no disponible (iOS < 16.2)"
  }

  static func terminarTodas() {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) { ActividadPista.terminarTodas() }
    #endif
  }
}
