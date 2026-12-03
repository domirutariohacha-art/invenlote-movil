import type { Db } from './db';
import { Carrito } from './carrito';
import { nuevoId } from './ids';
import { pesos } from './pesos';
import { ahora } from './tiempo';
import { exigirCelularAdmin, guardarAjuste, leerAjuste, tiendaId } from './ajustes';
import { agregarMovimiento } from './productos';
import { revisarCupo } from './clientes';
import type { Usuario } from './usuarios';

export type Medio = 'EFECTIVO' | 'NEQUI' | 'DAVIPLATA' | 'BREB' | 'TRANSFERENCIA' | 'TARJETA' | 'FIADO';

export const MEDIOS: { medio: Medio; texto: string }[] = [
  { medio: 'EFECTIVO', texto: 'Efectivo' },
  { medio: 'NEQUI', texto: 'Nequi' },
  { medio: 'DAVIPLATA', texto: 'Daviplata' },
  { medio: 'BREB', texto: 'Bre-B' },
  { medio: 'TRANSFERENCIA', texto: 'Transferencia' },
  { medio: 'TARJETA', texto: 'Tarjeta' },
  { medio: 'FIADO', texto: 'Fiado' },
];

export interface Pago {
  medio: Medio;
  valor: number;
}

export interface Venta {
  id: string;
  numero: string;
  turnoId: string;
  usuarioId: string;
  fecha: string;
  total: number;
  recibido: number;
  vueltas: number;
}

/** Vueltas que se dan en efectivo. Solo el efectivo puede pasarse del total. */
export function vueltas(total: number, pagos: Pago[]): number {
  const otros = pagos.filter((p) => p.medio !== 'EFECTIVO').reduce((s, p) => s + p.valor, 0);
  const efectivo = pagos.filter((p) => p.medio === 'EFECTIVO').reduce((s, p) => s + p.valor, 0);
  if (otros > total) throw new Error('Por Nequi, Daviplata o tarjeta no se pueden dar vueltas');
  const falta = total - otros - efectivo;
  if (falta > 0) throw new Error(`Falta plata: faltan ${pesos(falta)}`);
  return -falta;
}

async function siguienteNumero(db: Db): Promise<string> {
  const celular = (await leerAjuste(db, 'celular')) ?? 'C1';
  const n = Number((await leerAjuste(db, 'venta_n')) ?? '0') + 1;
  await guardarAjuste(db, 'venta_n', String(n));
  return `${celular}-${n}`;
}

/** Guarda la venta completa (venta, líneas, pagos y salida de inventario) o nada. */
export async function cobrar(db: Db, quien: Usuario, turnoId: string, carrito: Carrito, pagos: Pago[],
  clienteId: string | null = null): Promise<Venta> {
  if (carrito.vacio()) throw new Error('No hay productos en la venta');
  const [turno] = await db.consultar('select 1 from turnos where id = ? and usuario_id = ? and cerrado is null', [turnoId, quien.id]);
  if (!turno) throw new Error('Abra el turno para vender');
  const total = carrito.total();
  const vu = vueltas(total, pagos);
  const fiado = pagos.filter((p) => p.medio === 'FIADO').reduce((s, p) => s + p.valor, 0);
  if (fiado > 0 && !clienteId) throw new Error('Escoja a quién se le fía');
  const t = ahora();
  const tienda = await tiendaId(db);
  return db.transaccion(async (db) => {
    if (fiado > 0) await revisarCupo(db, clienteId!, fiado);
    const v: Venta = {
      id: nuevoId(), numero: await siguienteNumero(db), turnoId, usuarioId: quien.id, fecha: t, total,
      recibido: pagos.reduce((s, p) => s + p.valor, 0), vueltas: vu,
    };
    const descuento = carrito.lineas.reduce((s, l) => s + l.descuento, 0);
    await db.ejecutar(
      `insert into ventas (id, tienda_id, creado, cambiado, numero, turno_id, usuario_id, fecha, total, descuento, recibido, vueltas, cliente_id)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [v.id, tienda, t, t, v.numero, turnoId, quien.id, t, total, descuento, v.recibido, vu, clienteId]);
    for (const l of carrito.lineas) {
      const [p] = await db.consultar<{ costo: number | null }>('select costo from productos where id = ?', [l.productoId]);
      await db.ejecutar(
        `insert into venta_lineas (id, tienda_id, creado, cambiado, venta_id, producto_id, nombre, unidad, cantidad,
         precio_unit, descuento, total, costo_unit) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [nuevoId(), tienda, t, t, v.id, l.productoId, l.nombre, l.unidad, l.cantidad, l.precioUnit, l.descuento, l.total, p?.costo ?? null]);
      await agregarMovimiento(db, { tipo: 'VENTA', productoId: l.productoId, cantidad: -l.cantidad, costoUnit: p?.costo ?? null,
        ventaId: v.id, usuarioId: quien.id });
    }
    // el efectivo se guarda sin las vueltas: lo que de verdad quedó en la caja
    const netos = pagos.map((p) => (p.medio === 'EFECTIVO' ? { ...p } : p));
    let porDevolver = vu;
    for (const p of netos) if (p.medio === 'EFECTIVO' && porDevolver > 0) {
      const d = Math.min(p.valor, porDevolver);
      p.valor -= d;
      porDevolver -= d;
    }
    for (const p of netos.filter((x) => x.valor > 0)) {
      await db.ejecutar('insert into venta_pagos (id, tienda_id, creado, cambiado, venta_id, medio, valor) values (?, ?, ?, ?, ?, ?, ?)',
        [nuevoId(), tienda, t, t, v.id, p.medio, p.valor]);
    }
    await guardarAjuste(db, 'carrito_actual', '[]');
    return v;
  });
}

