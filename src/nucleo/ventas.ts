import type { Db } from './db';
import { Carrito } from './carrito';
import { nuevoId } from './ids';
import { pesos } from './pesos';
import { ahora } from './tiempo';
import { exigirCelularAdmin, guardarAjuste, leerAjuste, tiendaId } from './ajustes';
import { agregarMovimiento, stockDe } from './productos';
import { revisarCupo } from './clientes';
import type { Usuario } from './usuarios';

export type Medio = 'EFECTIVO' | 'NEQUI' | 'DAVIPLATA' | 'BREB' | 'TRANSFERENCIA' | 'BANCOLOMBIA' | 'DEBITO' | 'CREDITO'
  | 'NU' | 'DALE' | 'MERCADOPAGO' | 'FIADO' | 'TARJETA';

/** Medios de pago con los mismos logos de DomiRuta (TARJETA queda solo para ventas viejas). */
export const MEDIOS: { medio: Medio; texto: string; logo: string; visible: boolean }[] = [
  { medio: 'EFECTIVO', texto: 'Efectivo', logo: 'img/pagos/efectivo.png', visible: true },
  { medio: 'NEQUI', texto: 'Nequi', logo: 'img/pagos/nequi.png', visible: true },
  { medio: 'DAVIPLATA', texto: 'Daviplata', logo: 'img/pagos/daviplata.png', visible: true },
  { medio: 'BREB', texto: 'Bre-B', logo: 'img/pagos/breb.png', visible: true },
  { medio: 'TRANSFERENCIA', texto: 'Transferencia', logo: 'img/pagos/transferencia.png', visible: true },
  { medio: 'BANCOLOMBIA', texto: 'Bancolombia', logo: 'img/pagos/bancolombia.png', visible: true },
  { medio: 'DEBITO', texto: 'Débito', logo: 'img/pagos/tarjeta_debito.png', visible: true },
  { medio: 'CREDITO', texto: 'Crédito', logo: 'img/pagos/tarjeta_credito.png', visible: true },
  { medio: 'NU', texto: 'Nu', logo: 'img/pagos/nu.png', visible: true },
  { medio: 'DALE', texto: 'Dale!', logo: 'img/pagos/dale.png', visible: true },
  { medio: 'MERCADOPAGO', texto: 'Mercado Pago', logo: 'img/pagos/mercado_pago.png', visible: true },
  { medio: 'FIADO', texto: 'Fiado', logo: 'img/pagos/fiado.png', visible: true },
  { medio: 'TARJETA', texto: 'Tarjeta', logo: 'img/pagos/tarjeta_debito.png', visible: false },
];

export const MEDIOS_VISIBLES = MEDIOS.filter((m) => m.visible);

export function nombreMedio(m: Medio | string): string {
  return MEDIOS.find((x) => x.medio === m)?.texto ?? m;
}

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

/** El número que tendrá la próxima venta, solo para mostrarlo (no lo gasta). */
export async function numeroQueSigue(db: Db): Promise<string> {
  const celular = (await leerAjuste(db, 'celular')) ?? 'C1';
  return `${celular}-${Number((await leerAjuste(db, 'venta_n')) ?? '0') + 1}`;
}

export async function siguienteNumero(db: Db): Promise<string> {
  const celular = (await leerAjuste(db, 'celular')) ?? 'C1';
  const n = Number((await leerAjuste(db, 'venta_n')) ?? '0') + 1;
  await guardarAjuste(db, 'venta_n', String(n));
  return `${celular}-${n}`;
}

/** Guarda la venta completa (venta, líneas, pagos y salida de inventario) o nada. */
const UNI: Record<string, string> = { UND: '', LB: ' lb', KG: ' kg' };
/** «3», «2,5 lb». */
export const cantidadConUnidad = (n: number, unidad: string) => `${String(Math.round(n * 1000) / 1000).replace('.', ',')}${UNI[unidad] ?? ''}`;

/** El aviso cuando no alcanza: «No queda Aceite» o «Solo quedan 3 de Aceite». */
export function textoNoAlcanza(nombre: string, hay: number, unidad: string): string {
  return hay <= 0 ? `No queda ${nombre}. Si llegó mercancía, regístrela primero.` : `Solo quedan ${cantidadConUnidad(hay, unidad)} de ${nombre}.`;
}

/**
 * Lo que lleva la venta, producto por producto, contra lo que hay. Devuelve el primer producto que no alcanza
 * (o null si todo alcanza). `hayDe` dice cuánto hay de cada producto.
 */
