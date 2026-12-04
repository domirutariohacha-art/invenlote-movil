// Inventario: movimientos de cada producto (kárdex), valor de la mercancía y categorías.
import type { Db } from './db';
import { Permiso, exigir } from './permisos';
import { exigirCelularAdmin } from './ajustes';
import { ahora } from './tiempo';
import type { TipoMovimiento } from './productos';
import type { Usuario } from './usuarios';

export interface LineaKardex {
  fecha: string;
  tipo: TipoMovimiento;
  cantidad: number;
  /** Cuánto quedó después de este movimiento. */
  saldo: number;
  usuario: string;
  motivo: string | null;
  venta: string | null;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Movimientos de un producto, el más nuevo primero, con el saldo que quedó después de cada uno. */
export async function kardex(db: Db, productoId: string, limite = 200): Promise<LineaKardex[]> {
  const filas = await db.consultar<{ fecha: string; tipo: TipoMovimiento; cantidad: number; usuario: string | null; motivo: string | null; venta: string | null }>(
    `select m.fecha, m.tipo, m.cantidad, u.nombre usuario, m.motivo, v.numero venta
     from movimientos m left join usuarios u on u.id = m.usuario_id left join ventas v on v.id = m.venta_id
     where m.producto_id = ? and m.borrado = 0 order by m.fecha, m.rowid`, [productoId]);
  let saldo = 0;
  const conSaldo = filas.map((f) => {
    saldo = r3(saldo + f.cantidad);
    return { ...f, cantidad: r3(f.cantidad), saldo, usuario: f.usuario ?? '' };
  });
  return conSaldo.reverse().slice(0, limite);
}

export interface ValorInventario {
  /** Lo que costó la mercancía que hay. */
  costo: number;
  /** Lo que daría si se vendiera toda. */
  venta: number;
  productos: number;
  /** Productos con existencias pero sin costo (no suman al costo). */
  sinCosto: number;
}

export async function valorInventario(db: Db, quien: Usuario): Promise<ValorInventario> {
  exigir(quien, Permiso.VER_COSTOS, 'No tiene permiso para ver costos');
  await exigirCelularAdmin(db);
  const [f] = await db.consultar<ValorInventario>(
    `select coalesce(sum(round(s.stock * coalesce(p.costo, 0))), 0) costo, coalesce(sum(round(s.stock * p.precio_venta)), 0) venta,
       count(*) productos, coalesce(sum(case when p.costo is null then 1 else 0 end), 0) sinCosto
     from productos p join (select producto_id, sum(cantidad) stock from movimientos where borrado = 0 group by producto_id) s
       on s.producto_id = p.id
     where p.borrado = 0 and p.activo = 1 and s.stock > 0`);
  return f;
}

export async function borrarCategoria(db: Db, quien: Usuario, id: string): Promise<void> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  const [c] = await db.consultar<{ nombre: string; n: number }>(
    `select c.nombre, (select count(*) from productos p where p.categoria_id = c.id and p.borrado = 0) n from categorias c where c.id = ?`, [id]);
  if (!c) throw new Error('Esa categoría ya no existe');
  if (c.n > 0) throw new Error(`${c.nombre} tiene ${c.n} producto${c.n === 1 ? '' : 's'}: muévalo a otra categoría antes de borrarla`);
  await db.ejecutar('update categorias set borrado = 1, cambiado = ?, pendiente = 1 where id = ?', [ahora(), id]);
}