export async function estaAnulada(db: Db, ventaId: string): Promise<boolean> {
  return (await db.consultar('select 1 from anulaciones where venta_id = ? and borrado = 0', [ventaId])).length > 0;
}

/** Anular no borra la venta: guarda una anulación y devuelve los productos al inventario. */
export async function anularVenta(db: Db, quien: Usuario, ventaId: string, motivo: string): Promise<void> {
  if (!motivo.trim()) throw new Error('Escriba el motivo');
  if (quien.rol !== 'ADMIN') throw new Error('Solo un administrador puede anular ventas');
  await exigirCelularAdmin(db);
  const [v] = await db.consultar('select 1 from ventas where id = ?', [ventaId]);
  if (!v) throw new Error('Esa venta no existe');
  if (await estaAnulada(db, ventaId)) throw new Error('Esa venta ya está anulada');
  const t = ahora();
  await db.transaccion(async (db) => {
    await db.ejecutar(
      'insert into anulaciones (id, tienda_id, creado, cambiado, venta_id, usuario_id, motivo, fecha) values (?, ?, ?, ?, ?, ?, ?, ?)',
      [nuevoId(), await tiendaId(db), t, t, ventaId, quien.id, motivo.trim(), t]);
    const lineas = await db.consultar<{ producto_id: string; cantidad: number; costo_unit: number | null }>(
      'select producto_id, cantidad, costo_unit from venta_lineas where venta_id = ?', [ventaId]);
    for (const l of lineas) {
      await agregarMovimiento(db, { tipo: 'ANULACION', productoId: l.producto_id, cantidad: l.cantidad, costoUnit: l.costo_unit,
        ventaId, usuarioId: quien.id, motivo: motivo.trim() });
    }
  });
}

export async function guardarCarritoActual(db: Db, c: Carrito): Promise<void> {
  await guardarAjuste(db, 'carrito_actual', c.aJson());
}

export async function leerCarritoActual(db: Db): Promise<Carrito> {
  const s = await leerAjuste(db, 'carrito_actual');
  return s ? Carrito.deJson(s) : new Carrito();
}

export async function guardarEnEspera(db: Db, c: Carrito, nombre: string): Promise<string> {
  if (c.vacio()) throw new Error('No hay productos en la venta');
  const id = nuevoId();
  await db.ejecutar('insert into en_espera (id, nombre, carrito, creado) values (?, ?, ?, ?)',
    [id, nombre.trim() || 'Venta en espera', c.aJson(), ahora()]);
  return id;
}

export async function listarEnEspera(db: Db): Promise<{ id: string; nombre: string; creado: string }[]> {
  return db.consultar('select id, nombre, creado from en_espera order by creado');
}

/** Saca una venta de la espera y la deja como la venta actual (las dos cosas juntas, para no perderla). */
export async function retomar(db: Db, id: string): Promise<Carrito> {
  return db.transaccion(async (db) => {
    const [f] = await db.consultar<{ carrito: string }>('select carrito from en_espera where id = ?', [id]);
    if (!f) throw new Error('Esa venta en espera ya no está');
    await guardarAjuste(db, 'carrito_actual', f.carrito);
    await db.ejecutar('delete from en_espera where id = ?', [id]);
    return Carrito.deJson(f.carrito);
  });
}
