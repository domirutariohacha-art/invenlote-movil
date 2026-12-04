// Vencimientos por lote. Lo que queda de cada lote no se guarda: se calcula con el inventario de hoy,
// suponiendo que se vende primero lo que vence primero. Así dos celulares que venden sin internet nunca chocan.
import type { Db } from './db';
import { diasEntre } from './fechas';
import { MonticuloMin } from './estructuras/MonticuloMin';
import { registrarPerdida, stockDe } from './productos';
import type { Usuario } from './usuarios';

export interface Lote { id: string; vence: string; llego: number; quedan: number }

/** Los lotes de un producto con lo que queda de cada uno, el que vence primero arriba. `sinFecha` = lo que hay sin lote. */
export async function lotesDe(db: Db, productoId: string): Promise<{ lotes: Lote[]; sinFecha: number }> {
  // a cada lote se le resta lo que se retiró de él (vencido); lo demás se reparte con el inventario de hoy
  const filas = await db.consultar<{ id: string; vence: string; cantidad: number }>(
    `select l.id, l.vence, l.cantidad + coalesce((select sum(m.cantidad) from movimientos m where m.lote_id = l.id and m.borrado = 0), 0) cantidad
     from lotes l where l.producto_id = ? and l.borrado = 0 order by l.vence desc, l.fecha desc`, [productoId]);
  let queda = Math.max(0, await stockDe(db, productoId));
  // lo que hay hoy es lo más nuevo: se reparte desde el lote que vence de último hacia atrás
  const lotes = filas.map((l) => {
    const q = Math.min(l.cantidad, queda);
    queda = Math.round((queda - q) * 1000) / 1000;
    return { id: l.id, vence: l.vence, llego: l.cantidad, quedan: Math.round(q * 1000) / 1000 };
  }).filter((l) => l.quedan > 0).reverse();
  return { lotes, sinFecha: queda };
}

export interface PorVencer { productoId: string; nombre: string; loteId: string; vence: string; quedan: number; dias: number; unidad: string }

/** Lo que vence en los próximos `dias` (o ya venció), lo más urgente primero (montículo). */
export async function porVencer(db: Db, hoy: string, dias = 30): Promise<PorVencer[]> {
  const prods = await db.consultar<{ id: string; nombre: string; unidad: string }>(
    `select distinct p.id, p.nombre, p.unidad from productos p join lotes l on l.producto_id = p.id
     where p.borrado = 0 and p.activo = 1 and l.borrado = 0 and l.vence <= date(?, '+' || ? || ' days')`, [hoy, dias]);
  const r: PorVencer[] = [];
  for (const p of prods) {
    for (const l of (await lotesDe(db, p.id)).lotes) {
      const d = diasEntre(hoy, l.vence);
      if (d <= dias) r.push({ productoId: p.id, nombre: p.nombre, loteId: l.id, vence: l.vence, quedan: l.quedan, dias: d, unidad: p.unidad });
    }
  }
  return MonticuloMin.ordenar(r, (a, b) => a.vence.localeCompare(b.vence) || a.nombre.localeCompare(b.nombre));
}

/** Sacar de la estantería lo que se venció: sale del inventario y cuenta como pérdida. */
export async function retirarVencido(db: Db, quien: Usuario, productoId: string, loteId: string): Promise<number> {
  const l = (await lotesDe(db, productoId)).lotes.find((x) => x.id === loteId);
  if (!l) throw new Error('De ese lote ya no queda nada');
  await registrarPerdida(db, quien, productoId, l.quedan, `Vencido (${l.vence})`, l.id);
  return l.quedan;
}
