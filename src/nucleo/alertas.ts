// Alertas de inventario: lo que se está acabando, lo agotado, el mínimo sugerido y la lista para pedir.
import type { Db } from './db';
import { guardarAjuste, leerAjuste } from './ajustes';
import { listarProductos, type Producto, type ProductoConStock } from './productos';
import { ritmoProducto } from './finanzas';
import type { Usuario } from './usuarios';

export type EstadoStock = 'agotado' | 'poco' | 'bien';

export function estadoStock(p: Pick<ProductoConStock, 'stock' | 'stockMinimo'>): EstadoStock {
  if (p.stock <= 0) return 'agotado';
  if (p.stockMinimo > 0 && p.stock <= p.stockMinimo) return 'poco';
  return 'bien';
}

const u = (p: Pick<Producto, 'unidad'>) => (p.unidad === 'UND' ? '' : ` ${p.unidad.toLowerCase()}`);
const num = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

/** Después de una venta: qué productos quedaron en su mínimo o se acabaron (para avisar de una). */
export async function alertasTrasVenta(db: Db, quien: Usuario, productoIds: string[]): Promise<string[]> {
  const ids = new Set(productoIds);
  const r: string[] = [];
  for (const p of (await listarProductos(db, quien, true)).filter((x) => ids.has(x.id))) {
    const e = estadoStock(p);
    if (e === 'agotado') r.push(`Se acabó ${p.nombre}`);
    else if (e === 'poco') r.push(`Quedan ${num(p.stock)}${u(p)} de ${p.nombre}: hay que pedir`);
  }
  return r;
}

export interface ResumenAlertas { agotados: ProductoConStock[]; seAcaban: ProductoConStock[] }

export async function resumenAlertas(db: Db, quien: Usuario): Promise<ResumenAlertas> {
  const activos = await listarProductos(db, quien, true);
  return { agotados: activos.filter((p) => estadoStock(p) === 'agotado'), seAcaban: activos.filter((p) => estadoStock(p) === 'poco') };
}

/** Mínimo para avisar: lo que se vende en una semana (al menos 1). */
export function minimoSugerido(porSemana: number): number {
  return porSemana > 0 ? Math.max(1, Math.ceil(porSemana)) : 0;
}

export interface LineaPedido { productoId: string; nombre: string; hay: number; pedir: number; pacas: number | null; paca: number | null; unidad: string }

/** Cuánto pedir de lo que se acaba para que alcance dos semanas (en pacas completas si viene en paca). */
export async function pedidoSugerido(db: Db, quien: Usuario, hoy: string): Promise<LineaPedido[]> {
  const { agotados, seAcaban } = await resumenAlertas(db, quien);
  const r: LineaPedido[] = [];
  for (const p of [...agotados, ...seAcaban]) {
    const ritmo = await ritmoProducto(db, p.id, hoy, p.stock, 4);
    const objetivo = Math.max(Math.ceil(ritmo.porSemana * 2), p.stockMinimo * 2, 1);
    let pedir = Math.max(0, Math.ceil(objetivo - Math.max(p.stock, 0)));
    let pacas: number | null = null;
    if (p.paca && p.paca > 1) {
      pacas = Math.max(1, Math.ceil(pedir / p.paca));
      pedir = pacas * p.paca;
    }
    if (pedir > 0) r.push({ productoId: p.id, nombre: p.nombre, hay: p.stock, pedir, pacas, paca: p.paca ?? null, unidad: p.unidad });
  }
  return r.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** El pedido como texto para mandarlo por WhatsApp al proveedor. */
export function textoPedido(lineas: LineaPedido[], tienda: string): string {
  return [`Pedido de ${tienda}`, '', ...lineas.map((l) => `• ${l.nombre}: ${l.pacas ? `${l.pacas} paca${l.pacas === 1 ? '' : 's'} de ${l.paca}` : `${num(l.pedir)}${l.unidad === 'UND' ? '' : ` ${l.unidad.toLowerCase()}`}`}`), '',
    'Gracias'].join('\n');
}

/**
 * Para la notificación del celular de la administradora: lo que se acabó o quedó en su mínimo y todavía
 * no se le había avisado. Lo que ya volvió a tener inventario se olvida, para avisar otra vez si se acaba.
 */
export async function alertasNuevas(db: Db, quien: Usuario): Promise<{ id: string; texto: string }[]> {
  const { agotados, seAcaban } = await resumenAlertas(db, quien);
  let antes: Record<string, EstadoStock> = {};
  try { antes = JSON.parse((await leerAjuste(db, 'alertas_avisadas')) ?? '{}'); } catch { antes = {}; }
  const ahora: Record<string, EstadoStock> = {};
  const nuevas: { id: string; texto: string }[] = [];
  for (const p of agotados) {
    ahora[p.id] = 'agotado';
    if (antes[p.id] !== 'agotado') nuevas.push({ id: p.id, texto: `Se acabó ${p.nombre}` });
  }
  for (const p of seAcaban) {
    ahora[p.id] = 'poco';
    if (!antes[p.id]) nuevas.push({ id: p.id, texto: `Quedan ${num(p.stock)}${u(p)} de ${p.nombre}` });
  }
  await guardarAjuste(db, 'alertas_avisadas', JSON.stringify(ahora));
  return nuevas;
}
