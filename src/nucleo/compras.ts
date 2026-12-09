// Proveedores y compras. Las compras tienen costos: solo en el celular de la administradora.
import type { Db } from './db';
import { nuevoId } from './ids';
import { Permiso, exigir } from './permisos';
import { ahora, dia } from './tiempo';
import { exigirCelularAdmin, tiendaId } from './ajustes';
import { agregarLote, agregarMovimiento, costoPromedio, guardarCodigoProveedor } from './productos';
import { sumarDias } from './fechas';
import { abrirTurno, turnoAbierto } from './turnos';
import { aplicarConteo } from './conteo';
import type { Usuario } from './usuarios';

export interface Proveedor {
  id: string;
  nombre: string;
  nit: string | null;
  celular: string | null;
  plazoDias: number;
  activo: boolean;
}

export type FormaPago = 'CONTADO' | 'CREDITO';

export interface Compra {
  id: string;
  proveedorId: string;
  factura: string | null;
  fecha: string;
  total: number;
  forma: FormaPago;
  /** Día en que se vence (solo a crédito), 'AAAA-MM-DD'. */
  vence: string | null;
  /** Cuándo se anuló (null si sigue en pie). */
  anulada?: string | null;
  motivoAnulacion?: string | null;
  /** «Ya estaba contado»: guardó costos pero no sumó unidades. */
  yaContada?: boolean;
  medio?: MedioCompra | null;
  /** Lo vendido según «cuántos quedaban» al registrar esta compra. */
  vendidoConteo?: number;
}

export type MedioCompra = 'EFECTIVO' | 'TRANSFERENCIA';

async function exigirCompras(db: Db, quien: Usuario) {
  exigir(quien, Permiso.REGISTRAR_COMPRAS, 'No tiene permiso para registrar compras');
  await exigirCelularAdmin(db);
}

