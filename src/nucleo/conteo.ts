// Modo «Cuento cada cierto tiempo»: la tienda no registra cada venta. Cada noche se anota la plata (cierre del día) y
// cada semana se cuentan los productos: lo que falta se vendió (o se perdió) y de ahí salen las ventas y la ganancia.
import type { Db } from './db';
import { nuevoId } from './ids';
import { ahora, dia } from './tiempo';
import { guardarAjuste, leerAjuste, tiendaId } from './ajustes';
import { agregarMovimiento, stockDe } from './productos';
import { abrirTurno, cerrarTurno, resumenTurno, turnoAbierto } from './turnos';
import { Permiso, exigir } from './permisos';
import type { Usuario } from './usuarios';

export type ModoTienda = 'VENTA' | 'CONTEO';
export async function leerModo(db: Db): Promise<ModoTienda> {
  return (await leerAjuste(db, 'modo_tienda')) === 'CONTEO' ? 'CONTEO' : 'VENTA';
}
export async function ponerModo(db: Db, modo: ModoTienda): Promise<void> {
  await guardarAjuste(db, 'modo_tienda', modo);
}

// ---------------------------------------------------------------- cierre de la noche

export interface DatosCierre {
  turnoId: string;
  abierto: string;
  base: number;
  /** Lo que ya está registrado en la app hoy (ventas hechas con el celular), por cualquier medio. */
  registradas: number;
  /** Efectivo que debería haber en el cajón con lo registrado: base + ventas en efectivo + abonos − salidas. */
  esperado: number;
  /** Lo que salió del cajón y ya está anotado (gastos, pagos, retiros y fiados de la casa). */
  salidas: number;
}

/** Lo que se necesita para cerrar el día. Si no hay caja abierta, se abre con base 0. */
export async function datosCierre(db: Db, quien: Usuario): Promise<DatosCierre> {
  const tu = (await turnoAbierto(db, quien)) ?? (await abrirTurno(db, quien, 0));
  const r = await resumenTurno(db, tu.id);
  const [c] = await db.consultar<{ v: number }>(
    "select coalesce(sum(total), 0) v from ventas where turno_id = ? and borrado = 0 and tipo = 'CONTEO'", [tu.id]);
  return { turnoId: tu.id, abierto: tu.abierto, base: r.base, registradas: r.ventas - c.v, esperado: r.efectivoEsperado, salidas: r.salidas };
}

export interface Cierre { contado: number; transferencias: number; fiado: number; baseQueda: number; nota?: string }

/** Cuánto se vendió en el día según la plata: lo registrado + el efectivo de más en el cajón + transferencias + fiado. */
export function vendidoDelDia(d: DatosCierre, c: Cierre): { efectivo: number; total: number; guardar: number } {
  const efectivo = Math.round(c.contado - d.esperado); // lo que no se registró (si es negativo, falta plata)
  return { efectivo, total: d.registradas + efectivo + c.transferencias + c.fiado, guardar: Math.round(c.contado - c.baseQueda) };
}

/** Cierra el día: guarda la plata de hoy y deja abierta la caja de mañana con la base que queda. */
export async function cerrarDia(db: Db, quien: Usuario, c: Cierre): Promise<{ total: number }> {
  if (!(c.contado >= 0) || !(c.transferencias >= 0) || !(c.fiado >= 0)) throw new Error('Los valores no pueden ser negativos');
  if (!(c.baseQueda >= 0) || c.baseQueda > c.contado) throw new Error('La base para mañana no puede ser mayor que lo que hay en el cajón');
  const d = await datosCierre(db, quien);
  const v = vendidoDelDia(d, c);
  await db.transaccion(async (db) => {
    await cerrarTurno(db, quien, d.turnoId, c.contado, c.nota);
    // si quedó otro turno viejo abierto de la misma persona, se cierra también (la plata ya se contó en este)
    const t = ahora();
    await db.ejecutar("update turnos set cerrado = ?, nota = 'Cerrado con el cierre de la noche', cambiado = ?, pendiente = 1 where usuario_id = ? and cerrado is null and borrado = 0 and id <> ?",
      [t, t, quien.id, d.turnoId]);
    await db.ejecutar('update turnos set transferencias = ?, fiado_dia = ?, base_queda = ?, vendido_dia = ?, pendiente = 1 where id = ?',
      [Math.round(c.transferencias), Math.round(c.fiado), Math.round(c.baseQueda), v.total, d.turnoId]);
    await abrirTurno(db, quien, c.baseQueda);
  });
  return { total: v.total };
}

