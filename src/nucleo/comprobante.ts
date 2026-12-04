// Lo que lleva el comprobante de una venta, con el mismo orden del recibo de DomiRuta.
import type { Db } from './db';
import { leerNegocio, type Negocio } from './negocio';
import { nombreMedio } from './ventas';
import { pesos } from './pesos';
import { buscarCliente, movimientosCliente } from './clientes';
import { ahora } from './tiempo';

export interface LineaComprobante {
  nombre: string;
  /** «2» o «0,5 lb». */
  cantidad: string;
  /** «$ 2.500» o «$ 3.000/lb». */
  unitario: string;
  bruto: number;
  descuento: number;
}

export interface DatosComprobante {
  negocio: Negocio;
  numero: string;
  fecha: string;
  atendio: string;
  cliente: string | null;
  lineas: LineaComprobante[];
  total: number;
  pagos: { medio: string; valor: number }[];
  recibidoEfectivo: number;
  vueltas: number;
  items: number;
  productos: number;
  anulada: boolean;
}

const decimal = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const corto = (u: string) => u.toLowerCase();

export async function datosComprobante(db: Db, ventaId: string, nombreTienda: string): Promise<DatosComprobante> {
  const [v] = await db.consultar<{ numero: string; fecha: string; total: number; vueltas: number; atendio: string; cliente: string | null; anulada: number }>(
    `select v.numero, v.fecha, v.total, v.vueltas, coalesce(u.nombre, '') atendio, coalesce(c.nombre, v.cliente) cliente,
       exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0) anulada
     from ventas v left join usuarios u on u.id = v.usuario_id left join clientes c on c.id = v.cliente_id where v.id = ?`, [ventaId]);
  if (!v) throw new Error('Esa venta no existe');
  const ls = await db.consultar<{ nombre: string; unidad: string; cantidad: number; precio_unit: number; descuento: number; total: number }>(
    'select nombre, unidad, cantidad, precio_unit, descuento, total from venta_lineas where venta_id = ? and borrado = 0 order by rowid', [ventaId]);
  const pagos = await db.consultar<{ medio: string; valor: number }>('select medio, valor from venta_pagos where venta_id = ? and borrado = 0 order by rowid', [ventaId]);
  const efectivo = pagos.filter((p) => p.medio === 'EFECTIVO').reduce((s, p) => s + p.valor, 0);
  return {
    negocio: await leerNegocio(db, nombreTienda),
    numero: v.numero, fecha: v.fecha, atendio: v.atendio, cliente: v.cliente || null, total: v.total, vueltas: v.vueltas,
    lineas: ls.map((l) => ({
      nombre: l.nombre,
      cantidad: l.unidad === 'UND' ? decimal(l.cantidad) : `${decimal(l.cantidad)} ${corto(l.unidad)}`,
      unitario: pesos(l.precio_unit) + (l.unidad === 'UND' ? '' : `/${corto(l.unidad)}`),
      bruto: l.total + l.descuento, descuento: l.descuento,
    })),
    pagos: pagos.map((p) => ({ medio: nombreMedio(p.medio), valor: p.valor })),
    recibidoEfectivo: efectivo > 0 && v.vueltas > 0 ? efectivo + v.vueltas : efectivo,
    items: ls.length,
    productos: ls.reduce((s, l) => s + (l.unidad === 'UND' ? Math.max(1, Math.round(l.cantidad)) : 1), 0),
    anulada: v.anulada === 1,
  };
}

/** El mismo comprobante en texto (para WhatsApp cuando no se puede mandar la imagen). */
export function textoComprobante(d: DatosComprobante): string {
  const n = d.negocio;
  const r = [n.nombre, n.nit && `NIT ${n.nit}`, [n.direccion, n.telefono && `Tel. ${n.telefono}`].filter(Boolean).join(' · '), '',
    `RECIBO DE VENTA N.º ${d.numero}`, new Date(d.fecha).toLocaleString('es-CO', { timeZone: 'America/Bogota' }), `Atendió: ${d.atendio}`,
    d.cliente && `Cliente: ${d.cliente}`, '',
    ...d.lineas.flatMap((l) => [`${l.cantidad} x ${l.nombre}  ${pesos(l.bruto)}`, ...(l.descuento ? [`   Descuento  -${pesos(l.descuento)}`] : [])]), '',
    `TOTAL: ${pesos(d.total)}`, ...d.pagos.map((p) => `${p.medio}: ${pesos(p.valor)}`),
    d.vueltas > 0 && `Vueltas: ${pesos(d.vueltas)}`, '', n.gracias, n.pie, 'Este recibo no es una factura electrónica.'];
  return r.filter((x) => x !== false && x !== null && x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- La cuenta de un cliente (lo que debe), para mandarla por WhatsApp ----------

export interface DatosCuenta {
  negocio: Negocio;
  cliente: string;
  fecha: string;
  debe: number;
  /** Los movimientos más nuevos primero, cada uno con lo que quedó debiendo. */
  movimientos: { fecha: string; texto: string; valor: number; sube: boolean; saldo: number }[];
  /** Movimientos más viejos que no caben en la imagen. */
  masViejos: number;
}

/** La cuenta del cliente con sus últimos `n` movimientos. */
export async function datosCuenta(db: Db, clienteId: string, nombreTienda: string, n = 20): Promise<DatosCuenta> {
  const c = await buscarCliente(db, clienteId);
  const movs = await movimientosCliente(db, clienteId);
  return {
    negocio: await leerNegocio(db, nombreTienda),
    cliente: c.nombre,
    fecha: ahora(),
    debe: c.saldo,
    movimientos: movs.slice(0, n).map((m) => ({
      fecha: m.fecha,
      texto: m.tipo === 'FIADO' ? `Fiado · ${m.detalle}` : m.tipo === 'PRESTAMO' ? 'Préstamo' : m.valor < 0 ? 'Corrección de abono' : 'Abono',
      valor: Math.abs(m.valor),
      sube: m.tipo !== 'ABONO' || m.valor < 0,
      saldo: m.saldo,
    })),
    masViejos: Math.max(0, movs.length - n),
  };
}

const fechaTexto = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' });

/** La cuenta en texto. */
export function textoCuenta(d: DatosCuenta): string {
  return [d.negocio.nombre, d.negocio.telefono && `Tel. ${d.negocio.telefono}`, '',
    `CUENTA DE ${d.cliente.toUpperCase()}`, `Al ${fechaTexto(d.fecha)}`, '',
    ...d.movimientos.map((m) => `${fechaTexto(m.fecha)} · ${m.texto}: ${m.sube ? '+' : '-'}${pesos(m.valor)} (queda ${pesos(m.saldo)})`),
    d.masViejos > 0 && `…y ${d.masViejos} movimiento${d.masViejos === 1 ? '' : 's'} más viejo${d.masViejos === 1 ? '' : 's'}`, '',
    d.debe > 0 ? `DEBE HOY: ${pesos(d.debe)}` : 'Está a paz y salvo. ¡Gracias!', d.negocio.gracias]
    .filter((x) => x !== false && x !== null && x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