export function primeroQueNoAlcanza(carrito: Carrito, hayDe: (productoId: string) => number | undefined, antes?: Carrito): string | null {
  // con `antes`, solo se mira lo que subió (quitar o bajar siempre se deja, aunque ya se hubiera pasado)
  const tenia = new Map<string, number>();
  for (const l of antes?.lineas ?? []) tenia.set(l.productoId, (tenia.get(l.productoId) ?? 0) + l.cantidad);
  const pide = new Map<string, { cantidad: number; nombre: string; unidad: string }>();
  for (const l of carrito.lineas) {
    const x = pide.get(l.productoId) ?? { cantidad: 0, nombre: l.nombre, unidad: l.unidad };
    x.cantidad = Math.round((x.cantidad + l.cantidad) * 1000) / 1000;
    pide.set(l.productoId, x);
  }
  for (const [id, x] of pide) {
    const hay = hayDe(id);
    if (antes && x.cantidad <= Math.round((tenia.get(id) ?? 0) * 1000) / 1000) continue;
    if (hay !== undefined && x.cantidad > Math.round(hay * 1000) / 1000) return textoNoAlcanza(x.nombre, hay, x.unidad);
  }
  return null;
}

export interface OpcionesCobro {
  /** Id fijo para la venta (un pedido de la familia se vuelve venta con su mismo id: así nunca queda dos veces). */
  id?: string;
  /** Lo que ya se llevaron se registra aunque el inventario diga que no hay (el inventario estaba mal). */
  sinRevisarStock?: boolean;
  /** El cupo ya lo revisó la nube al registrar el pedido. */
  sinRevisarCupo?: boolean;
  /** No vaciar la venta que se está armando en la pantalla (el pedido se registra por debajo). */
  noTocarCarrito?: boolean;
}

export async function cobrar(db: Db, quien: Usuario, turnoId: string, carrito: Carrito, pagos: Pago[],
  clienteId: string | null = null, op: OpcionesCobro = {}): Promise<Venta> {
  if (carrito.vacio()) throw new Error('No hay productos en la venta');
  // se vende en el turno propio; la administradora también puede vender en la caja que tenga abierta otra persona
  // (la venta queda a su nombre, pero la plata se suma a esa caja y así cuadra al cerrar)
  const [turno] = await db.consultar<{ usuario_id: string; cerrado: string | null }>(
    'select usuario_id, cerrado from turnos where id = ? and borrado = 0', [turnoId]);
  if (!turno) throw new Error('Abra el turno para vender');
  if (turno.cerrado) throw new Error('Esa caja ya se cerró. Vuelva a entrar a Vender.');
  if (turno.usuario_id !== quien.id && quien.rol !== 'ADMIN') throw new Error('Solo puede vender en su propia caja');
  const total = carrito.total();
  const vu = vueltas(total, pagos);
  const fiado = pagos.filter((p) => p.medio === 'FIADO').reduce((s, p) => s + p.valor, 0);
  if (fiado > 0 && !clienteId) throw new Error('Escoja a quién se le fía');
  const t = ahora();
  const tienda = await tiendaId(db);
  return db.transaccion(async (db) => {
    // no se vende lo que no hay: se revisa contra el inventario de ahora (pudo venderse lo último en otra venta)
    const hay = new Map<string, number>();
    for (const id of new Set(carrito.lineas.map((l) => l.productoId))) hay.set(id, await stockDe(db, id));
    const falta = op.sinRevisarStock ? null : primeroQueNoAlcanza(carrito, (id) => hay.get(id));
    if (falta) throw new Error(falta);
    if (fiado > 0 && !op.sinRevisarCupo) await revisarCupo(db, clienteId!, fiado);
    const v: Venta = {
      id: op.id ?? nuevoId(), numero: await siguienteNumero(db), turnoId, usuarioId: quien.id, fecha: t, total,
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
    if (!op.noTocarCarrito) await guardarAjuste(db, 'carrito_actual', '[]');
    return v;
  });
}

export async function estaAnulada(db: Db, ventaId: string): Promise<boolean> {
  return (await db.consultar('select 1 from anulaciones where venta_id = ? and borrado = 0', [ventaId])).length > 0;
}

/** Anular no borra la venta: guarda una anulación y devuelve los productos al inventario. */
export async function anularVenta(db: Db, quien: Usuario, ventaId: string, motivo: string, ahoraMs = Date.now()): Promise<void> {
  if (!motivo.trim()) throw new Error('Escriba el motivo');
  const { porQueNoCorregir } = await import('./devoluciones');
  const no = await porQueNoCorregir(db, quien, ventaId, ahoraMs);
  if (no) throw new Error(no);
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
