// Reportes de ventas. Fechas como 'AAAA-MM-DD' (días de Colombia), ambos incluidos.
import type { Db } from './db';
import { Permiso, exigir } from './permisos';
import { exigirCelularAdmin } from './ajustes';
import type { Medio } from './ventas';
import type { Usuario } from './usuarios';
import { normalizar } from './catalogo';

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

/**
 * Ganancia = ventas menos el costo que tenía cada producto cuando se vendió.
 * Lo vendido SIN costo registrado no se cuenta como ganancia: va aparte en `sinCosto`.
 */
export async function ganancia(db: Db, quien: Usuario, desde: string, hasta: string) {
  exigir(quien, Permiso.VER_COSTOS, 'No tiene permiso para ver ganancias');
  await exigirCelularAdmin(db); // el celular de la tendera no tiene los costos
  const [f] = await db.consultar<{ ventas: number; conCosto: number; costo: number }>(
    `select coalesce(sum(l.total), 0) ventas,
       coalesce(sum(case when l.costo_unit is not null then l.total end), 0) conCosto,
       coalesce(sum(case when l.costo_unit is not null then round(l.cantidad * l.costo_unit) end), 0) costo
     from venta_lineas l join ventas v on v.id = l.venta_id where l.borrado = 0 and ${VALIDAS}`, [desde, hasta]);
  return { ventas: f.ventas, costo: f.costo, ganancia: f.conCosto - f.costo, sinCosto: f.ventas - f.conCosto };
}

export interface GananciaProducto {
  productoId: string; nombre: string; cantidad: number; ventas: number;
  /** null = se vendió sin costo registrado (no se sabe cuánto dejó). */
  costo: number | null; ganancia: number | null; margen: number | null;
}

/** Cuánto dejó cada producto en el periodo, el que más ganancia da primero. */
export async function gananciaPorProducto(db: Db, quien: Usuario, desde: string, hasta: string): Promise<GananciaProducto[]> {
  exigir(quien, Permiso.VER_COSTOS, 'No tiene permiso para ver ganancias');
  await exigirCelularAdmin(db);
  const f = await db.consultar<{ productoId: string; nombre: string; cantidad: number; ventas: number; conCosto: number; costo: number; sinCosto: number }>(
    `select l.producto_id productoId, max(l.nombre) nombre, sum(l.cantidad) cantidad, sum(l.total) ventas,
       coalesce(sum(case when l.costo_unit is not null then l.total end), 0) conCosto,
       coalesce(sum(case when l.costo_unit is not null then round(l.cantidad * l.costo_unit) end), 0) costo,
       sum(case when l.costo_unit is null then 1 else 0 end) sinCosto
     from venta_lineas l join ventas v on v.id = l.venta_id where l.borrado = 0 and ${VALIDAS} group by l.producto_id`, [desde, hasta]);
  return f.map((x) => {
    const sabe = x.sinCosto === 0;
    const g = x.conCosto - x.costo;
    return { productoId: x.productoId, nombre: x.nombre, cantidad: Math.round(x.cantidad * 1000) / 1000, ventas: x.ventas,
      costo: sabe ? x.costo : null, ganancia: sabe ? g : null, margen: sabe && x.ventas > 0 ? Math.round((g / x.ventas) * 100) : null };
  }).sort((a, b) => (b.ganancia ?? -Infinity) - (a.ganancia ?? -Infinity) || b.ventas - a.ventas);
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

export interface VentaHistorial extends VentaDelDia {
  /** A nombre de quién quedó (null si no se escogió cliente). */
  cliente: string | null;
  /** Cuánto de la venta quedó fiado. */
  fiado: number;
  /** «Arroz x2, Leche x1». */
  productos: string;
  /** 'DEVOLUCION' si es una devolución (valores negativos), 'CONTEO' si salió del conteo. */
  tipo?: string | null;
  /** Número de la venta que se devolvió (solo en devoluciones). */
  devuelveNumero?: string | null;
}

const cantidadCorta = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

/**
 * Historial de ventas entre dos días (incluidos), la más nueva primero. `buscar` filtra por número de venta,
 * cliente o producto, sin importar tildes ni mayúsculas.
 */
export async function historialVentas(db: Db, desde: string, hasta: string, buscar = '', limite = 300): Promise<{ ventas: VentaHistorial[]; total: number; cantidad: number; hayMas: boolean }> {
  const filas = await db.consultar<{ id: string; numero: string; fecha: string; total: number; usuario: string; anulada: number;
    cliente: string | null; fiado: number; productos: string; tipo: string | null; devuelveNumero: string | null }>(
    `select v.id, v.numero, v.fecha, v.total, coalesce(u.nombre, '') usuario, v.tipo,
       (select o.numero from ventas o where o.id = v.devuelve_venta_id) devuelveNumero,
       exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0) anulada,
       nullif(coalesce(c.nombre, v.cliente, ''), '') cliente,
       coalesce((select sum(p.valor) from venta_pagos p where p.venta_id = v.id and p.medio = 'FIADO' and p.borrado = 0), 0) fiado,
       coalesce((select group_concat(x, char(31)) from (select l.nombre || char(30) || l.cantidad x
         from venta_lineas l where l.venta_id = v.id and l.borrado = 0 order by l.rowid)), '') productos
     from ventas v left join usuarios u on u.id = v.usuario_id left join clientes c on c.id = v.cliente_id
     where v.borrado = 0 and substr(v.fecha, 1, 10) between ? and ?
     order by v.fecha desc, v.creado desc, v.rowid desc`, [desde, hasta]);
  const q = normalizar(buscar);
  const todas: VentaHistorial[] = [];
  for (const f of filas) {
    const productos = f.productos ? f.productos.split('\x1f').map((p) => { const [n, c] = p.split('\x1e'); return `${n} x${cantidadCorta(Number(c))}`; }).join(', ') : '';
    if (q && !normalizar(`${f.numero} ${f.cliente ?? ''} ${productos}`).includes(q)) continue;
    todas.push({ ...f, anulada: f.anulada === 1, productos });
  }
  const validas = todas.filter((v) => !v.anulada);
  return { ventas: todas.slice(0, limite), total: validas.reduce((s, v) => s + v.total, 0),
    cantidad: validas.filter((v) => v.tipo !== 'DEVOLUCION').length, hayMas: todas.length > limite };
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
