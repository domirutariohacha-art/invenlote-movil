// Escaneo seguido: la cámara ve el mismo código muchas veces por segundo mientras está al frente.
// Un código cuenta una vez; vuelve a contar cuando se retira de la cámara y se pasa otra vez.
// Doble confirmación: el código cuenta cuando se lee igual en dos cuadros seguidos (una fracción de segundo),
// así una etiqueta arrugada o gastada no mete un número equivocado.
export class Lector {
  private vistos = new Map<string, number>();
  private porConfirmar = new Map<string, number>();
  /**
   * @param pausaMs cuánto tiene que estar el código fuera de la cámara para volver a contar
   * @param lecturas cuántas veces seguidas hay que verlo igual para que cuente (1 = sin confirmar)
   * @param ventanaMs en cuánto tiempo tiene que llegar la segunda lectura
   */
  constructor(private pausaMs = 800, private lecturas = 2, private ventanaMs = 600) {}

  /** true si esta lectura es un producto nuevo (y no la misma lectura repetida). */
  aceptar(codigo: string, ahora: number): boolean {
    const antes = this.vistos.get(codigo);
    this.vistos.set(codigo, ahora); // mientras siga al frente, se sigue corriendo la pausa
    const nuevo = antes === undefined || ahora - antes > this.pausaMs;
    if (this.lecturas <= 1) return nuevo;
    if (nuevo) {
      this.porConfirmar.set(codigo, ahora); // primera vez: falta verlo otra vez igual
      return false;
    }
    const desde = this.porConfirmar.get(codigo);
    if (desde !== undefined && ahora - desde <= this.ventanaMs) {
      this.porConfirmar.delete(codigo);
      return true;
    }
    return false;
  }

  /** Para volver a empezar (por ejemplo, después de cobrar). */
  limpiar(): void {
    this.vistos.clear();
    this.porConfirmar.clear();
  }
}
