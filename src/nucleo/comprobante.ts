// Lo que lleva el comprobante de una venta, con el mismo orden del recibo de DomiRuta.
import type { Db } from './db';
import { leerNegocio, type Negocio } from './negocio';
import { nombreMedio } from './ventas';
import { pesos } from './pesos';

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
