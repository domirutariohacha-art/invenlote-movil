// Árbol AVL (el de la materia): árbol binario de búsqueda que se mantiene balanceado con rotaciones,
// así buscar, insertar y eliminar tardan O(log n). Igual que rutas.estructuras.ArbolAVL de DomiRuta.
// Una clave puede tener varios valores (por ejemplo, dos productos con la misma palabra).

class Nodo<V> {
  izq: Nodo<V> | null = null;
  der: Nodo<V> | null = null;
  altura = 1;
  constructor(public clave: string, public valores: V[]) {}
}

const alt = <V>(n: Nodo<V> | null) => (n ? n.altura : 0);
const actualizar = <V>(n: Nodo<V>) => { n.altura = 1 + Math.max(alt(n.izq), alt(n.der)); };
const balance = <V>(n: Nodo<V>) => alt(n.izq) - alt(n.der);

function rotarDerecha<V>(y: Nodo<V>): Nodo<V> {
  const x = y.izq!;
  y.izq = x.der;
  x.der = y;
  actualizar(y);
  actualizar(x);
  return x;
}

function rotarIzquierda<V>(x: Nodo<V>): Nodo<V> {
  const y = x.der!;
  x.der = y.izq;
  y.izq = x;
  actualizar(x);
  actualizar(y);
  return y;
}

function balancear<V>(n: Nodo<V>): Nodo<V> {
  actualizar(n);
  const b = balance(n);
  if (b > 1) {
    if (balance(n.izq!) < 0) n.izq = rotarIzquierda(n.izq!); // caso izquierda-derecha
    return rotarDerecha(n);
  }
  if (b < -1) {
    if (balance(n.der!) > 0) n.der = rotarDerecha(n.der!); // caso derecha-izquierda
    return rotarIzquierda(n);
  }
  return n;
}

export class ArbolAVL<V> {
  private raiz: Nodo<V> | null = null;
  private cuantos = 0;

  insertar(clave: string, valor: V): void {
    const ins = (n: Nodo<V> | null): Nodo<V> => {
      if (!n) {
        this.cuantos++;
        return new Nodo(clave, [valor]);
      }
      if (clave < n.clave) n.izq = ins(n.izq);
      else if (clave > n.clave) n.der = ins(n.der);
      else {
        n.valores.push(valor);
        return n;
      }
      return balancear(n);
    };
    this.raiz = ins(this.raiz);
  }

  private nodo(clave: string): Nodo<V> | null {
    let n = this.raiz;
    while (n && n.clave !== clave) n = clave < n.clave ? n.izq : n.der;
    return n;
  }

  buscar(clave: string): V | undefined {
    return this.nodo(clave)?.valores[0];
  }

  todos(clave: string): V[] {
    return [...(this.nodo(clave)?.valores ?? [])];
  }

  /** Quita la clave con todos sus valores. */
  eliminar(clave: string): boolean {
    let quitado = false;
    const eli = (n: Nodo<V> | null, c: string): Nodo<V> | null => {
      if (!n) return null;
      if (c < n.clave) n.izq = eli(n.izq, c);
      else if (c > n.clave) n.der = eli(n.der, c);
      else {
        quitado = true;
        if (!n.izq || !n.der) return n.izq ?? n.der;
        let m = n.der; // el menor de la derecha ocupa su lugar
        while (m.izq) m = m.izq;
        n.clave = m.clave;
        n.valores = m.valores;
        const antes = quitado;
        n.der = eli(n.der, m.clave);
        quitado = antes;
      }
      return balancear(n);
    };
    this.raiz = eli(this.raiz, clave);
    if (quitado) this.cuantos--;
    return quitado;
  }

  /** Quita un solo valor de una clave; si queda vacía, quita la clave. */
  quitarValor(clave: string, cual: (v: V) => boolean): void {
    const n = this.nodo(clave);
    if (!n) return;
    n.valores = n.valores.filter((v) => !cual(v));
    if (n.valores.length === 0) this.eliminar(clave);
  }

  /** Valores cuyas claves empiezan por el prefijo, en orden alfabético. Solo recorre las ramas que sirven. */
  conPrefijo(prefijo: string, max = Infinity): V[] {
    const r: V[] = [];
    const ir = (n: Nodo<V> | null) => {
      if (!n || r.length >= max) return;
      if (prefijo < n.clave || n.clave.startsWith(prefijo)) ir(n.izq);
      if (n.clave.startsWith(prefijo)) for (const v of n.valores) if (r.length < max) r.push(v);
      if (n.clave < prefijo || n.clave.startsWith(prefijo)) ir(n.der);
    };
    ir(this.raiz);
    return r;
  }

  enOrden(): V[] {
    return this.conPrefijo('');
  }

  altura(): number {
    return alt(this.raiz);
  }

  tamano(): number {
    return this.cuantos;
  }

  raizClave(): string | undefined {
    return this.raiz?.clave;
  }
}
