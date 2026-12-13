// Vigía de la conexión UDP con el TicTac antiguo. Pura, para poder testearla.
//
// Tras el descubrimiento la app dejaba de sondear: el TicTac empuja el estado
// solo. Pero si el WiFi se corta, el TicTac puede olvidar al móvil (o el móvil
// volver con otra IP) y no llega nada más, sin aviso ni recuperación. El vigía:
//
//   • Con SILENCIO_SONDEO_MS sin paquetes, vuelve a sondear (cada
//     INTERVALO_SONDEO_MS) para que el TicTac le registre de nuevo. Sondear
//     sin necesidad no hace daño: el TicTac contesta «OK» y ya está.
//   • Si tras SIN_RESPUESTA_MS de sondeo no contesta nada, la conexión se da
//     por perdida (una sola vez). Así un TicTac parado entre mangas, que no
//     manda estado pero sí contesta al sondeo, no cuenta como caída.
//   • El primer paquete que llegue después la da por recuperada.

export const SILENCIO_SONDEO_MS = 6_000;
export const INTERVALO_SONDEO_MS = 2_000;
export const SIN_RESPUESTA_MS = 4_000;

export interface RevisionUdp {
  /** Toca mandar un sondeo ahora. */
  sondear: boolean;
  /** Primer sondeo de esta racha de silencio (buen momento para releer la
   *  IP local: si el móvil volvió con otra, el ID del sondeo cambia). */
  primerSondeo: boolean;
  /** La conexión se acaba de dar por perdida. */
  perdida: boolean;
}

export class VigiaUdp {
  private ultimoAt: number;
  private primerSondeoAt: number | null = null;
  private ultimoSondeoAt: number | null = null;
  private caida = false;

  constructor(ahora: number) {
    this.ultimoAt = ahora;
  }

  get perdida(): boolean {
    return this.caida;
  }

  /** Llegó algo del TicTac (estado o «OK»). true = la conexión se recupera. */
  recibido(ahora: number): boolean {
    this.ultimoAt = ahora;
    this.primerSondeoAt = null;
    this.ultimoSondeoAt = null;
    const recuperada = this.caida;
    this.caida = false;
    return recuperada;
  }

  /** La red acaba de volver (o la app, de segundo plano): sondear ya, sin
   *  esperar a que se cumpla el silencio. */
  forzarSondeo(ahora: number): void {
    this.ultimoAt = Math.min(this.ultimoAt, ahora - SILENCIO_SONDEO_MS);
    this.ultimoSondeoAt = null;
  }

  /** Llamar periódicamente (cada segundo). */
  revisar(ahora: number): RevisionUdp {
    const r: RevisionUdp = { sondear: false, primerSondeo: false, perdida: false };
    if (ahora - this.ultimoAt < SILENCIO_SONDEO_MS) return r;
    if (this.ultimoSondeoAt == null || ahora - this.ultimoSondeoAt >= INTERVALO_SONDEO_MS) {
      r.sondear = true;
      r.primerSondeo = this.primerSondeoAt == null;
      if (this.primerSondeoAt == null) this.primerSondeoAt = ahora;
      this.ultimoSondeoAt = ahora;
    }
    if (!this.caida && this.primerSondeoAt != null && ahora - this.primerSondeoAt >= SIN_RESPUESTA_MS) {
      this.caida = true;
      r.perdida = true;
    }
    return r;
  }
}
