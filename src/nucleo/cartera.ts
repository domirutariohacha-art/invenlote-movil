// Cuentas por pagar, presupuesto de gastos y flujo de efectivo (como BaseCartera de DomiRuta).
import type { Db } from './db';
import { nuevoId } from './ids';
import { Permiso, exigir } from './permisos';
import { pesos } from './pesos';
import { ahora } from './tiempo';
import { diasEntre, mesSiguiente } from './fechas';
import { exigirCelularAdmin, tiendaId } from './ajustes';
import { MonticuloMin } from './estructuras/MonticuloMin';
import { PLAZO } from './gastos';
import type { Medio } from './ventas';
import type { Usuario } from './usuarios';

async function exigirCartera(db: Db, quien: Usuario) {
  exigir(quien, Permiso.VER_CARTERA, 'No tiene permiso para ver las cuentas');
  await exigirCelularAdmin(db); // las compras (con costos) solo están en el celular de la administradora
}

export type TipoDocumento = 'COMPRA' | 'GASTO';

export interface Documento {
  tipo: TipoDocumento;
  id: string;
  /** Proveedor de la compra o descripción del gasto. */
  nombre: string;
  fecha: string;
  vence: string;
  total: number;
  pagado: number;
  saldo: number;
  /** Positivo = días de vencido; negativo = días que faltan. */
  diasVencido: number;
}

/** Lo que la tienda debe: compras y gastos a crédito con saldo, el que vence primero arriba (montículo). */
export async function cuentasPorPagar(db: Db, quien: Usuario, hoy: string): Promise<Documento[]> {
  await exigirCartera(db, quien);
  const filas = await db.consultar<Omit<Documento, 'saldo' | 'diasVencido'>>(
    `select 'COMPRA' tipo, c.id, coalesce(p.nombre, 'Proveedor') || coalesce(' · ' || c.factura, '') nombre, c.fecha,
        coalesce(c.vence, date(substr(c.fecha, 1, 10), '+${PLAZO} days')) vence, c.total,
        coalesce((select sum(x.valor) from pagos x where x.tipo = 'COMPRA' and x.documento_id = c.id and x.borrado = 0), 0) pagado
       from compras c left join proveedores p on p.id = c.proveedor_id where c.forma = 'CREDITO' and c.borrado = 0 and c.anulada is null
     union all
     select 'GASTO', g.id, g.descripcion, g.fecha, coalesce(g.vence, date(substr(g.fecha, 1, 10), '+${PLAZO} days')), g.valor,
        coalesce((select sum(x.valor) from pagos x where x.tipo = 'GASTO' and x.documento_id = g.id and x.borrado = 0), 0)
       from gastos g where g.forma = 'CREDITO' and g.borrado = 0
         and not exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0)`);
  const conSaldo = filas.map((f) => ({ ...f, saldo: f.total - f.pagado, diasVencido: diasEntre(f.vence, hoy) })).filter((d) => d.saldo > 0);
  return MonticuloMin.ordenar(conSaldo, (a, b) => a.vence.localeCompare(b.vence));
}

