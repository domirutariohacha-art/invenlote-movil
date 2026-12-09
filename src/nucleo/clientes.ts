// Clientes y fiado: el saldo sale de las ventas fiadas (sin las anuladas) menos los abonos.
import type { Db } from './db';
import { nuevoId } from './ids';
import { pesos } from './pesos';
import { ahora } from './tiempo';
import { esCelularDeTendera, tiendaId } from './ajustes';
import type { Usuario } from './usuarios';
import type { Medio } from './ventas';

export interface Cliente {
  id: string;
  nombre: string;
  documento: string | null;
  celular: string | null;
  cupo: number;
  activo: boolean;
  /** Es de la familia de la dueña (sus compras y retiros se ven aparte en Finanzas). */
  familia?: boolean;
  /** Qué puede escoger desde su celular de familia: pagado ahora, fiado, para la casa. */
  familiaOpciones?: FormaFamilia[];
}

export type FormaFamilia = 'PAGADO' | 'FIADO' | 'CASA';
export const FORMAS_FAMILIA: FormaFamilia[] = ['PAGADO', 'FIADO', 'CASA'];
const leerOpciones = (t: string | null | undefined): FormaFamilia[] =>
  (t ?? 'PAGADO,FIADO,CASA').split(',').filter((x): x is FormaFamilia => (FORMAS_FAMILIA as string[]).includes(x));

export type ClienteConSaldo = Cliente & { saldo: number };

const NO_ANULADA = 'not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)';
const SALDO = `coalesce((select sum(p.valor) from venta_pagos p join ventas v on v.id = p.venta_id
    where v.cliente_id = c.id and p.medio = 'FIADO' and p.borrado = 0 and v.borrado = 0 and ${NO_ANULADA}), 0)
  - coalesce((select sum(b.valor) from abonos b where b.cliente_id = c.id and b.borrado = 0), 0)
  + coalesce((select sum(r.valor) from retiros r where r.persona_id = c.id and r.tipo = 'PRESTAMO' and r.borrado = 0), 0)`;

interface Fila { id: string; nombre: string; documento: string | null; celular: string | null; cupo: number; activo: number; saldo: number; familia?: number | null; familia_opciones?: string | null }
const deFila = (f: Fila): ClienteConSaldo => ({
  id: f.id, nombre: f.nombre, documento: f.documento, celular: f.celular, cupo: f.cupo, activo: f.activo === 1, saldo: f.saldo, familia: f.familia === 1, familiaOpciones: leerOpciones(f.familia_opciones),
});

export async function saldoCliente(db: Db, id: string): Promise<number> {
  const [f] = await db.consultar<{ s: number }>(`select ${SALDO} s from clientes c where c.id = ?`, [id]);
  return f?.s ?? 0;
}

export async function buscarCliente(db: Db, id: string): Promise<ClienteConSaldo> {
  const [f] = await db.consultar<Fila>(`select c.*, ${SALDO} saldo from clientes c where c.id = ? and c.borrado = 0`, [id]);
  if (!f) throw new Error('Ese cliente no existe');
  return deFila(f);
}

/** Los que deben primero (más deuda arriba), luego por nombre. */
export async function listarClientes(db: Db): Promise<ClienteConSaldo[]> {
  return (await db.consultar<Fila>(
    `select c.*, ${SALDO} saldo from clientes c where c.borrado = 0 order by saldo desc, c.nombre collate nocase`)).map(deFila);
}

