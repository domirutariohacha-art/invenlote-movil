// Índice de productos para vender rápido: un árbol AVL por código de barras y otro por palabras del nombre.
import { ArbolAVL } from './estructuras/ArbolAVL';
import type { Producto } from './productos';

/** Minúsculas y sin tildes: "Azúcar" → "azucar". */
export function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

const palabras = (s: string) => normalizar(s).split(/[^a-z0-9ñ]+/).filter(Boolean);

export class Catalogo {
  private porId = new Map<string, Producto>();
  private codigos = new ArbolAVL<string>();
  private nombres = new ArbolAVL<string>();

  constructor(productos: Producto[] = []) {
    for (const p of productos) this.poner(p);
  }

  poner(p: Producto): void {
    this.quitar(p.id);
    this.porId.set(p.id, p);
    if (p.codigo) this.codigos.insertar(p.codigo, p.id);
    if (p.codigoPaca) this.codigos.insertar(p.codigoPaca, `paca:${p.id}`); // el código de la paca completa
    for (const w of new Set(palabras(p.nombre))) this.nombres.insertar(w, p.id);
  }

  quitar(id: string): void {
    const viejo = this.porId.get(id);
    if (!viejo) return;
    this.porId.delete(id);
    if (viejo.codigo) this.codigos.quitarValor(viejo.codigo, (v) => v === id);
    if (viejo.codigoPaca) this.codigos.quitarValor(viejo.codigoPaca, (v) => v === `paca:${id}`);
    for (const w of new Set(palabras(viejo.nombre))) this.nombres.quitarValor(w, (v) => v === id);
  }

  /** El producto por su id (con su stock, si se cargó con él). */
  deId(id: string): Producto | undefined {
    return this.porId.get(id);
  }

  porCodigo(codigo: string): Producto | undefined {
    return this.leerCodigo(codigo)?.producto;
  }

  /** El producto de un código, y si el código era el de la paca completa. */
  leerCodigo(codigo: string): { producto: Producto; paca: boolean } | undefined {
    const id = this.codigos.buscar(codigo.trim());
    if (!id) return undefined;
    const paca = id.startsWith('paca:');
    const producto = this.porId.get(paca ? id.slice(5) : id);
    return producto ? { producto, paca } : undefined;
  }

  /** Cada palabra escrita debe ser el comienzo de alguna palabra del nombre. Resultado en orden alfabético. */
  buscar(texto: string, max = 30): Producto[] {
    const ws = palabras(texto);
    if (ws.length === 0) return [];
    const ids = new Set(this.nombres.conPrefijo(ws[0]));
    const r: Producto[] = [];
    for (const id of ids) {
      const p = this.porId.get(id)!;
      const suyas = palabras(p.nombre);
      if (ws.every((w) => suyas.some((s) => s.startsWith(w)))) r.push(p);
    }
    return r.sort((a, b) => normalizar(a.nombre).localeCompare(normalizar(b.nombre))).slice(0, max);
  }

  todos(): Producto[] {
    return [...this.porId.values()];
  }
}