/** Pago a una cuenta por pagar. En efectivo con turno, sale de la caja de ese turno. */
export async function pagar(db: Db, quien: Usuario, turnoId: string | null, tipo: TipoDocumento, documentoId: string, valor: number,
  medio: Exclude<Medio, 'FIADO'>, nota?: string): Promise<void> {
  await exigirCartera(db, quien);
  valor = Math.round(valor);
  if (!(valor > 0)) throw new Error('El valor debe ser mayor que cero');
  const tienda = await tiendaId(db);
  return db.transaccion(async (db) => {
  const [d] = await db.consultar<{ total: number; pagado: number }>(
    tipo === 'COMPRA'
      ? `select total, coalesce((select sum(valor) from pagos where tipo = 'COMPRA' and documento_id = c.id and borrado = 0), 0) pagado from compras c where id = ? and forma = 'CREDITO' and anulada is null`
      : `select valor total, coalesce((select sum(valor) from pagos where tipo = 'GASTO' and documento_id = g.id and borrado = 0), 0) pagado from gastos g where id = ? and forma = 'CREDITO'`,
    [documentoId]);
  if (!d) throw new Error('Esa cuenta no existe');
  const saldo = d.total - d.pagado;
  if (valor > saldo) throw new Error(`Se deben ${pesos(saldo)}; no pague más de eso`);
  const t = ahora();
  await db.ejecutar(
    `insert into pagos (id, tienda_id, creado, cambiado, tipo, documento_id, valor, medio, turno_id, usuario_id, nota, fecha)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [nuevoId(), tienda, t, t, tipo, documentoId, valor, medio, medio === 'EFECTIVO' ? turnoId : null, quien.id, nota?.trim() || null, t]);
  });
}

export async function pagosDe(db: Db, documentoId: string) {
  return db.consultar<{ fecha: string; valor: number; medio: Medio; nota: string | null }>(
    'select fecha, valor, medio, nota from pagos where documento_id = ? and borrado = 0 order by fecha desc', [documentoId]);
}

// ---------- Presupuesto por categoría de gasto y mes ----------

export interface Presupuesto {
  categoriaId: string;
  categoria: string;
  /** Lo presupuestado ese mes (0 = sin presupuesto). */
  valor: number;
  todosLosMeses: boolean;
  gastado: number;
  /** Porcentaje usado (redondeado). */
  usado: number;
}

const exigirGastos = (u: Usuario) => exigir(u, Permiso.REGISTRAR_GASTOS, 'No tiene permiso para registrar gastos');
async function exigirAdminGastos(db: Db, u: Usuario) {
  if (u.rol !== 'ADMIN') throw new Error('Solo un administrador puede cambiar el presupuesto');
  await exigirCelularAdmin(db);
}

/** Cada categoría con lo presupuestado y lo gastado del mes ('AAAA-MM'); primero las más pasadas. */
export async function presupuesto(db: Db, quien: Usuario, mes: string): Promise<Presupuesto[]> {
  exigirGastos(quien);
  const f = await db.consultar<{ categoriaId: string; categoria: string; mesuno: number | null; todos: number | null; gastado: number }>(
    `select c.id categoriaId, c.nombre categoria,
       (select valor from presupuestos p where p.categoria_id = c.id and p.mes = ? and p.borrado = 0) mesuno,
       (select valor from presupuestos p where p.categoria_id = c.id and p.mes = '*' and p.borrado = 0) todos,
       coalesce((select sum(g.valor) from gastos g where g.categoria_id = c.id and g.borrado = 0 and substr(g.fecha, 1, 7) = ?
         and not exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0)), 0) gastado
     from gasto_categorias c where c.borrado = 0 and c.activo = 1`, [mes, mes]);
  return f.map((x) => {
    const valor = x.mesuno ?? x.todos ?? 0;
    return { categoriaId: x.categoriaId, categoria: x.categoria, valor, todosLosMeses: x.mesuno == null && x.todos != null,
      gastado: x.gastado, usado: valor > 0 ? Math.round((x.gastado / valor) * 100) : 0 };
  }).sort((a, b) => b.usado - a.usado || a.categoria.localeCompare(b.categoria));
}

async function ponerPresupuesto(db: Db, categoriaId: string, mes: string, valor: number) {
  const t = ahora();
  const [ya] = await db.consultar<{ id: string }>('select id from presupuestos where categoria_id = ? and mes = ? and borrado = 0', [categoriaId, mes]);
  if (ya) await db.ejecutar('update presupuestos set valor = ?, cambiado = ?, pendiente = 1 where id = ?', [valor, t, ya.id]);
  else await db.ejecutar('insert into presupuestos (id, tienda_id, creado, cambiado, categoria_id, mes, valor) values (?, ?, ?, ?, ?, ?, ?)',
    [nuevoId(), await tiendaId(db), t, t, categoriaId, mes, valor]);
}

/** Pone el presupuesto de una categoría: solo para ese mes, o para todos los meses. */
export async function asignarPresupuesto(db: Db, quien: Usuario, categoriaId: string, mes: string, valor: number, todosLosMeses: boolean): Promise<void> {
  await exigirAdminGastos(db, quien);
  if (valor < 0) throw new Error('El presupuesto no puede ser negativo');
  await ponerPresupuesto(db, categoriaId, todosLosMeses ? '*' : mes, Math.round(valor));
  // si ahora vale para todos los meses, el valor propio de este mes ya no debe taparlo
  if (todosLosMeses) await db.ejecutar(`update presupuestos set borrado = 1, cambiado = ?, pendiente = 1 where categoria_id = ? and mes = ? and borrado = 0`,
    [ahora(), categoriaId, mes]);
}

/** Copia a este mes los valores del mes anterior que eran solo de ese mes. Devuelve cuántos copió. */
export async function copiarMesAnterior(db: Db, quien: Usuario, mes: string): Promise<number> {
  await exigirAdminGastos(db, quien);
  const antes = await db.consultar<{ categoria_id: string; valor: number }>(
    `select categoria_id, valor from presupuestos p where mes = ? and borrado = 0
       and not exists (select 1 from presupuestos q where q.categoria_id = p.categoria_id and q.mes = ? and q.borrado = 0)`,
    [mesSiguiente(mes, -1), mes]);
  for (const a of antes) await ponerPresupuesto(db, a.categoria_id, mes, a.valor);
  return antes.length;
}

// ---------- Flujo de efectivo ----------

export interface LineaFlujo { actividad: 'OPERACION' | 'INVERSION'; concepto: string; entra: number; sale: number }
export interface Flujo {
  lineas: LineaFlujo[];
  porMedio: Partial<Record<Medio, { entra: number; sale: number }>>;
  entra: number;
  sale: number;
  neto: number;
}

/** Lo que entró y salió de verdad entre dos días (el fiado y lo comprado a crédito no son plata que se movió). */
export async function flujo(db: Db, quien: Usuario, desde: string, hasta: string): Promise<Flujo> {
  await exigirCartera(db, quien);
  if (hasta < desde) throw new Error('La fecha final es antes de la inicial');
  const r = [desde, hasta];
  const enRango = (c: string) => `substr(${c}, 1, 10) between ? and ?`;
  const gastoValido = 'not exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0)';
  const consultas: { actividad: LineaFlujo['actividad']; concepto: string; entra: boolean; sql: string }[] = [
    { actividad: 'OPERACION', concepto: 'Ventas cobradas', entra: true, sql: `select p.medio, sum(p.valor) v from venta_pagos p join ventas x on x.id = p.venta_id
        where p.medio <> 'FIADO' and p.borrado = 0 and ${enRango('x.fecha')}
        and not exists (select 1 from anulaciones a where a.venta_id = x.id and a.borrado = 0) group by p.medio` },
    { actividad: 'OPERACION', concepto: 'Abonos de clientes (fiado)', entra: true, sql: `select medio, sum(valor) v from abonos where borrado = 0 and ${enRango('fecha')} group by medio` },
    { actividad: 'OPERACION', concepto: 'Compras de contado', entra: false, sql: `select coalesce(medio, 'EFECTIVO') medio, sum(total) v from compras where forma = 'CONTADO' and borrado = 0 and anulada is null and ${enRango('fecha')} group by coalesce(medio, 'EFECTIVO')` },
    { actividad: 'OPERACION', concepto: 'Pagos a compras a crédito', entra: false, sql: `select medio, sum(valor) v from pagos where tipo = 'COMPRA' and borrado = 0 and ${enRango('fecha')} group by medio` },
    { actividad: 'OPERACION', concepto: 'Gastos de contado', entra: false, sql: `select g.medio, sum(g.valor) v from gastos g join gasto_categorias c on c.id = g.categoria_id
        where g.forma = 'CONTADO' and c.inversion = 0 and g.borrado = 0 and ${gastoValido} and ${enRango('g.fecha')} group by g.medio` },
    { actividad: 'OPERACION', concepto: 'Pagos a gastos a crédito', entra: false, sql: `select x.medio, sum(x.valor) v from pagos x join gastos g on g.id = x.documento_id
        join gasto_categorias c on c.id = g.categoria_id where x.tipo = 'GASTO' and c.inversion = 0 and x.borrado = 0 and ${enRango('x.fecha')} group by x.medio` },
    { actividad: 'INVERSION', concepto: 'Compra de equipos y muebles', entra: false, sql: `select m medio, sum(v) v from (
        select g.medio m, g.valor v, g.fecha f from gastos g join gasto_categorias c on c.id = g.categoria_id
          where g.forma = 'CONTADO' and c.inversion = 1 and g.borrado = 0 and ${gastoValido}
        union all select x.medio, x.valor, x.fecha from pagos x join gastos g on g.id = x.documento_id join gasto_categorias c on c.id = g.categoria_id
          where x.tipo = 'GASTO' and c.inversion = 1 and x.borrado = 0) where ${enRango('f')} group by m` },
  ];
  const f: Flujo = { lineas: [], porMedio: {}, entra: 0, sale: 0, neto: 0 };
  for (const q of consultas) {
    const filas = (await db.consultar<{ medio: Medio; v: number | null }>(q.sql, r)).filter((x) => x.v);
    const total = filas.reduce((s, x) => s + (x.v ?? 0), 0);
    if (total === 0) continue;
    f.lineas.push({ actividad: q.actividad, concepto: q.concepto, entra: q.entra ? total : 0, sale: q.entra ? 0 : total });
    for (const x of filas) {
      const m = (f.porMedio[x.medio] ??= { entra: 0, sale: 0 });
      if (q.entra) m.entra += x.v!; else m.sale += x.v!;
    }
    if (q.entra) f.entra += total; else f.sale += total;
  }
  f.neto = f.entra - f.sale;
  return f;
}
