// Escaneo seguido: la cámara ve el mismo código muchas veces por segundo mientras está al frente.
// Un código cuenta una vez; vuelve a contar cuando se retira de la cámara y se pasa otra vez.
export class Lector {
  private vistos = new Map<string, number>();
  constructor(private pausaMs = 1200) {}

  /** true si esta lectura es un producto nuevo (y no la misma lectura repetida). */
  aceptar(codigo: string, ahora: number): boolean {
    const antes = this.vistos.get(codigo);
    this.vistos.set(codigo, ahora); // mientras siga al frente, se sigue corriendo la pausa
    return antes === undefined || ahora - antes > this.pausaMs;
  }

  /** Para volver a empezar (por ejemplo, después de cobrar). */
  limpiar(): void {
    this.vistos.clear();
  }
}