export async function guardarProveedor(db: Db, quien: Usuario, d: Partial<Proveedor> & { nombre: string }): Promise<Proveedor> {
  await exigirCompras(db, quien);
  const nombre = d.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre del proveedor');
  const plazo = Math.max(0, Math.round(d.plazoDias ?? 0));
  const t = ahora();
  const id = d.id ?? nuevoId();
  if (d.id) {
    await db.ejecutar('update proveedores set nombre = ?, nit = ?, celular = ?, plazo_dias = ?, activo = ?, cambiado = ?, pendiente = 1 where id = ?',
      [nombre, d.nit?.trim() || null, d.celular?.trim() || null, plazo, (d.activo ?? true) ? 1 : 0, t, d.id]);
  } else {
    await db.ejecutar('insert into proveedores (id, tienda_id, creado, cambiado, nombre, nit, celular, plazo_dias) values (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, await tiendaId(db), t, t, nombre, d.nit?.trim() || null, d.celular?.trim() || null, plazo]);
  }
  return { id, nombre, nit: d.nit?.trim() || null, celular: d.celular?.trim() || null, plazoDias: plazo, activo: d.activo ?? true };
}

export async function listarProveedores(db: Db): Promise<Proveedor[]> {
  const f = await db.consultar<{ id: string; nombre: string; nit: string | null; celular: string | null; plazo_dias: number; activo: number }>(
    'select * from proveedores where borrado = 0 order by nombre collate nocase');
  return f.map((x) => ({ id: x.id, nombre: x.nombre, nit: x.nit, celular: x.celular, plazoDias: x.plazo_dias, activo: x.activo === 1 }));
}

export interface NuevaCompra {
  proveedorId: string;
  factura?: string;
  forma: FormaPago;
  /** De contado: con qué se pagó. */
  medio?: MedioCompra | null;
  /** Ya estaba contado: guarda la compra y los costos, pero no suma unidades al inventario. */
  yaContada?: boolean;
  /** Corregir: la compra que esta reemplaza (se anula en el mismo paso). */
  reemplaza?: string | null;
  /** `vence`: fecha de vencimiento de lo que llegó ('AAAA-MM-DD'), si el producto la lleva. */
  lineas: { productoId: string; cantidad: number; costoUnit: number; vence?: string | null;
    /** Cuántos quedaban antes de que llegara: lo que falta se vendió desde el último conteo (sale su ganancia). */
    quedaban?: number | null;
    /** El código de este producto en la factura del proveedor (se guarda para la próxima) y cuántas unidades trae. */
    codigoProveedor?: string | null; unidadesProveedor?: number }[];
}


/** Guarda la compra, entra la mercancía al inventario y deja en cada producto el costo promedio (lo que había + lo que llegó).
 *  Con «ya estaba contado» no suma unidades: el costo de lo que llegó queda como costo del producto. */
export async function registrarCompra(db: Db, quien: Usuario, c: NuevaCompra): Promise<Compra> {
  await exigirCompras(db, quien);
  if (c.lineas.length === 0) throw new Error('Agregue al menos un producto');
  const [prov] = await db.consultar<{ plazo_dias: number }>('select plazo_dias from proveedores where id = ? and borrado = 0', [c.proveedorId]);
  if (!prov) throw new Error('Escoja el proveedor');
  const t = ahora();
  const tienda = await tiendaId(db);
  const conteo = c.yaContada ? [] : c.lineas.filter((l) => l.quedaban != null && l.quedaban >= 0);
  const turno = conteo.length ? ((await turnoAbierto(db, quien)) ?? (await abrirTurno(db, quien, 0))) : null;
  return db.transaccion(async (db) => {
    if (c.reemplaza) await anularEn(db, quien, c.reemplaza, 'Corregida', t);
    // primero lo que se vendió desde el último conteo (con lo que quedaba antes de que llegara), después entra lo nuevo
    let vendidoConteo = 0;
    if (turno) {
      vendidoConteo = (await aplicarConteo(db, quien, conteo.map((l) => ({ productoId: l.productoId, contado: l.quedaban!, perdido: false })),
        turno.id, 'Vendido desde el último conteo (al llegar la compra)')).total;
    }
    let total = 0;
    const lineas: { productoId: string; nombre: string; cantidad: number; costoUnit: number; total: number; vence?: string | null }[] = [];
    for (const l of c.lineas) {
      const [p] = await db.consultar<{ nombre: string }>('select nombre from productos where id = ? and borrado = 0', [l.productoId]);
      if (!p) throw new Error('Uno de los productos ya no existe');
      if (!(l.cantidad > 0)) throw new Error(`La cantidad de ${p.nombre} debe ser mayor que cero`);
      if (!(l.costoUnit >= 0)) throw new Error(`El costo de ${p.nombre} no puede ser negativo`);
      const subtotal = Math.round(l.cantidad * l.costoUnit);
      total += subtotal;
      lineas.push({ ...l, nombre: p.nombre, costoUnit: Math.round(l.costoUnit), total: subtotal });
    }
    const compra: Compra = {
      id: nuevoId(), proveedorId: c.proveedorId, factura: c.factura?.trim() || null, fecha: t, total, forma: c.forma,
      vence: c.forma === 'CREDITO' ? sumarDias(dia(t), prov.plazo_dias) : null, anulada: null, yaContada: !!c.yaContada,
      medio: c.forma === 'CONTADO' ? (c.medio ?? 'EFECTIVO') : null, vendidoConteo,
    };
    await db.ejecutar(
      `insert into compras (id, tienda_id, creado, cambiado, proveedor_id, factura, fecha, total, forma, vence, usuario_id, ya_contada, medio)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [compra.id, tienda, t, t, compra.proveedorId, compra.factura, t, total, compra.forma, compra.vence, quien.id, compra.yaContada ? 1 : 0, compra.medio]);
    for (const l of lineas) {
      const [antes] = await db.consultar<{ costo: number | null }>('select costo from productos where id = ?', [l.productoId]);
      await db.ejecutar(
        `insert into compra_lineas (id, tienda_id, creado, cambiado, compra_id, producto_id, nombre, cantidad, costo_unit, total, costo_antes)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [nuevoId(), tienda, t, t, compra.id, l.productoId, l.nombre, l.cantidad, l.costoUnit, l.total, antes?.costo ?? null]);
      if (compra.yaContada) {
        await db.ejecutar('update productos set costo = ?, costo_cambiado = ?, costo_aprox = 0, cambiado = ?, pendiente = 1 where id = ?', [l.costoUnit, t, t, l.productoId]);
        continue;
      }
      const promedio = await costoPromedio(db, l.productoId, l.cantidad, l.costoUnit); // antes de que entre
      await agregarMovimiento(db, { tipo: 'ENTRADA', productoId: l.productoId, cantidad: l.cantidad, costoUnit: l.costoUnit,
        usuarioId: quien.id, motivo: `Compra ${compra.factura ?? ''}`.trim(), compraId: compra.id });
      await db.ejecutar('update productos set costo = ?, costo_cambiado = ?, costo_aprox = 0, cambiado = ?, pendiente = 1 where id = ?', [promedio, t, t, l.productoId]);
      if (l.vence) await agregarLote(db, { productoId: l.productoId, cantidad: l.cantidad, vence: l.vence, compraId: compra.id, usuarioId: quien.id });
    }
    for (const l of c.lineas) {
      if (l.codigoProveedor?.trim()) await guardarCodigoProveedor(db, l.productoId, c.proveedorId, l.codigoProveedor, l.unidadesProveedor ?? 1);
    }
    return compra;
  });
}

