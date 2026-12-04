// Gastos de la tienda (arriendo, servicios, bolsas...), como BaseGastos de DomiRuta.
// Nada se borra: un gasto se anula con motivo y deja de contar.
import type { Db } from './db';
import { nuevoId } from './ids';
import { Permiso, exigir } from './permisos';
import { ahora, dia } from './tiempo';
import { diaEnMes, diasEntre, mesSiguiente, nombreMes, sumarDias } from './fechas';
import { exigirCelularAdmin, tiendaId } from './ajustes';
import { MonticuloMin } from './estructuras/MonticuloMin';
import type { Medio } from './ventas';
import type { Usuario } from './usuarios';

export const PLAZO = 30; // días de plazo de un gasto a crédito si no se dice otra cosa

export interface CategoriaGasto { id: string; nombre: string; inversion: boolean; activo: boolean }

const exigirGastos = (u: Usuario) => exigir(u, Permiso.REGISTRAR_GASTOS, 'No tiene permiso para registrar gastos');
/** Categorías y gastos fijos los arma la administradora en su celular (la tendera solo anota y paga). */
async function exigirAdminGastos(db: Db, u: Usuario, que: string) {
  if (u.rol !== 'ADMIN') throw new Error(`Solo un administrador puede ${que}`);
  await exigirCelularAdmin(db);
}

export async function guardarCategoriaGasto(db: Db, quien: Usuario, c: { id?: string; nombre: string; inversion?: boolean; activo?: boolean }): Promise<CategoriaGasto> {
  await exigirAdminGastos(db, quien, 'cambiar las categorías de gastos');
  const nombre = c.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre de la categoría');
  const [rep] = await db.consultar<{ nombre: string }>(
    'select nombre from gasto_categorias where lower(trim(nombre)) = lower(?) and borrado = 0 and id <> ?', [nombre, c.id ?? '']);
  if (rep) throw new Error(`Ya existe la categoría «${rep.nombre}»`);
  const t = ahora();
  const id = c.id ?? nuevoId();
  if (c.id) {
    await db.ejecutar('update gasto_categorias set nombre = ?, inversion = ?, activo = ?, cambiado = ?, pendiente = 1 where id = ?',
      [nombre, c.inversion ? 1 : 0, (c.activo ?? true) ? 1 : 0, t, id]);
  } else {
    await db.ejecutar('insert into gasto_categorias (id, tienda_id, creado, cambiado, nombre, inversion) values (?, ?, ?, ?, ?, ?)',
      [id, await tiendaId(db), t, t, nombre, c.inversion ? 1 : 0]);
  }
  return { id, nombre, inversion: !!c.inversion, activo: c.activo ?? true };
}

export async function listarCategoriasGasto(db: Db): Promise<CategoriaGasto[]> {
  const f = await db.consultar<{ id: string; nombre: string; inversion: number; activo: number }>(
    'select id, nombre, inversion, activo from gasto_categorias where borrado = 0 order by nombre collate nocase');
  return f.map((x) => ({ id: x.id, nombre: x.nombre, inversion: x.inversion === 1, activo: x.activo === 1 }));
}

export type FormaGasto = 'CONTADO' | 'CREDITO';

export interface NuevoGasto {
  categoriaId: string;
  descripcion: string;
  valor: number;
  medio: Medio;
  forma: FormaGasto;
  /** A crédito: hasta cuándo hay plazo ('AAAA-MM-DD'); si no, 30 días. */
  vence?: string | null;
  proveedorId?: string | null;
  /** De contado en efectivo: el turno de cuya caja sale la plata (null = no sale de la caja). */
  turnoId?: string | null;
  fijoId?: string | null;
  /** Pago de un fijo: el mes que paga ('AAAA-MM'). */
  periodo?: string | null;
  fecha?: string;
}

export interface Gasto {
  id: string; categoriaId: string; descripcion: string; valor: number; medio: Medio; forma: FormaGasto; vence: string | null; fecha: string;
}

