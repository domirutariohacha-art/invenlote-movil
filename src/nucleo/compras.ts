// Proveedores y compras. Las compras tienen costos: solo en el celular de la administradora.
import type { Db } from './db';
import { nuevoId } from './ids';
import { Permiso, exigir } from './permisos';
import { ahora, dia } from './tiempo';
import { exigirCelularAdmin, tiendaId } from './ajustes';
import { agregarLote, agregarMovimiento, costoPromedio } from './productos';
import { sumarDias } from './fechas';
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
}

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
  /** `vence`: fecha de vencimiento de lo que llegó ('AAAA-MM-DD'), si el producto la lleva. */
  lineas: { productoId: string; cantidad: number; costoUnit: number; vence?: string | null }[];
}


/** Guarda la compra, entra la mercancía al inventario y deja en cada producto el costo promedio (lo que había + lo que llegó). */
export async function registrarCompra(db: Db, quien: Usuario, c: NuevaCompra): Promise<Compra> {
  await exigirCompras(db, quien);
  if (c.lineas.length === 0) throw new Error('Agregue al menos un producto');
  const [prov] = await db.consultar<{ plazo_dias: number }>('select plazo_dias from proveedores where id = ? and borrado = 0', [c.proveedorId]);
  if (!prov) throw new Error('Escoja el proveedor');
  const t = ahora();
  const tienda = await tiendaId(db);
  return db.transaccion(async (db) => {
    let total = 0;
    const lineas: { productoId: string; nombre: string; cantidad: number; costoUnit: number; total: number; vence?: string | null }[] = [];
    for (const l of c.lineas) {
      const [p] = await db.consultar<{ nombre: string }>('select nombre from productos where id = ?', [l.productoId]);
      if (!p) throw new Error('Uno de los productos ya no existe');
      if (!(l.cantidad > 0)) throw new Error(`La cantidad de ${p.nombre} debe ser mayor que cero`);
      if (!(l.costoUnit >= 0)) throw new Error(`El costo de ${p.nombre} no puede ser negativo`);
      const subtotal = Math.round(l.cantidad * l.costoUnit);
      total += subtotal;
      lineas.push({ ...l, nombre: p.nombre, costoUnit: Math.round(l.costoUnit), total: subtotal });
    }
    const compra: Compra = {
      id: nuevoId(), proveedorId: c.proveedorId, factura: c.factura?.trim() || null, fecha: t, total, forma: c.forma,
      vence: c.forma === 'CREDITO' ? sumarDias(dia(t), prov.plazo_dias) : null,
    };
    await db.ejecutar(
      `insert into compras (id, tienda_id, creado, cambiado, proveedor_id, factura, fecha, total, forma, vence, usuario_id)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [compra.id, tienda, t, t, compra.proveedorId, compra.factura, t, total, compra.forma, compra.vence, quien.id]);
    for (const l of lineas) {
      await db.ejecutar(
        `insert into compra_lineas (id, tienda_id, creado, cambiado, compra_id, producto_id, nombre, cantidad, costo_unit, total)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [nuevoId(), tienda, t, t, compra.id, l.productoId, l.nombre, l.cantidad, l.costoUnit, l.total]);
      const promedio = await costoPromedio(db, l.productoId, l.cantidad, l.costoUnit); // antes de que entre
      await agregarMovimiento(db, { tipo: 'ENTRADA', productoId: l.productoId, cantidad: l.cantidad, costoUnit: l.costoUnit,
        usuarioId: quien.id, motivo: `Compra ${compra.factura ?? ''}`.trim(), compraId: compra.id });
      await db.ejecutar('update productos set costo = ?, costo_cambiado = ?, cambiado = ?, pendiente = 1 where id = ?', [promedio, t, t, l.productoId]);
      if (l.vence) await agregarLote(db, { productoId: l.productoId, cantidad: l.cantidad, vence: l.vence, compraId: compra.id, usuarioId: quien.id });
    }
    return compra;
  });
}

export interface CompraEnLista extends Compra {
  proveedor: string;
}

export async function listarCompras(db: Db, quien: Usuario, desde: string, hasta: string): Promise<CompraEnLista[]> {
  await exigirCompras(db, quien);
  const f = await db.consultar<{ id: string; proveedor_id: string; factura: string | null; fecha: string; total: number; forma: FormaPago;
    vence: string | null; proveedor: string }>(
    `select c.*, coalesce(p.nombre, '') proveedor from compras c left join proveedores p on p.id = c.proveedor_id
     where c.borrado = 0 and substr(c.fecha, 1, 10) between ? and ? order by c.fecha desc`, [desde, hasta]);
  return f.map((x) => ({ id: x.id, proveedorId: x.proveedor_id, factura: x.factura, fecha: x.fecha, total: x.total, forma: x.forma,
    vence: x.vence, proveedor: x.proveedor }));
}
