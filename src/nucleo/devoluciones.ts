// Corregir lo que ya se cobró: anular la venta completa o devolver una parte.
// Una devolución no borra nada: queda como una venta «DEVOLUCION» con valores negativos en la caja abierta
// (así la plata devuelta sale de la caja de hoy y cuadra al cerrar), apunta a la venta original y devuelve
// los productos al inventario (o, si vinieron dañados, los saca como pérdida).
import type { Db } from './db';
import type { Usuario } from './usuarios';
import type { Medio } from './ventas';
import { estaAnulada, siguienteNumero } from './ventas';
import { agregarMovimiento } from './productos';
import { esCelularDeTendera, tiendaId } from './ajustes';
import { nuevoId } from './ids';
import { ahora } from './tiempo';

/** La tendera corrige sus propios errores hasta 30 minutos después, mientras su turno siga abierto. */
export const MINUTOS_PARA_CORREGIR = 30;

interface VentaBase { id: string; usuario_id: string; turno_id: string; fecha: string; cliente_id: string | null; tipo: string | null; cerrado: string | null; dueno_turno: string }

async function venta(db: Db, id: string): Promise<VentaBase> {
  const [v] = await db.consultar<VentaBase>(
    `select v.id, v.usuario_id, v.turno_id, v.fecha, v.cliente_id, v.tipo, t.cerrado, t.usuario_id dueno_turno
     from ventas v left join turnos t on t.id = v.turno_id where v.id = ? and v.borrado = 0`, [id]);
  if (!v) throw new Error('Esa venta no existe');
  return v;
}

/** null si quien puede anular o devolver esa venta; si no, el porqué (para mostrarlo tal cual). */
export async function porQueNoCorregir(db: Db, quien: Usuario, ventaId: string, ahoraMs = Date.now()): Promise<string | null> {
  const v = await venta(db, ventaId);
  if (v.tipo === 'DEVOLUCION') return 'Una devolución no se corrige';
  if (v.tipo === 'CONTEO') return 'Lo vendido por conteo se corrige con otro conteo';
  if (await estaAnulada(db, ventaId)) return 'Esa venta ya está anulada';
  if (quien.rol === 'ADMIN') {
    return (await esCelularDeTendera(db)) ? 'Esto solo se puede hacer en el celular de la administradora' : null;
  }
  if (v.usuario_id !== quien.id || v.dueno_turno !== quien.id) return 'Solo puede corregir sus propias ventas. Pídaselo a la administradora.';
  if (v.cerrado) return 'Esa venta es de un turno ya cerrado. Pídaselo a la administradora.';
  if (ahoraMs - Date.parse(v.fecha) > MINUTOS_PARA_CORREGIR * 60_000) {
    return `Ya pasaron más de ${MINUTOS_PARA_CORREGIR} minutos. Pídaselo a la administradora.`;
  }
  return null;
}

export interface LineaDevolver { productoId: string; nombre: string; vendido: number; devuelto: number; precioNeto: number; unidad: string }

/** Lo que se vendió en esa venta y lo que ya se devolvió antes, por producto (con el precio que de verdad se cobró). */
export async function paraDevolver(db: Db, ventaId: string): Promise<{ lineas: LineaDevolver[]; fiado: number; fiadoDevuelto: number; clienteId: string | null }> {
  const v = await venta(db, ventaId);
  const vendidas = await db.consultar<{ producto_id: string; nombre: string; unidad: string; cantidad: number; total: number }>(
    `select producto_id, max(nombre) nombre, max(unidad) unidad, sum(cantidad) cantidad, sum(total) total
     from venta_lineas where venta_id = ? and borrado = 0 group by producto_id`, [ventaId]);
  const antes = await db.consultar<{ producto_id: string; cantidad: number }>(
    `select l.producto_id, -sum(l.cantidad) cantidad from venta_lineas l join ventas d on d.id = l.venta_id
     where d.devuelve_venta_id = ? and d.borrado = 0 and l.borrado = 0
       and not exists (select 1 from anulaciones a where a.venta_id = d.id and a.borrado = 0) group by l.producto_id`, [ventaId]);
  const [pf] = await db.consultar<{ f: number }>("select coalesce(sum(valor), 0) f from venta_pagos where venta_id = ? and medio = 'FIADO' and borrado = 0", [ventaId]);
  const [pd] = await db.consultar<{ f: number }>(
    `select coalesce(-sum(p.valor), 0) f from venta_pagos p join ventas d on d.id = p.venta_id
     where d.devuelve_venta_id = ? and p.medio = 'FIADO' and p.borrado = 0 and d.borrado = 0`, [ventaId]);
  return {
    lineas: vendidas.map((l) => ({ productoId: l.producto_id, nombre: l.nombre, unidad: l.unidad, vendido: l.cantidad,
      devuelto: antes.find((a) => a.producto_id === l.producto_id)?.cantidad ?? 0, precioNeto: l.cantidad ? l.total / l.cantidad : 0 })),
    fiado: pf.f, fiadoDevuelto: pd.f, clienteId: v.cliente_id,
  };
}