// ---------------------------------------------------------------- conteo de la semana

export interface LineaConteo { productoId: string; contado: number; perdido: boolean }
export interface ResultadoConteo { vendidos: number; total: number; perdidos: number; sobrantes: number; ventaId: string | null }

/**
 * Cierra el conteo: por cada producto contado, lo que falta se vendió (queda una «venta por conteo» con su ganancia)
 * o se perdió; lo que sobra se ajusta (llegó mercancía sin registrar). Lo que no se contó queda igual.
 */
export async function cerrarConteo(db: Db, quien: Usuario, lineas: LineaConteo[]): Promise<ResultadoConteo> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para contar el inventario');
  if (lineas.length === 0) throw new Error('Cuente al menos un producto');
  const tu = (await turnoAbierto(db, quien)) ?? (await abrirTurno(db, quien, 0));
  const t = ahora();
  const tienda = await tiendaId(db);
  return db.transaccion(async (db) => {
    const vendidas: { id: string; nombre: string; unidad: string; cantidad: number; precio: number; costo: number | null }[] = [];
    let perdidos = 0;
    let sobrantes = 0;
    for (const l of lineas) {
      if (!(l.contado >= 0)) throw new Error('Lo contado no puede ser negativo');
      const [p] = await db.consultar<{ nombre: string; unidad: string; precio_venta: number; costo: number | null }>(
        'select nombre, unidad, precio_venta, costo from productos where id = ?', [l.productoId]);
      if (!p) continue;
      const dif = Math.round((l.contado - (await stockDe(db, l.productoId))) * 1000) / 1000;
      if (dif > 0) {
        sobrantes++;
        await agregarMovimiento(db, { tipo: 'AJUSTE', productoId: l.productoId, cantidad: dif, usuarioId: quien.id, motivo: 'Conteo: había más (mercancía sin registrar)' });
      } else if (dif < 0 && l.perdido) {
        perdidos++;
        await agregarMovimiento(db, { tipo: 'PERDIDA', productoId: l.productoId, cantidad: dif, costoUnit: p.costo, usuarioId: quien.id, motivo: 'Conteo: se perdió o se dañó' });
      } else if (dif < 0) {
        vendidas.push({ id: l.productoId, nombre: p.nombre, unidad: p.unidad, cantidad: -dif, precio: p.precio_venta, costo: p.costo });
      }
    }
    let total = 0;
    let ventaId: string | null = null;
    if (vendidas.length) {
      ventaId = nuevoId();
      total = vendidas.reduce((s, v) => s + Math.round(v.cantidad * v.precio), 0);
      await db.ejecutar(
        `insert into ventas (id, tienda_id, creado, cambiado, numero, turno_id, usuario_id, fecha, total, descuento, recibido, vueltas, tipo)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'CONTEO')`,
        [ventaId, tienda, t, t, `Conteo ${dia(t)}`, tu.id, quien.id, t, total]);
      for (const v of vendidas) {
        await db.ejecutar(
          `insert into venta_lineas (id, tienda_id, creado, cambiado, venta_id, producto_id, nombre, unidad, cantidad, precio_unit, descuento, total, costo_unit)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [nuevoId(), tienda, t, t, ventaId, v.id, v.nombre, v.unidad, v.cantidad, v.precio, Math.round(v.cantidad * v.precio), v.costo]);
        await agregarMovimiento(db, { tipo: 'VENTA', productoId: v.id, cantidad: -v.cantidad, costoUnit: v.costo, ventaId, usuarioId: quien.id, motivo: 'Vendido según el conteo' });
      }
    }
    // la plata metida en mercancía queda anotada en el conteo (para comparar con la semana siguiente)
    const [inv] = await db.consultar<{ v: number }>(
      `select coalesce(sum(round(s.stock * coalesce(p.costo, 0))), 0) v from productos p
       join (select producto_id, sum(cantidad) stock from movimientos where borrado = 0 group by producto_id) s on s.producto_id = p.id
       where p.borrado = 0 and s.stock > 0`);
    await guardarAjuste(db, 'ultimo_conteo', t);
    if (ventaId) await db.ejecutar('update ventas set valor_inv = ? where id = ?', [inv.v, ventaId]);
    else await guardarAjuste(db, 'valor_inv_conteo', String(inv.v));
    return { vendidos: vendidas.length, total, perdidos, sobrantes, ventaId };
  });
}

// ---------------------------------------------------------------- la semana

export interface ResumenSemana {
  desde: string; hasta: string;
  vendido: number; costoVendido: number; sinCosto: number; ganancia: number;
  gastos: number; perdido: number; gananciaLibre: number;
  entroCierres: number; cierres: number;
  mercanciaAntes: number | null; mercanciaHoy: number;
  masVendidos: { nombre: string; cantidad: number; ganancia: number | null }[];
}

/** Desde el conteo anterior (o hace 7 días) hasta hoy: lo vendido, la ganancia y si cuadra con la plata de los cierres. */
export async function resumenSemana(db: Db, quien: Usuario, hoy = dia(ahora())): Promise<ResumenSemana> {
  exigir(quien, Permiso.VER_COSTOS, 'No tiene permiso para ver ganancias');
  const conteos = await db.consultar<{ fecha: string; valor_inv: number | null }>(
    "select fecha, valor_inv from ventas where tipo = 'CONTEO' and borrado = 0 order by fecha desc limit 2");
  // la semana va del día siguiente al conteo anterior hasta hoy
  const anterior = conteos[1]?.fecha ?? null;
  const desde = anterior ? dia(anterior) : dia(ahora(new Date(Date.now() - 6 * 86400_000)));
  const enRango = (c: string) => `substr(${c}, 1, 10) > ? and substr(${c}, 1, 10) <= ?`;
  const rango = anterior ? [dia(anterior), hoy] : [dia(ahora(new Date(Date.now() - 7 * 86400_000))), hoy];
  const NO_ANULADA = 'not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)';
  const [v] = await db.consultar<{ ventas: number; conCosto: number; costo: number }>(
    `select coalesce(sum(l.total), 0) ventas, coalesce(sum(case when l.costo_unit is not null then l.total end), 0) conCosto,
       coalesce(sum(case when l.costo_unit is not null then round(l.cantidad * l.costo_unit) end), 0) costo
     from venta_lineas l join ventas v on v.id = l.venta_id where l.borrado = 0 and v.borrado = 0 and ${NO_ANULADA} and ${enRango('v.fecha')}`, rango);
  const [g] = await db.consultar<{ v: number }>(
    `select coalesce(sum(g.valor), 0) v from gastos g where g.borrado = 0 and ${enRango('g.fecha')}
       and not exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0)`, rango);
  const [p] = await db.consultar<{ v: number }>(
    `select coalesce(sum(round(-m.cantidad * coalesce(m.costo_unit, 0))), 0) v from movimientos m where m.tipo = 'PERDIDA' and m.borrado = 0 and ${enRango('m.fecha')}`, rango);
  const [c] = await db.consultar<{ v: number; n: number }>(
    `select coalesce(sum(vendido_dia), 0) v, count(*) n from turnos where borrado = 0 and cerrado is not null and vendido_dia is not null and ${enRango('cerrado')}`, rango);
  const [inv] = await db.consultar<{ v: number }>(
    `select coalesce(sum(round(s.stock * coalesce(p.costo, 0))), 0) v from productos p
     join (select producto_id, sum(cantidad) stock from movimientos where borrado = 0 group by producto_id) s on s.producto_id = p.id
     where p.borrado = 0 and s.stock > 0`);
  const mas = await db.consultar<{ nombre: string; cantidad: number; ganancia: number | null }>(
    `select l.nombre, sum(l.cantidad) cantidad,
       case when sum(case when l.costo_unit is null then 1 else 0 end) = 0 then sum(l.total - round(l.cantidad * l.costo_unit)) end ganancia
     from venta_lineas l join ventas v on v.id = l.venta_id where l.borrado = 0 and v.borrado = 0 and ${NO_ANULADA} and ${enRango('v.fecha')}
     group by l.producto_id order by sum(l.total) desc limit 5`, rango);
  const ganancia = v.conCosto - v.costo;
  const mercanciaAntes = conteos[1]?.valor_inv ?? (Number(await leerAjuste(db, 'valor_inv_conteo')) || null);
  return {
    desde, hasta: hoy, vendido: v.ventas, costoVendido: v.costo, sinCosto: v.ventas - v.conCosto, ganancia,
    gastos: g.v, perdido: p.v, gananciaLibre: ganancia - g.v - p.v,
    entroCierres: c.v, cierres: c.n, mercanciaAntes, mercanciaHoy: inv.v, masVendidos: mas,
  };
}