export async function registrarGasto(db: Db, quien: Usuario, g: NuevoGasto): Promise<Gasto> {
  exigirGastos(quien);
  const descripcion = g.descripcion.trim();
  if (!descripcion) throw new Error('Escriba en qué se gastó');
  const valor = Math.round(g.valor);
  if (!(valor > 0)) throw new Error('El valor debe ser mayor que cero');
  const [cat] = await db.consultar('select 1 from gasto_categorias where id = ? and borrado = 0', [g.categoriaId]);
  if (!cat) throw new Error('Escoja la categoría');
  const t = g.fecha ?? ahora();
  const credito = g.forma === 'CREDITO';
  const vence = credito ? (g.vence || sumarDias(dia(t), PLAZO)) : null;
  // solo el efectivo de contado sale de la caja del turno
  const turno = !credito && g.medio === 'EFECTIVO' ? (g.turnoId ?? null) : null;
  const id = nuevoId();
  await db.ejecutar(
    `insert into gastos (id, tienda_id, creado, cambiado, categoria_id, proveedor_id, descripcion, valor, medio, forma, vence, fecha,
     turno_id, usuario_id, fijo_id, periodo) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, await tiendaId(db), ahora(), ahora(), g.categoriaId, g.proveedorId ?? null, descripcion, valor, g.medio, g.forma, vence, t,
      turno, quien.id, g.fijoId ?? null, g.fijoId ? (g.periodo ?? dia(t).slice(0, 7)) : null]);
  return { id, categoriaId: g.categoriaId, descripcion, valor, medio: g.medio, forma: g.forma, vence, fecha: t };
}

export interface GastoEnLista extends Gasto { categoria: string; anulado: boolean; pagado: number; usuario: string }

export async function listarGastos(db: Db, quien: Usuario, desde: string, hasta: string): Promise<GastoEnLista[]> {
  exigirGastos(quien);
  const f = await db.consultar<{ id: string; categoria_id: string; descripcion: string; valor: number; medio: Medio; forma: FormaGasto;
    vence: string | null; fecha: string; categoria: string; anulado: number; pagado: number; usuario: string }>(
    `select g.*, coalesce(c.nombre, '') categoria, coalesce(u.nombre, '') usuario,
       exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0) anulado,
       coalesce((select sum(p.valor) from pagos p where p.tipo = 'GASTO' and p.documento_id = g.id and p.borrado = 0), 0) pagado
     from gastos g left join gasto_categorias c on c.id = g.categoria_id left join usuarios u on u.id = g.usuario_id
     where g.borrado = 0 and substr(g.fecha, 1, 10) between ? and ? order by g.fecha desc, g.rowid desc`, [desde, hasta]);
  return f.map((x) => ({ id: x.id, categoriaId: x.categoria_id, descripcion: x.descripcion, valor: x.valor, medio: x.medio, forma: x.forma,
    vence: x.vence, fecha: x.fecha, categoria: x.categoria, anulado: x.anulado === 1, pagado: x.pagado, usuario: x.usuario }));
}

export async function anularGasto(db: Db, quien: Usuario, id: string, motivo: string): Promise<void> {
  if (!motivo.trim()) throw new Error('Escriba el motivo');
  if (quien.rol !== 'ADMIN') throw new Error('Solo un administrador puede anular gastos');
  await exigirCelularAdmin(db);
  if ((await db.consultar('select 1 from gasto_anulaciones where gasto_id = ? and borrado = 0', [id])).length) throw new Error('Ese gasto ya está anulado');
  if ((await db.consultar("select 1 from pagos where tipo = 'GASTO' and documento_id = ? and borrado = 0", [id])).length) {
    throw new Error('Ese gasto ya tiene pagos; no se puede anular');
  }
  const t = ahora();
  await db.ejecutar('insert into gasto_anulaciones (id, tienda_id, creado, cambiado, gasto_id, usuario_id, motivo, fecha) values (?, ?, ?, ?, ?, ?, ?, ?)',
    [nuevoId(), await tiendaId(db), t, t, id, quien.id, motivo.trim(), t]);
}

// ---------- Gastos fijos (arriendo, servicios que se pagan cada mes) ----------

export interface Fijo { id: string; nombre: string; categoriaId: string; valor: number; medio: Medio; dia: number; activo: boolean }
export interface FijoConFecha extends Fijo {
  /** La próxima vez que toca pagarlo. */
  proximo: string;
  /** Mes que toca pagar ('AAAA-MM'). */
  periodo: string;
  /** Días que faltan (negativo = vencido). */
  diasPara: number;
  /** true = no debe nada (ni del mes pasado ni de este). */
  pagadoEsteMes: boolean;
}

export async function guardarFijo(db: Db, quien: Usuario, f: Partial<Fijo> & { nombre: string; categoriaId: string; valor: number; dia: number; medio: Medio }): Promise<Fijo> {
  await exigirAdminGastos(db, quien, 'cambiar los gastos fijos');
  if (!f.nombre.trim()) throw new Error('Escriba el nombre del gasto fijo');
  if (!(f.valor > 0)) throw new Error('El valor debe ser mayor que cero');
  if (!(f.dia >= 1 && f.dia <= 31)) throw new Error('El día debe ser de 1 a 31');
  const t = ahora();
  const id = f.id ?? nuevoId();
  const x: Fijo = { id, nombre: f.nombre.trim(), categoriaId: f.categoriaId, valor: Math.round(f.valor), medio: f.medio, dia: Math.round(f.dia), activo: f.activo ?? true };
  if (f.id) {
    await db.ejecutar('update gastos_fijos set nombre = ?, categoria_id = ?, valor = ?, medio = ?, dia = ?, activo = ?, cambiado = ?, pendiente = 1 where id = ?',
      [x.nombre, x.categoriaId, x.valor, x.medio, x.dia, x.activo ? 1 : 0, t, id]);
  } else {
    await db.ejecutar('insert into gastos_fijos (id, tienda_id, creado, cambiado, nombre, categoria_id, valor, medio, dia) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, await tiendaId(db), t, t, x.nombre, x.categoriaId, x.valor, x.medio, x.dia]);
  }
  return x;
}

/**
 * Los fijos activos con el mes que toca pagar, el más cercano primero (ordenados con el montículo).
 * Si el mes pasado quedó sin pagar, sale ese primero (vencido); si ya está al día, sale el del mes siguiente.
 */
export async function listarFijos(db: Db, hoy: string): Promise<FijoConFecha[]> {
  const mes = hoy.slice(0, 7);
  const f = await db.consultar<{ id: string; nombre: string; categoria_id: string; valor: number; medio: Medio; dia: number; creado: string; pagados: string | null }>(
    `select f.*, (select group_concat(distinct coalesce(g.periodo, substr(g.fecha, 1, 7))) from gastos g where g.fijo_id = f.id and g.borrado = 0
       and not exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0)) pagados
     from gastos_fijos f where f.borrado = 0 and f.activo = 1`);
  const conFecha = f.map((x) => {
    const pagados = new Set((x.pagados ?? '').split(',').filter(Boolean));
    // desde qué mes cuenta: si se creó después del día de pago, empieza el mes siguiente
    const creado = dia(x.creado);
    const inicio = Number(creado.slice(8, 10)) > x.dia ? mesSiguiente(creado.slice(0, 7)) : creado.slice(0, 7);
    const debe = [mesSiguiente(mes, -1), mes].find((m) => m >= inicio && !pagados.has(m));
    let periodo = debe ?? mesSiguiente(mes);
    while (!debe && pagados.has(periodo)) periodo = mesSiguiente(periodo); // pagado por adelantado
    if (periodo < inicio) periodo = inicio;
    const proximo = diaEnMes(periodo, x.dia);
    return { id: x.id, nombre: x.nombre, categoriaId: x.categoria_id, valor: x.valor, medio: x.medio, dia: x.dia, activo: true,
      proximo, periodo, diasPara: diasEntre(hoy, proximo), pagadoEsteMes: !debe };
  });
  return MonticuloMin.ordenar(conFecha, (a, b) => a.proximo.localeCompare(b.proximo));
}

/** Los que se deben (mes pasado o este) y vencen en los próximos días o ya vencieron. */
export async function fijosPorVencer(db: Db, hoy: string, dias = 5): Promise<FijoConFecha[]> {
  return (await listarFijos(db, hoy)).filter((f) => !f.pagadoEsteMes && f.diasPara <= dias);
}

/** Paga el mes que toca de un gasto fijo (el vencido primero). */
export async function pagarFijo(db: Db, quien: Usuario, fijoId: string, turnoId: string | null, fecha?: string): Promise<Gasto> {
  exigirGastos(quien);
  return db.transaccion(async (db) => {
    const f = (await listarFijos(db, dia(fecha ?? ahora()))).find((x) => x.id === fijoId);
    if (!f) throw new Error('Ese gasto fijo ya no existe o está pausado');
    return registrarGasto(db, quien, { categoriaId: f.categoriaId, descripcion: `${f.nombre} (${nombreMes(f.periodo).split(' ')[0]})`, valor: f.valor,
      medio: f.medio, forma: 'CONTADO', turnoId, fijoId, periodo: f.periodo, fecha });
  });
}
