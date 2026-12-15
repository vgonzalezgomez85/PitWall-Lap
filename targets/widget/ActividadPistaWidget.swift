// Vista de la Live Activity de la pista: pantalla bloqueada y Dynamic Island.
// Los textos llegan ya formateados desde la app (mismos tiempos truncados que
// la pantalla y la voz); la cuenta atrás de la manga la lleva el sistema con
// `Text(timerInterval:)`, sin que la app tenga que actualizar cada segundo.

import ActivityKit
import SwiftUI
import WidgetKit

private let acento = Color(red: 0xf6 / 255, green: 0xc9 / 255, blue: 0x0e / 255)
private let fondo = Color(red: 0x0a / 255, green: 0x0d / 255, blue: 0x13 / 255)
private let tenue = Color.white.opacity(0.6)

@main
struct PitWallWidgets: WidgetBundle {
  var body: some Widget {
    ActividadPistaWidget()
  }
}

/// Lo que queda de manga: cuenta atrás viva, el valor fijo (en pausa) o nada.
private struct Restante: View {
  let estado: PitWallActividadAtributos.ContentState

  var body: some View {
    if let fin = estado.fin {
      // El rango no puede empezar después de acabar: si ya pasó, 0:00.
      Text(timerInterval: min(Date(), fin)...fin, countsDown: true)
        .monospacedDigit()
    } else if !estado.restante.isEmpty {
      Text(estado.restante).monospacedDigit()
    }
  }
}

private struct VistaBloqueo: View {
  let ctx: ActivityViewContext<PitWallActividadAtributos>

  var body: some View {
    let e = ctx.state
    let a = ctx.attributes
    VStack(alignment: .leading, spacing: 6) {
      HStack {
        Text(a.carrera).font(.caption).bold().foregroundColor(acento).lineLimit(1)
        Spacer()
        Restante(estado: e).font(.caption).foregroundColor(.white)
      }
      HStack(alignment: .firstTextBaseline) {
        if !e.posicion.isEmpty {
          Text(e.posicion).font(.system(size: 30, weight: .heavy)).foregroundColor(acento)
        }
        Spacer()
        VStack(alignment: .trailing, spacing: 0) {
          Text(a.etUltima).font(.caption2).foregroundColor(tenue)
          Text(e.ultima.isEmpty ? "—" : e.ultima)
            .font(.system(size: 30, weight: .bold)).monospacedDigit().foregroundColor(.white)
        }
      }
      HStack {
        Text(e.estado).font(.caption).foregroundColor(tenue).lineLimit(1)
        Spacer()
        if !e.mejor.isEmpty {
          Text("\(a.etMejor) \(e.mejor)").font(.caption).monospacedDigit().foregroundColor(tenue)
        }
        if !e.vueltas.isEmpty {
          Text("· \(e.vueltas)").font(.caption).foregroundColor(tenue)
        }
      }
    }
    .padding(14)
  }
}

struct ActividadPistaWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: PitWallActividadAtributos.self) { ctx in
      VistaBloqueo(ctx: ctx)
        .activityBackgroundTint(fondo)
        .activitySystemActionForegroundColor(acento)
    } dynamicIsland: { ctx in
      let e = ctx.state
      let a = ctx.attributes
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Text(e.posicion.isEmpty ? "—" : e.posicion)
            .font(.system(size: 26, weight: .heavy)).foregroundColor(acento)
        }
        DynamicIslandExpandedRegion(.trailing) {
          VStack(alignment: .trailing, spacing: 0) {
            Text(a.etUltima).font(.caption2).foregroundColor(tenue)
            Text(e.ultima.isEmpty ? "—" : e.ultima)
              .font(.system(size: 26, weight: .bold)).monospacedDigit()
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack {
            Text(e.estado).font(.caption).foregroundColor(tenue).lineLimit(1)
            Spacer()
            if !e.mejor.isEmpty {
              Text("\(a.etMejor) \(e.mejor)").font(.caption).monospacedDigit()
            }
            Restante(estado: e).font(.caption).foregroundColor(acento)
          }
        }
      } compactLeading: {
        Text(e.posicion.isEmpty ? "PW" : e.posicion).bold().foregroundColor(acento)
      } compactTrailing: {
        Text(e.ultima.isEmpty ? "—" : e.ultima).monospacedDigit()
      } minimal: {
        Text(e.posicion.isEmpty ? "PW" : e.posicion).font(.caption2).bold().foregroundColor(acento)
      }
    }
  }
}