/** Anula una compra: resta del inventario lo que sumó (también de su lote), deja el costo como estaba antes y
 *  la marca anulada (queda en el historial). Si a crédito ya tenía pagos, no se deja: primero se arreglan los pagos. */
export async function anularCompra(db: Db, quien: Usuario, compraId: string, motivo: string): Promise<void> {
  await exigirCompras(db, quien);
  await db.transaccion((db) => anularEn(db, quien, compraId, motivo, ahora()));
}

async function anularEn(db: Db, quien: Usuario, compraId: string, motivo: string, t: string): Promise<void> {
  const [c] = await db.consultar<{ factura: string | null; anulada: string | null; ya_contada: number; forma: FormaPago }>(
    'select factura, anulada, ya_contada, forma from compras where id = ? and borrado = 0', [compraId]);
  if (!c) throw new Error('Esa compra no existe');
  if (c.anulada) throw new Error('Esa compra ya está anulada');
  const [pag] = await db.consultar<{ v: number }>("select coalesce(sum(valor), 0) v from pagos where tipo = 'COMPRA' and documento_id = ? and borrado = 0", [compraId]);
  if (c.forma === 'CREDITO' && pag.v > 0) throw new Error('Esta compra ya tiene pagos al proveedor. Para anularla, primero hay que quitar esos pagos.');
  const lineas = await db.consultar<{ producto_id: string; cantidad: number; costo_antes: number | null }>(
    'select producto_id, cantidad, costo_antes from compra_lineas where compra_id = ? and borrado = 0', [compraId]);
  const etiqueta = `Anulación compra ${c.factura ?? ''}`.trim();
  for (const l of lineas) {
    if (!c.ya_contada) {
      const [lote] = await db.consultar<{ id: string }>('select id from lotes where compra_id = ? and producto_id = ? and borrado = 0', [compraId, l.producto_id]);
      await agregarMovimiento(db, { tipo: 'AJUSTE', productoId: l.producto_id, cantidad: -l.cantidad, usuarioId: quien.id, motivo: etiqueta,
        compraId, loteId: lote?.id ?? null });
    }
    // el costo vuelve al de antes de esta compra (si se sabe)
    if (l.costo_antes != null) {
      await db.ejecutar('update productos set costo = ?, costo_cambiado = ?, cambiado = ?, pendiente = 1 where id = ?', [l.costo_antes, t, t, l.producto_id]);
    }
  }
  await db.ejecutar('update compras set anulada = ?, motivo_anulacion = ?, cambiado = ?, pendiente = 1 where id = ?',
    [t, motivo.trim().slice(0, 200) || 'Anulada', t, compraId]);
}

export interface LineaCompra { productoId: string; nombre: string; cantidad: number; costoUnit: number; total: number; vence: string | null }

/** Las líneas de una compra (para verla, corregirla o anularla). */
export async function lineasDeCompra(db: Db, quien: Usuario, compraId: string): Promise<LineaCompra[]> {
  await exigirCompras(db, quien);
  const f = await db.consultar<{ producto_id: string; nombre: string; cantidad: number; costo_unit: number; total: number; vence: string | null }>(
    `select cl.producto_id, cl.nombre, cl.cantidad, cl.costo_unit, cl.total,
       (select l.vence from lotes l where l.compra_id = cl.compra_id and l.producto_id = cl.producto_id and l.borrado = 0) vence
     from compra_lineas cl where cl.compra_id = ? and cl.borrado = 0 order by cl.creado`, [compraId]);
  return f.map((x) => ({ productoId: x.producto_id, nombre: x.nombre, cantidad: x.cantidad, costoUnit: x.costo_unit, total: x.total, vence: x.vence }));
}

export interface CompraEnLista extends Compra {
  proveedor: string;
}

export async function listarCompras(db: Db, quien: Usuario, desde: string, hasta: string): Promise<CompraEnLista[]> {
  await exigirCompras(db, quien);
  const f = await db.consultar<{ id: string; proveedor_id: string; factura: string | null; fecha: string; total: number; forma: FormaPago;
    vence: string | null; proveedor: string; anulada: string | null; motivo_anulacion: string | null; ya_contada: number; medio: MedioCompra | null }>(
    `select c.*, coalesce(p.nombre, '') proveedor from compras c left join proveedores p on p.id = c.proveedor_id
     where c.borrado = 0 and substr(c.fecha, 1, 10) between ? and ? order by c.fecha desc`, [desde, hasta]);
  return f.map((x) => ({ id: x.id, proveedorId: x.proveedor_id, factura: x.factura, fecha: x.fecha, total: x.total, forma: x.forma,
    vence: x.vence, proveedor: x.proveedor, anulada: x.anulada, motivoAnulacion: x.motivo_anulacion, yaContada: x.ya_contada === 1, medio: x.medio }));
}
