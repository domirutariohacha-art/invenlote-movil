// Finanzas de la tienda: el resultado del mes y los datos de las gráficas. Solo la administradora (tiene los costos).
import type { Db } from './db';
import { Permiso, exigir } from './permisos';
import { exigirCelularAdmin } from './ajustes';
import { mesSiguiente, sumarDias } from './fechas';
import { ganancia } from './reportes';
import type { Usuario } from './usuarios';

async function exigirFinanzas(db: Db, quien: Usuario) {
  exigir(quien, Permiso.VER_COSTOS, 'No tiene permiso para ver las finanzas');
  await exigirCelularAdmin(db);
}

const finDeMes = (mes: string) => sumarDias(`${mesSiguiente(mes)}-01`, -1);
const VALIDA = 'not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)';
const GASTO_VALIDO = 'g.borrado = 0 and not exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0)';

export interface Resultado {
  mes: string;
  ventas: number;
  costo: number;
  gananciaBruta: number;
  /** Vendido sin costo registrado (su ganancia no se sabe). */
  sinCosto: number;
  gastos: number;
  /** Compras de equipos y muebles: no son gasto del mes, van aparte. */
  inversion: number;
  perdidas: number;
  /** Lo que ganó la tienda: ganancia bruta − gastos − pérdidas. */
  neto: number;
  /** Plata que la familia sacó de la caja como retiro (no se devuelve). */
  retirosFamilia: number;
  /** Lo que le quedó a la tienda después de lo que sacó la familia. */
  quedo: number;
}

/** El estado de resultados del mes ('AAAA-MM'). */
export async function resultadoMes(db: Db, quien: Usuario, mes: string): Promise<Resultado> {
  await exigirFinanzas(db, quien);
  const desde = `${mes}-01`, hasta = finDeMes(mes);
  const g = await ganancia(db, quien, desde, hasta);
  const [gs] = await db.consultar<{ gastos: number; inversion: number }>(
    `select coalesce(sum(case when c.inversion = 0 then g.valor end), 0) gastos, coalesce(sum(case when c.inversion = 1 then g.valor end), 0) inversion
     from gastos g join gasto_categorias c on c.id = g.categoria_id where ${GASTO_VALIDO} and substr(g.fecha, 1, 7) = ?`, [mes]);
  const [p] = await db.consultar<{ perdidas: number }>(
    `select coalesce(sum(round(-m.cantidad * coalesce(m.costo_unit, 0))), 0) perdidas from movimientos m
     where m.tipo = 'PERDIDA' and m.borrado = 0 and m.fecha >= ? and m.fecha < ?`, [`${mes}-01`, `${mesSiguiente(mes)}-01`]);
  const [r] = await db.consultar<{ v: number }>(
    `select coalesce(sum(valor), 0) v from retiros where tipo = 'RETIRO' and borrado = 0 and fecha >= ? and fecha < ?`, [desde, `${mesSiguiente(mes)}-01`]);
  const neto = g.ganancia - gs.gastos - p.perdidas;
  return { mes, ventas: g.ventas, costo: g.costo, gananciaBruta: g.ganancia, sinCosto: g.sinCosto, gastos: gs.gastos, inversion: gs.inversion,
    perdidas: p.perdidas, neto, retirosFamilia: r.v, quedo: neto - r.v };
}

/** Cambio en porcentaje frente a otro valor (null si antes era 0). */
export const cambio = (ahora: number, antes: number) => (antes === 0 ? null : Math.round(((ahora - antes) / Math.abs(antes)) * 100));

/** Ventas y ganancia de los últimos `n` meses hasta `mes`, del más viejo al más nuevo. */
export async function porMes(db: Db, quien: Usuario, mes: string, n = 12): Promise<{ mes: string; ventas: number; ganancia: number }[]> {
  await exigirFinanzas(db, quien);
  const desde = `${mesSiguiente(mes, -(n - 1))}-01`;
  const filas = await db.consultar<{ mes: string; ventas: number; ganancia: number }>(
    `select substr(v.fecha, 1, 7) mes, sum(l.total) ventas,
       sum(case when l.costo_unit is not null then l.total - round(l.cantidad * l.costo_unit) else 0 end) ganancia
     from venta_lineas l join ventas v on v.id = l.venta_id
     where l.borrado = 0 and v.borrado = 0 and ${VALIDA} and v.fecha >= ? and v.fecha < ? group by 1`, [desde, `${mesSiguiente(mes)}-01`]);
  const por = new Map(filas.map((f) => [f.mes, f]));
  return Array.from({ length: n }, (_, i) => {
    const m = mesSiguiente(mes, i - (n - 1));
    return { mes: m, ventas: por.get(m)?.ventas ?? 0, ganancia: por.get(m)?.ganancia ?? 0 };
  });
}

/** Ventas de cada día del mes (los días sin ventas en 0). */
export async function porDia(db: Db, quien: Usuario, mes: string): Promise<{ dia: string; ventas: number }[]> {
  await exigirFinanzas(db, quien);
  const filas = await db.consultar<{ dia: string; ventas: number }>(
    `select substr(v.fecha, 1, 10) dia, sum(v.total) ventas from ventas v where v.borrado = 0 and ${VALIDA} and v.fecha >= ? and v.fecha < ? group by 1`,
    [`${mes}-01`, `${mesSiguiente(mes)}-01`]);
  const por = new Map(filas.map((f) => [f.dia, f.ventas]));
  const ultimo = Number(finDeMes(mes).slice(8, 10));
  return Array.from({ length: ultimo }, (_, i) => {
    const dia = `${mes}-${String(i + 1).padStart(2, '0')}`;
    return { dia, ventas: por.get(dia) ?? 0 };
  });
}

