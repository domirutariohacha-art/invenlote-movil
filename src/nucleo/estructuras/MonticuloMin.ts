// Montículo mínimo (el de la materia, como rutas.estructuras.MonticuloMin de DomiRuta):
// un árbol binario guardado en un arreglo donde el padre siempre es menor que sus hijos.
// Insertar y sacar el menor tardan O(log n). Se usa para ordenar cuentas por vencimiento y gastos fijos.
export class MonticuloMin<T> {
  private a: T[] = [];

  constructor(private comparar: (x: T, y: T) => number) {}

  insertar(x: T): void {
    this.a.push(x);
    let i = this.a.length - 1;
    while (i > 0) { // sube mientras sea menor que su padre
      const padre = (i - 1) >> 1;
      if (this.comparar(this.a[i], this.a[padre]) >= 0) break;
      [this.a[i], this.a[padre]] = [this.a[padre], this.a[i]];
      i = padre;
    }
  }

  sacar(): T | undefined {
    if (this.a.length === 0) return undefined;
    const menor = this.a[0];
    const ultimo = this.a.pop()!;
    if (this.a.length > 0) {
      this.a[0] = ultimo;
      let i = 0;
      for (;;) { // baja hacia el hijo menor
        const izq = 2 * i + 1, der = izq + 1;
        let m = i;
        if (izq < this.a.length && this.comparar(this.a[izq], this.a[m]) < 0) m = izq;
        if (der < this.a.length && this.comparar(this.a[der], this.a[m]) < 0) m = der;
        if (m === i) break;
        [this.a[i], this.a[m]] = [this.a[m], this.a[i]];
        i = m;
      }
    }
    return menor;
  }

  verMenor(): T | undefined {
    return this.a[0];
  }

  tamano(): number {
    return this.a.length;
  }

  vacio(): boolean {
    return this.a.length === 0;
  }

  /** Ordena de menor a mayor sacando uno por uno (heapsort). */
  static ordenar<T>(xs: T[], comparar: (x: T, y: T) => number): T[] {
    const m = new MonticuloMin(comparar);
    for (const x of xs) m.insertar(x);
    const r: T[] = [];
    while (!m.vacio()) r.push(m.sacar()!);
    return r;
  }
}
