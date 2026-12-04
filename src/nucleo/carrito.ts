// Lo que se está vendiendo ahora. Vive en memoria y se guarda como texto para no perderlo.
import { granelPorCantidad, granelPorValor } from './granel';
import type { Producto, Unidad } from './productos';

export interface Linea {
  productoId: string;
  nombre: string;
  unidad: Unidad;
  cantidad: number;
  precioUnit: number;
  descuento: number;
  total: number;
  /** true si se vendió "por valor" (granel): el total manda y no se recalcula. */
  porValor: boolean;
}

export class Carrito {
  lineas: Linea[] = [];

  agregar(p: Producto, cantidad = 1): void {
    if (!(cantidad > 0)) throw new Error('La cantidad debe ser mayor que cero');
    const i = this.lineas.findIndex((l) => l.productoId === p.id && !l.porValor);
    if (i >= 0) return this.cambiarCantidad(i, this.lineas[i].cantidad + cantidad);
    this.lineas.push({ productoId: p.id, nombre: p.nombre, unidad: p.unidad, cantidad, precioUnit: p.precioVenta,
      descuento: 0, total: 0, porValor: false });
    this.recalcular(this.lineas.length - 1);
  }

  /** La paca completa sin abrir: entran sus unidades y, si tiene precio de paca, la rebaja va como descuento. */
  agregarPaca(p: Producto): void {
    if (!p.paca || p.paca <= 1) throw new Error(`${p.nombre} no tiene paca`);
    this.agregar(p, p.paca);
    const rebaja = p.precioPaca ? Math.round(p.paca * p.precioVenta) - p.precioPaca : 0;
    if (rebaja > 0) {
      const i = this.lineas.findIndex((l) => l.productoId === p.id && !l.porValor);
      this.descuento(i, this.lineas[i].descuento + rebaja);
    }
  }

  /** Granel por valor: "2.000 de azúcar". */
  agregarPorValor(p: Producto, valor: number): void {
    const g = granelPorValor(valor, p.precioVenta);
    this.lineas.push({ productoId: p.id, nombre: p.nombre, unidad: p.unidad, cantidad: g.cantidad, precioUnit: p.precioVenta,
      descuento: 0, total: g.total, porValor: true });
  }

  cambiarCantidad(i: number, cantidad: number): void {
    if (!(cantidad > 0)) throw new Error('La cantidad debe ser mayor que cero');
    const l = this.lineas[i];
    l.cantidad = cantidad;
    l.porValor = false;
    this.recalcular(i);
  }

  quitar(i: number): void {
    this.lineas.splice(i, 1);
  }

  descuento(i: number, pesos: number): void {
    const l = this.lineas[i];
    const bruto = this.bruto(l);
    if (pesos < 0) throw new Error('El descuento no puede ser negativo');
    if (pesos > bruto) throw new Error('El descuento no puede ser mayor que el valor');
    l.descuento = Math.round(pesos);
    l.total = bruto - l.descuento;
  }

  total(): number {
    return this.lineas.reduce((s, l) => s + l.total, 0);
  }

  vacio(): boolean {
    return this.lineas.length === 0;
  }

  vaciar(): void {
    this.lineas = [];
  }

  aJson(): string {
    return JSON.stringify(this.lineas);
  }

  static deJson(s: string): Carrito {
    const c = new Carrito();
    c.lineas = JSON.parse(s);
    return c;
  }

  private bruto(l: Linea): number {
    return l.porValor ? l.total + l.descuento : granelPorCantidad(l.cantidad, l.precioUnit).total;
  }

  private recalcular(i: number): void {
    const l = this.lineas[i];
    const bruto = this.bruto(l);
    l.descuento = Math.min(l.descuento, bruto); // si bajó la cantidad, el descuento no puede pasar el valor
    l.total = bruto - l.descuento;
  }
}