/** A qué horas se vende más (6 a. m. a 10 p. m.), en el periodo. */
export async function porHora(db: Db, quien: Usuario, desde: string, hasta: string): Promise<{ hora: number; ventas: number; cantidad: number }[]> {
  await exigirFinanzas(db, quien);
  const filas = await db.consultar<{ hora: number; ventas: number; cantidad: number }>(
    `select cast(substr(v.fecha, 12, 2) as integer) hora, sum(v.total) ventas, count(*) cantidad from ventas v
     where v.borrado = 0 and ${VALIDA} and substr(v.fecha, 1, 10) between ? and ? group by 1`, [desde, hasta]);
  const por = new Map(filas.map((f) => [f.hora, f]));
  const desdeH = Math.min(6, ...filas.map((f) => f.hora)), hastaH = Math.max(22, ...filas.map((f) => f.hora));
  return Array.from({ length: hastaH - desdeH + 1 }, (_, i) => {
    const h = desdeH + i;
    return { hora: h, ventas: por.get(h)?.ventas ?? 0, cantidad: por.get(h)?.cantidad ?? 0 };
  });
}

/** Ganancia por categoría de productos en el periodo. */
export async function gananciaPorCategoria(db: Db, quien: Usuario, desde: string, hasta: string): Promise<{ categoria: string; ventas: number; ganancia: number }[]> {
  await exigirFinanzas(db, quien);
  return db.consultar(
    `select coalesce(c.nombre, 'Sin categoría') categoria, sum(l.total) ventas,
       sum(case when l.costo_unit is not null then l.total - round(l.cantidad * l.costo_unit) else 0 end) ganancia
     from venta_lineas l join ventas v on v.id = l.venta_id left join productos p on p.id = l.producto_id left join categorias c on c.id = p.categoria_id
     where l.borrado = 0 and v.borrado = 0 and ${VALIDA} and substr(v.fecha, 1, 10) between ? and ? group by 1 order by ganancia desc, ventas desc`, [desde, hasta]);
}

/** En qué se fue la plata del mes (gastos por categoría, sin los anulados). */
export async function gastosPorCategoria(db: Db, quien: Usuario, mes: string): Promise<{ categoria: string; valor: number }[]> {
  await exigirFinanzas(db, quien);
  return db.consultar(
    `select c.nombre categoria, sum(g.valor) valor from gastos g join gasto_categorias c on c.id = g.categoria_id
     where ${GASTO_VALIDO} and substr(g.fecha, 1, 7) = ? group by c.id order by valor desc`, [mes]);
}

export interface RitmoProducto {
  semanas: { desde: string; cantidad: number; ventas: number; ganancia: number | null }[];
  /** Promedio que se vende por semana (últimas 4). */
  porSemana: number;
  /** Para cuántos días alcanza lo que hay, a ese ritmo (null si no se vende). */
  alcanzaDias: number | null;
}

/** Cómo se ha vendido un producto semana a semana (las últimas `n`, terminando en `hoy`). */
export async function ritmoProducto(db: Db, productoId: string, hoy: string, stock: number, n = 12, conGanancia = false): Promise<RitmoProducto> {
  const inicio = sumarDias(hoy, -(n * 7 - 1));
  const filas = await db.consultar<{ dia: string; cantidad: number; ventas: number; ganancia: number | null; sinCosto: number }>(
    `select substr(v.fecha, 1, 10) dia, sum(l.cantidad) cantidad, sum(l.total) ventas,
       sum(case when l.costo_unit is not null then l.total - round(l.cantidad * l.costo_unit) else 0 end) ganancia,
       sum(case when l.costo_unit is null then 1 else 0 end) sinCosto
     from venta_lineas l join ventas v on v.id = l.venta_id
     where l.producto_id = ? and l.borrado = 0 and v.borrado = 0 and ${VALIDA} and substr(v.fecha, 1, 10) between ? and ? group by 1`,
    [productoId, inicio, hoy]);
  const semanas = Array.from({ length: n }, (_, i) => ({ desde: sumarDias(inicio, i * 7), cantidad: 0, ventas: 0, ganancia: conGanancia ? 0 as number | null : null }));
  for (const f of filas) {
    const i = Math.min(n - 1, Math.floor((Date.parse(f.dia) - Date.parse(inicio)) / (7 * 86400_000)));
    const s = semanas[i];
    s.cantidad = Math.round((s.cantidad + f.cantidad) * 1000) / 1000;
    s.ventas += f.ventas;
    if (s.ganancia !== null) s.ganancia = f.sinCosto ? null : s.ganancia + (f.ganancia ?? 0);
  }
  const porSemana = Math.round((semanas.slice(-4).reduce((a, s) => a + s.cantidad, 0) / 4) * 10) / 10;
  return { semanas, porSemana, alcanzaDias: porSemana > 0 ? Math.floor((Math.max(stock, 0) / porSemana) * 7) : null };
}
