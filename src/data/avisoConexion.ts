// Cuándo avisar al piloto de que se ha perdido la conexión con el cronómetro.
// Pura, para poder testearla.
//
// Las fuentes emiten `connection-lost` / `connection-restored` en cuanto el
// socket cae o vuelve. Un corte de un par de segundos (o una reconexión
// forzada al volver el WiFi) se recupera sola y no merece avisar: la caída
// solo se muestra y se locuta si dura RETARDO_AVISO_CAIDA_MS. La vuelta solo
// se avisa si antes se avisó de la caída.

export const RETARDO_AVISO_CAIDA_MS = 5_000;

export class AvisoConexion {
  private caidaDesde: number | null = null;
  private avisada = false;

  /** true mientras la caída esté avisada (se ve en pantalla). */
  get sinConexion(): boolean {
    return this.avisada;
  }

  perdida(ahora: number): void {
    if (this.caidaDesde == null) this.caidaDesde = ahora;
  }

  /** true = hay que avisar de que la conexión ha vuelto. */
  recuperada(): boolean {
    this.caidaDesde = null;
    const avisar = this.avisada;
    this.avisada = false;
    return avisar;
  }

  /** Llamar periódicamente. true = hay que avisar ahora de la caída. */
  revisar(ahora: number): boolean {
    if (this.avisada || this.caidaDesde == null) return false;
    if (ahora - this.caidaDesde < RETARDO_AVISO_CAIDA_MS) return false;
    this.avisada = true;
    return true;
  }
}
