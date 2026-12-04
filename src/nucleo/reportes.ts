// Reportes de ventas. Fechas como 'AAAA-MM-DD' (días de Colombia), ambos incluidos.
import type { Db } from './db';
import { Permiso, exigir } from './permisos';
import { exigirCelularAdmin } from './ajustes';
import type { Medio } from './ventas';
import type { Usuario } from './usuarios';

const VALIDAS = `v.borrado = 0 and substr(v.fecha, 1, 10) between ? and ?
  and not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)`;

export async function ventasPorDia(db: Db, desde: string, hasta: string) {
  return db.consultar<{ dia: string; total: number; cantidad: number }>(
    `select substr(v.fecha, 1, 10) dia, sum(v.total) total, count(*) cantidad from ventas v where ${VALIDAS}
     group by dia order by dia`, [desde, hasta]);
}

export async function ventasPorMedio(db: Db, desde: string, hasta: string) {
  return db.consultar<{ medio: Medio; total: number }>(
    `select p.medio, sum(p.valor) total from venta_pagos p join ventas v on v.id = p.venta_id
     where p.borrado = 0 and ${VALIDAS} group by p.medio order by total desc`, [desde, hasta]);
}

export async function masVendidos(db: Db, desde: string, hasta: string, n = 10) {
  const filas = await db.consultar<{ productoId: string; nombre: string; cantidad: number; total: number }>(
    `select l.producto_id productoId, max(l.nombre) nombre, sum(l.cantidad) cantidad, sum(l.total) total
     from venta_lineas l join ventas v on v.id = l.venta_id where l.borrado = 0 and ${VALIDAS}
     group by l.producto_id order by total desc limit ?`, [desde, hasta, n]);
  return filas.map((f) => ({ ...f, cantidad: Math.round(f.cantidad * 1000) / 1000 }));
}

/** Ganancia = ventas menos el costo que tenía cada producto cuando se vendió. */
export async function ganancia(db: Db, quien: Usuario, desde: string, hasta: string) {
  exigir(quien, Permiso.VER_COSTOS, 'No tiene permiso para ver ganancias');
  await exigirCelularAdmin(db); // el celular de la tendera no tiene los costos
  const [f] = await db.consultar<{ ventas: number; costo: number }>(
    `select coalesce(sum(l.total), 0) ventas, coalesce(sum(round(l.cantidad * coalesce(l.costo_unit, 0))), 0) costo
     from venta_lineas l join ventas v on v.id = l.venta_id where l.borrado = 0 and ${VALIDAS}`, [desde, hasta]);
  return { ventas: f.ventas, costo: f.costo, ganancia: f.ventas - f.costo };
}

export interface VentaDelDia {
  id: string;
  numero: string;
  fecha: string;
  total: number;
  usuario: string;
  anulada: boolean;
}

/** Ventas de un día (incluye las anuladas, marcadas), la más nueva primero. */
export async function ventasDelDia(db: Db, dia: string): Promise<VentaDelDia[]> {
  const filas = await db.consultar<Omit<VentaDelDia, 'anulada'> & { anulada: number }>(
    `select v.id, v.numero, v.fecha, v.total, coalesce(u.nombre, '') usuario,
       exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0) anulada
     from ventas v left join usuarios u on u.id = v.usuario_id
     where v.borrado = 0 and substr(v.fecha, 1, 10) = ? order by v.fecha desc, v.creado desc, v.rowid desc`, [dia]);
  return filas.map((f) => ({ ...f, anulada: f.anulada === 1 }));
}

/** Productos de una venta, para verla antes de anularla. */
export async function lineasDeVenta(db: Db, ventaId: string) {
  return db.consultar<{ nombre: string; cantidad: number; total: number }>(
    'select nombre, cantidad, total from venta_lineas where venta_id = ? and borrado = 0', [ventaId]);
}

/** Para los botones rápidos de Vender: productos sin código de barras, los más vendidos (30 días) primero. */
export async function rapidosSinCodigo(db: Db, n = 8): Promise<{ id: string; nombre: string }[]> {
  return db.consultar(
    `select p.id, p.nombre from productos p
     where p.borrado = 0 and p.activo = 1 and (p.codigo is null or p.codigo = '')
     order by coalesce((select sum(l.cantidad) from venta_lineas l join ventas v on v.id = l.venta_id
       where l.producto_id = p.id and l.borrado = 0 and v.fecha >= ?), 0) desc, p.nombre collate nocase limit ?`,
    [new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10), n]);
}