/** Crea o edita un cliente. El cupo solo lo pone la administradora, y en su celular. */
export async function guardarCliente(db: Db, quien: Usuario, d: Partial<Cliente> & { nombre: string }): Promise<ClienteConSaldo> {
  const nombre = d.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre del cliente');
  const ponerCupo = quien.rol === 'ADMIN' && !(await esCelularDeTendera(db));
  if (ponerCupo && (d.cupo ?? 0) < 0) throw new Error('El cupo no puede ser negativo');
  const t = ahora();
  if (d.id) {
    const viejo = await buscarCliente(db, d.id);
    const cupo = ponerCupo ? Math.round(d.cupo ?? viejo.cupo) : viejo.cupo;
    const familia = ponerCupo ? (d.familia ?? viejo.familia) : viejo.familia; // también lo decide la administradora
    const opciones = (ponerCupo && d.familiaOpciones ? d.familiaOpciones : viejo.familiaOpciones ?? FORMAS_FAMILIA).join(',');
    // el cupo lleva su propia fecha de cambio: así no lo pisa una edición de la tendera hecha después
    await db.ejecutar(
      `update clientes set nombre = ?, documento = ?, celular = ?, cupo = ?, activo = ?, familia = ?, familia_opciones = ?, cambiado = ?, pendiente = 1,
       cupo_cambiado = case when cupo <> ? then ? else cupo_cambiado end where id = ?`,
      [nombre, d.documento?.trim() || null, d.celular?.trim() || null, cupo, (d.activo ?? viejo.activo) ? 1 : 0, familia ? 1 : 0, opciones, t, cupo, t, d.id]);
    return buscarCliente(db, d.id);
  }
  const id = nuevoId();
  await db.ejecutar(
    `insert into clientes (id, tienda_id, creado, cambiado, nombre, documento, celular, cupo, cupo_cambiado, familia, familia_opciones) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, await tiendaId(db), t, t, nombre, d.documento?.trim() || null, d.celular?.trim() || null, ponerCupo ? Math.round(d.cupo ?? 0) : 0,
      ponerCupo ? t : null, ponerCupo && d.familia ? 1 : 0, (ponerCupo && d.familiaOpciones ? d.familiaOpciones : FORMAS_FAMILIA).join(',')]);
  return buscarCliente(db, id);
}

/** Revisa que un fiado nuevo quepa en el cupo del cliente. */
export async function revisarCupo(db: Db, clienteId: string, valor: number): Promise<void> {
  const c = await buscarCliente(db, clienteId);
  if (!c.activo) throw new Error(`${c.nombre} está inactivo`);
  if (c.saldo + valor > c.cupo) {
    throw new Error(`Pasa el cupo: debe ${pesos(c.saldo)} y el cupo es ${pesos(c.cupo)}`);
  }
}

/** Abono del cliente. Valor negativo = corrección de un abono mal hecho (solo la administradora). */
export async function abonar(db: Db, quien: Usuario, turnoId: string | null, clienteId: string, valor: number,
  medio: Exclude<Medio, 'FIADO'>, nota?: string, deLaCaja = false): Promise<void> {
  valor = Math.round(valor);
  if (valor === 0) throw new Error('Escriba el valor del abono');
  if (valor < 0) {
    if (quien.rol !== 'ADMIN' || (await esCelularDeTendera(db))) throw new Error('Solo la administradora corrige abonos');
    if (!nota?.trim()) throw new Error('Escriba por qué se corrige');
    const [{ abonado }] = await db.consultar<{ abonado: number }>(
      'select coalesce(sum(valor), 0) abonado from abonos where cliente_id = ? and borrado = 0', [clienteId]);
    if (-valor > abonado) throw new Error(`Solo se han abonado ${pesos(abonado)}; no corrija más de eso`);
    turnoId = null; // la corrección no es plata que entra ni sale de la caja de hoy
  } else {
    // la familia no se paga con la misma plata de la tienda: eso no es pagar, solo le da la vuelta a la plata
    if (deLaCaja) throw new Error('Pagar con plata de la caja de la tienda no es pagar: la deuda se borra pero la tienda queda igual. Pague con plata de otro lado.');
    const saldo = await saldoCliente(db, clienteId);
    if (valor > saldo) throw new Error(`Debe ${pesos(saldo)}; no abone más de eso`);
    if (medio === 'EFECTIVO' && !turnoId) throw new Error('Abra su turno para recibir plata en efectivo');
  }
  const t = ahora();
  await db.ejecutar(
    `insert into abonos (id, tienda_id, creado, cambiado, cliente_id, valor, medio, turno_id, usuario_id, nota, fecha)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [nuevoId(), await tiendaId(db), t, t, clienteId, valor, medio, turnoId, quien.id, nota?.trim() || null, t]);
}

export interface MovimientoCliente {
  tipo: 'FIADO' | 'ABONO' | 'PRESTAMO';
  fecha: string;
  valor: number;
  detalle: string;
  /** Lo que quedó debiendo después de este movimiento (como un extracto del banco). */
  saldo: number;
}

/** Fiados, préstamos y abonos, el más nuevo primero, cada uno con lo que quedó debiendo. */
export async function movimientosCliente(db: Db, clienteId: string): Promise<MovimientoCliente[]> {
  const filas = await db.consultar<Omit<MovimientoCliente, 'saldo'>>(
    `select 'FIADO' tipo, v.fecha, p.valor, 'Venta ' || v.numero detalle, v.rowid r, 0 orden from venta_pagos p join ventas v on v.id = p.venta_id
       where v.cliente_id = ? and p.medio = 'FIADO' and p.borrado = 0 and ${NO_ANULADA}
     union all
     select 'ABONO', b.fecha, b.valor, coalesce(b.nota, b.medio), b.rowid, 1 from abonos b where b.cliente_id = ? and b.borrado = 0
     union all
     select 'PRESTAMO', r.fecha, r.valor, 'Plata de la caja: ' || r.motivo, r.rowid, 0 from retiros r where r.persona_id = ? and r.tipo = 'PRESTAMO' and r.borrado = 0
     order by 2 desc, 6 desc, 5 desc`, [clienteId, clienteId, clienteId]);
  // se suma del más viejo al más nuevo: el fiado y el préstamo suben la deuda, el abono la baja (la corrección es un abono negativo)
  let saldo = 0;
  const conSaldo: MovimientoCliente[] = new Array(filas.length);
  for (let i = filas.length - 1; i >= 0; i--) {
    const m = filas[i];
    saldo += m.tipo === 'ABONO' ? -m.valor : m.valor;
    conSaldo[i] = { tipo: m.tipo, fecha: m.fecha, valor: m.valor, detalle: m.detalle, saldo };
  }
  return conSaldo;
}