export interface Devolucion {
  ventaId: string;
  /** En qué caja abierta sale la plata (la propia, o para la administradora la de otra persona). */
  turnoId: string;
  lineas: { productoId: string; cantidad: number; danado?: boolean }[];
  /** Cómo se le devuelve: en efectivo de la caja, por Nequi/transferencia, o se le baja de la deuda (FIADO). */
  medio: Medio;
  motivo: string;
}

/** Devuelve una parte (o todo) de una venta. Devuelve la venta «DEVOLUCION» con lo que se le devolvió al cliente. */
export async function devolver(db: Db, quien: Usuario, d: Devolucion, ahoraMs = Date.now()): Promise<{ id: string; total: number }> {
  if (!d.motivo.trim()) throw new Error('Escriba por qué lo devuelven');
  const no = await porQueNoCorregir(db, quien, d.ventaId, ahoraMs);
  if (no) throw new Error(no);
  const [tu] = await db.consultar<{ usuario_id: string; cerrado: string | null }>('select usuario_id, cerrado from turnos where id = ? and borrado = 0', [d.turnoId]);
  if (!tu || tu.cerrado) throw new Error('Abra la caja para devolver: la plata sale de la caja abierta');
  if (tu.usuario_id !== quien.id && quien.rol !== 'ADMIN') throw new Error('Solo puede devolver desde su propia caja');
  const info = await paraDevolver(db, d.ventaId);
  const lineas = d.lineas.filter((l) => l.cantidad > 0);
  if (!lineas.length) throw new Error('Escoja qué productos devuelven');
  let total = 0;
  const detalle = lineas.map((l) => {
    const x = info.lineas.find((y) => y.productoId === l.productoId);
    if (!x) throw new Error('Ese producto no está en la venta');
    const queda = Math.round((x.vendido - x.devuelto) * 1000) / 1000;
    if (l.cantidad > queda + 1e-9) throw new Error(`De ${x.nombre} solo se pueden devolver ${String(queda).replace('.', ',')}`);
    const valor = Math.round(l.cantidad * x.precioNeto);
    total += valor;
    return { ...l, x, valor };
  });
  if (d.medio === 'FIADO') {
    if (!info.clienteId || info.fiado <= 0) throw new Error('Esa venta no fue fiada: devuélvale la plata');
    if (total > info.fiado - info.fiadoDevuelto) throw new Error('Es más de lo que se le fió en esa venta');
  }
  const t = ahora();
  const id = nuevoId();
  await db.transaccion(async (db) => {
    const tienda = await tiendaId(db);
    const [orig] = await db.consultar<{ numero: string }>('select numero from ventas where id = ?', [d.ventaId]);
    await db.ejecutar(
      `insert into ventas (id, tienda_id, creado, cambiado, numero, turno_id, usuario_id, fecha, total, descuento, recibido, vueltas, cliente_id, tipo, devuelve_venta_id)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, 'DEVOLUCION', ?)`,
      [id, tienda, t, t, await siguienteNumero(db), d.turnoId, quien.id, t, -total, info.clienteId, d.ventaId]);
    for (const l of detalle) {
      const [c] = await db.consultar<{ costo_unit: number | null }>(
        'select costo_unit from venta_lineas where venta_id = ? and producto_id = ? and borrado = 0 limit 1', [d.ventaId, l.productoId]);
      await db.ejecutar(
        `insert into venta_lineas (id, tienda_id, creado, cambiado, venta_id, producto_id, nombre, unidad, cantidad, precio_unit, descuento, total, costo_unit)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [nuevoId(), tienda, t, t, id, l.productoId, l.x.nombre, l.x.unidad, -l.cantidad, Math.round(l.x.precioNeto), -l.valor, c?.costo_unit ?? null]);
      const motivo = `Devolución de la venta ${orig?.numero ?? ''}: ${d.motivo.trim()}`;
      await agregarMovimiento(db, { tipo: 'DEVOLUCION', productoId: l.productoId, cantidad: l.cantidad, costoUnit: c?.costo_unit ?? null, ventaId: id, usuarioId: quien.id, motivo });
      if (l.danado) {
        await agregarMovimiento(db, { tipo: 'PERDIDA', productoId: l.productoId, cantidad: -l.cantidad, costoUnit: c?.costo_unit ?? null, usuarioId: quien.id,
          motivo: `Lo devolvieron dañado (venta ${orig?.numero ?? ''})` });
      }
    }
    if (total > 0) {
      await db.ejecutar('insert into venta_pagos (id, tienda_id, creado, cambiado, venta_id, medio, valor) values (?, ?, ?, ?, ?, ?, ?)',
        [nuevoId(), tienda, t, t, id, d.medio, -total]);
    }
  });
  return { id, total };
}
