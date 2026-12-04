// La copia en Excel para la administradora: ventas, detalle, gastos, inventario y fiado.
import type { Db } from './db';
import type { Hoja } from './excel';
import { exigirCelularAdmin } from './ajustes';
import { listarProductos, listarCategorias, puedeVerCostos } from './productos';
import { listarClientes } from './clientes';
import { nombreMedio } from './ventas';
import type { Usuario } from './usuarios';

const fecha = (iso: string) => iso.slice(0, 10);
const hora = (iso: string) => iso.slice(11, 16);
const UNIDAD: Record<string, string> = { UND: 'und', LB: 'lb', KG: 'kg' };

export async function libroExportar(db: Db, quien: Usuario, desde: string, hasta: string): Promise<Hoja[]> {
  if (quien.rol !== 'ADMIN') throw new Error('Solo un administrador puede sacar el Excel');
  await exigirCelularAdmin(db);
  const costos = await puedeVerCostos(db, quien);
  const r = [desde, hasta];

  const ventas = await db.consultar<{ id: string; numero: string; fecha: string; total: number; descuento: number; usuario: string; cliente: string | null;
    medios: string | null; anulada: number }>(
    `select v.id, v.numero, v.fecha, v.total, v.descuento, coalesce(u.nombre, '') usuario, coalesce(c.nombre, v.cliente) cliente,
       (select group_concat(p.medio || ':' || p.valor, '|') from venta_pagos p where p.venta_id = v.id and p.borrado = 0) medios,
       exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0) anulada
     from ventas v left join usuarios u on u.id = v.usuario_id left join clientes c on c.id = v.cliente_id
     where v.borrado = 0 and substr(v.fecha, 1, 10) between ? and ? order by v.fecha`, r);
  const hojaVentas: Hoja = { nombre: 'Ventas', filas: [['Fecha', 'Hora', 'N.º', 'Atendió', 'Cliente', 'Total', 'Descuento', 'Medios de pago', 'Estado'],
    ...ventas.map((v) => [fecha(v.fecha), hora(v.fecha), v.numero, v.usuario, v.cliente ?? '', v.total, v.descuento,
      (v.medios ?? '').split('|').filter(Boolean).map((m) => nombreMedio(m.split(':')[0])).join(', '), v.anulada ? 'Anulada' : 'Válida'])] };

  const lineas = await db.consultar<{ fecha: string; numero: string; nombre: string; unidad: string; cantidad: number; precio_unit: number; descuento: number;
    total: number; costo_unit: number | null; anulada: number }>(
    `select v.fecha, v.numero, l.nombre, l.unidad, l.cantidad, l.precio_unit, l.descuento, l.total, l.costo_unit,
       exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0) anulada
     from venta_lineas l join ventas v on v.id = l.venta_id where l.borrado = 0 and substr(v.fecha, 1, 10) between ? and ? order by v.fecha, l.rowid`, r);
  const hojaDetalle: Hoja = { nombre: 'Detalle de ventas', filas: [
    ['Fecha', 'N.º', 'Producto', 'Cantidad', 'Unidad', 'Precio', 'Descuento', 'Total', ...(costos ? ['Costo', 'Ganancia'] : []), 'Estado'],
    ...lineas.map((l) => {
      const costo = l.costo_unit == null ? null : Math.round(l.costo_unit * l.cantidad);
      return [fecha(l.fecha), l.numero, l.nombre, l.cantidad, UNIDAD[l.unidad] ?? l.unidad, l.precio_unit, l.descuento, l.total,
        ...(costos ? [costo, costo == null ? null : l.total - costo] : []), l.anulada ? 'Anulada' : 'Válida'];
    })] };

  const gastos = await db.consultar<{ fecha: string; categoria: string; descripcion: string; valor: number; medio: string; forma: string; vence: string | null;
    pagado: number; usuario: string; anulado: number }>(
    `select g.fecha, coalesce(c.nombre, '') categoria, g.descripcion, g.valor, g.medio, g.forma, g.vence, coalesce(u.nombre, '') usuario,
       coalesce((select sum(p.valor) from pagos p where p.tipo = 'GASTO' and p.documento_id = g.id and p.borrado = 0), 0) pagado,
       exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0) anulado
     from gastos g left join gasto_categorias c on c.id = g.categoria_id left join usuarios u on u.id = g.usuario_id
     where g.borrado = 0 and substr(g.fecha, 1, 10) between ? and ? order by g.fecha`, r);
  const hojaGastos: Hoja = { nombre: 'Gastos', filas: [['Fecha', 'Categoría', 'Descripción', 'Valor', 'Forma', 'Medio', 'Vence', 'Debe', 'Lo anotó', 'Estado'],
    ...gastos.map((g) => [fecha(g.fecha), g.categoria, g.descripcion, g.valor, g.forma === 'CREDITO' ? 'A crédito' : 'De contado',
      g.forma === 'CREDITO' ? '' : nombreMedio(g.medio), g.vence ?? '', g.forma === 'CREDITO' && !g.anulado ? g.valor - g.pagado : 0, g.usuario,
      g.anulado ? 'Anulado' : 'Válido'])] };

  const cats = new Map((await listarCategorias(db)).map((c) => [c.id, c.nombre]));
  const productos = await listarProductos(db, quien);
  const hojaInventario: Hoja = { nombre: 'Inventario', filas: [
    ['Producto', 'Código', 'Categoría', 'Unidad', 'Cantidad', 'Mínimo', 'Precio de venta', ...(costos ? ['Costo', 'Valor al costo'] : []), 'Valor a precio de venta'],
    ...productos.map((p) => [p.nombre, p.codigo ?? '', (p.categoriaId && cats.get(p.categoriaId)) || '', UNIDAD[p.unidad], p.stock, p.stockMinimo, p.precioVenta,
      ...(costos ? [p.costo, p.costo == null ? null : Math.round(p.costo * Math.max(p.stock, 0))] : []), Math.round(p.precioVenta * Math.max(p.stock, 0))])] };

  const clientes = (await listarClientes(db)).filter((c) => c.saldo !== 0);
  const hojaFiado: Hoja = { nombre: 'Fiado', filas: [['Cliente', 'Celular', 'Cupo', 'Debe'],
    ...clientes.map((c) => [c.nombre, c.celular ?? '', c.cupo, c.saldo])] };

  return [hojaVentas, hojaDetalle, hojaGastos, hojaInventario, hojaFiado];
}