// ---------- Lo que compra cada cliente (de contado o fiado) ----------

export interface ResumenCliente {
  comprado: number;
  compradoMes: number;
  /** Cuántas veces ha comprado. */
  visitas: number;
  ultima: string | null;
  saldo: number;
  /** Lo que más lleva, por plata. */
  masCompra: { nombre: string; cantidad: number; total: number }[];
}

export async function resumenCliente(db: Db, clienteId: string, mes: string): Promise<ResumenCliente> {
  const [r] = await db.consultar<{ comprado: number; mes: number; visitas: number; ultima: string | null }>(
    `select coalesce(sum(v.total), 0) comprado, coalesce(sum(case when substr(v.fecha, 1, 7) = ? then v.total end), 0) mes,
       count(*) visitas, max(v.fecha) ultima
     from ventas v where v.cliente_id = ? and v.borrado = 0 and ${NO_ANULADA}`, [mes, clienteId]);
  const masCompra = await db.consultar<{ nombre: string; cantidad: number; total: number }>(
    `select max(l.nombre) nombre, sum(l.cantidad) cantidad, sum(l.total) total from venta_lineas l join ventas v on v.id = l.venta_id
     where v.cliente_id = ? and l.borrado = 0 and v.borrado = 0 and ${NO_ANULADA} group by l.producto_id order by total desc limit 5`, [clienteId]);
  return { comprado: r.comprado, compradoMes: r.mes, visitas: r.visitas, ultima: r.ultima, saldo: await saldoCliente(db, clienteId),
    masCompra: masCompra.map((m) => ({ ...m, cantidad: Math.round(m.cantidad * 1000) / 1000 })) };
}

export interface CompraCliente {
  id: string; numero: string; fecha: string; total: number; fiado: number; anulada: boolean;
  productos: string;
}

/** Cada compra del cliente con lo que llevó, la más nueva primero. */
export async function comprasCliente(db: Db, clienteId: string, limite = 50): Promise<CompraCliente[]> {
  const f = await db.consultar<Omit<CompraCliente, 'anulada'> & { anulada: number }>(
    `select v.id, v.numero, v.fecha, v.total,
       coalesce((select sum(p.valor) from venta_pagos p where p.venta_id = v.id and p.medio = 'FIADO' and p.borrado = 0), 0) fiado,
       exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0) anulada,
       coalesce((select group_concat(x, char(31)) from (select l.nombre || char(30) || l.cantidad x
         from venta_lineas l where l.venta_id = v.id and l.borrado = 0 order by l.rowid)), '') productos
     from ventas v where v.cliente_id = ? and v.borrado = 0 order by v.fecha desc, v.rowid desc limit ?`, [clienteId, limite]);
  const cant = (n: string) => String(Math.round(Number(n) * 1000) / 1000).replace('.', ',');
  return f.map((x) => ({ ...x, anulada: x.anulada === 1,
    productos: x.productos ? x.productos.split('\x1f').map((p) => { const [n, q] = p.split('\x1e'); return `${n} x${cant(q)}`; }).join(', ') : '' }));
}

/** Clientes con lo que han comprado, para ordenarlos por los que más compran. */
export async function clientesQueMasCompran(db: Db): Promise<(ClienteConSaldo & { comprado: number; visitas: number })[]> {
  const f = await db.consultar<Fila & { comprado: number; visitas: number }>(
    `select c.*, ${SALDO} saldo,
       coalesce((select sum(v.total) from ventas v where v.cliente_id = c.id and v.borrado = 0 and ${NO_ANULADA}), 0) comprado,
       (select count(*) from ventas v where v.cliente_id = c.id and v.borrado = 0 and ${NO_ANULADA}) visitas
     from clientes c where c.borrado = 0 order by comprado desc, c.nombre collate nocase`);
  return f.map((x) => ({ ...deFila(x), comprado: x.comprado, visitas: x.visitas }));
}
