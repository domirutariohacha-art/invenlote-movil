import type { Db } from './db';
import { nuevoId } from './ids';
import { Permiso, exigir, puede } from './permisos';
import { ahora } from './tiempo';
import { esCelularDeTendera, tiendaId } from './ajustes';
import type { Usuario } from './usuarios';

export type Unidad = 'UND' | 'LB' | 'KG';

export interface Producto {
  id: string;
  nombre: string;
  codigo: string | null;
  categoriaId: string | null;
  unidad: Unidad;
  precioVenta: number;
  /** Precio de compra. null si quien mira no tiene permiso de ver costos. */
  costo: number | null;
  stockMinimo: number;
  activo: boolean;
  foto: string | null;
  /** Se le lleva la fecha de vencimiento por lote (arroz, leche…). */
  controlaVence?: boolean;
  /** Cuántas unidades trae la paca (6, 12, 30…); null si no viene en paca. */
  paca?: number | null;
  /** Código de barras de la paca completa (es distinto al de la unidad). */
  codigoPaca?: string | null;
  /** Foto del paquete (se ve distinto a la unidad). */
  fotoPaca?: string | null;
  /** Precio especial de la paca completa sin abrir (null = las unidades a su precio). */
  precioPaca?: number | null;
  /** Foto de su categoría: se muestra cuando el producto no tiene foto propia. */
  fotoCategoria?: string | null;
  /** El costo es aproximado (≈), puesto desde el precio de venta; la primera compra real lo reemplaza. */
  costoAprox?: boolean;
  /** Código con que cada proveedor llama a este producto en su factura, y cuántas unidades trae esa presentación. */
  codProveedor?: Record<string, { c: string; u: number }>;
}

export type ProductoConStock = Producto & { stock: number };

export interface Categoria {
  id: string;
  nombre: string;
  /** Cuántos productos tiene (solo al listar). */
  productos?: number;
  /** Foto de la categoría (la usan sus productos que no tienen foto). */
  foto?: string | null;
}

interface Fila {
  id: string; nombre: string; codigo: string | null; categoria_id: string | null; unidad: Unidad; precio_venta: number;
  costo: number | null; stock_minimo: number; activo: number; foto: string | null; foto_categoria?: string | null; controla_vence?: number; paca?: number | null; codigo_paca?: string | null; precio_paca?: number | null; stock?: number; costo_aprox?: number | null; cod_proveedor?: string | null; foto_paca?: string | null;
}

function leerCodProveedor(t: string | null | undefined): Record<string, { c: string; u: number }> | undefined {
  if (!t) return undefined;
  try { return JSON.parse(t) as Record<string, { c: string; u: number }>; } catch { return undefined; }
}

const deFila = (f: Fila, verCosto: boolean): ProductoConStock => ({
  id: f.id, nombre: f.nombre, codigo: f.codigo, categoriaId: f.categoria_id, unidad: f.unidad, precioVenta: f.precio_venta,
  costo: verCosto ? f.costo : null, stockMinimo: f.stock_minimo, activo: f.activo === 1, foto: f.foto, fotoCategoria: f.foto_categoria ?? null, controlaVence: f.controla_vence === 1, paca: f.paca || null, codigoPaca: f.codigo_paca || null, precioPaca: f.precio_paca || null, fotoPaca: f.foto_paca || null,
  costoAprox: verCosto && f.costo != null && f.costo_aprox === 1,
  codProveedor: leerCodProveedor(f.cod_proveedor),
  stock: Math.round((f.stock ?? 0) * 1000) / 1000,
});

// El stock no se guarda: es la suma de los movimientos (entradas positivas, ventas negativas).
const CON_STOCK = `select p.*, coalesce((select sum(m.cantidad) from movimientos m
  where m.producto_id = p.id and m.borrado = 0), 0) as stock,
  (select c.foto from categorias c where c.id = p.categoria_id and c.borrado = 0) as foto_categoria from productos p`;

/** Los costos se ven con el permiso y solo en el celular de la administradora (el de la tendera no los tiene). */
export async function puedeVerCostos(db: Db, quien: Usuario): Promise<boolean> {
  return puede(quien, Permiso.VER_COSTOS) && !(await esCelularDeTendera(db));
}

export async function stockDe(db: Db, productoId: string): Promise<number> {
  const [f] = await db.consultar<{ s: number }>(
    'select coalesce(sum(cantidad), 0) s from movimientos where producto_id = ? and borrado = 0', [productoId]);
  return Math.round(f.s * 1000) / 1000;
}

export async function listarProductos(db: Db, quien: Usuario, soloActivos = false): Promise<ProductoConStock[]> {
  const filas = await db.consultar<Fila>(
    `${CON_STOCK} where p.borrado = 0 ${soloActivos ? 'and p.activo = 1' : ''} order by p.nombre collate nocase`);
  const ver = await puedeVerCostos(db, quien);
  return filas.map((f) => deFila(f, ver));
}

export async function buscarProducto(db: Db, quien: Usuario, id: string): Promise<ProductoConStock> {
  const [f] = await db.consultar<Fila>(`${CON_STOCK} where p.id = ?`, [id]);
  if (!f) throw new Error('Ese producto no existe');
  return deFila(f, await puedeVerCostos(db, quien));
}

export type DatosProducto = Partial<Producto> & { nombre: string; precioVenta: number };

/** Crea (sin id) o edita (con id) un producto. El stock inicial solo se usa al crear. */
export async function guardarProducto(db: Db, quien: Usuario, d: DatosProducto, stockInicial = 0, venceInicial?: string | null): Promise<ProductoConStock> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  const nombre = d.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre');
  if (!(d.precioVenta > 0)) throw new Error('El precio de venta debe ser mayor que cero');
  if (stockInicial < 0) throw new Error('El stock inicial no puede ser negativo');
  const codigo = d.codigo?.trim() || null;
  const paca = d.paca && d.paca > 1 ? d.paca : null;
  const codigoPaca = paca ? (d.codigoPaca?.trim() || null) : null;
  const precioPaca = paca && d.precioPaca && d.precioPaca > 0 ? Math.round(d.precioPaca) : null;
  if (codigoPaca && codigoPaca === codigo) throw new Error('El código de la paca debe ser distinto al de la unidad');
  for (const c of [codigo, codigoPaca].filter(Boolean)) {
    const [rep] = await db.consultar('select 1 from productos where (codigo = ? or codigo_paca = ?) and borrado = 0 and id <> ?', [c, c, d.id ?? '']);
    if (rep) throw new Error(`Ya existe un producto con el código ${c}`);
  }
  const t = ahora();
  const verCosto = await puedeVerCostos(db, quien);
  return db.transaccion(async (db) => {
    if (d.id) {
      const viejo = await buscarProducto(db, quien, d.id);
      // quien no ve costos tampoco los cambia
      const [antes] = await db.consultar<{ costo: number | null; costo_cambiado: string | null; costo_aprox: number | null }>(
        'select costo, costo_cambiado, costo_aprox from productos where id = ?', [d.id]);
      const costo = verCosto ? (d.costo ?? null) : antes.costo;
      // el costo lleva su propia fecha de cambio: así no lo pisa una edición de la tendera hecha después
      const costoCambiado = costo !== antes.costo ? t : antes.costo_cambiado;
      // si la persona escribe otro costo, ya es el real
      const aprox = costo == null || costo !== antes.costo ? 0 : (antes.costo_aprox ?? 0); // el aproximado solo se pone con ponerCosto
      await db.ejecutar(
        `update productos set nombre = ?, codigo = ?, categoria_id = ?, unidad = ?, precio_venta = ?, costo = ?, costo_cambiado = ?, costo_aprox = ?,
         stock_minimo = ?, activo = ?, foto = ?, controla_vence = ?, paca = ?, codigo_paca = ?, precio_paca = ?, foto_paca = ?, cambiado = ?, pendiente = 1 where id = ?`,
        [nombre, codigo, d.categoriaId ?? null, d.unidad ?? viejo.unidad, Math.round(d.precioVenta), costo, costoCambiado, aprox,
          d.stockMinimo ?? viejo.stockMinimo, (d.activo ?? viejo.activo) ? 1 : 0, d.foto === undefined ? viejo.foto : (d.foto || null),
          (d.controlaVence ?? viejo.controlaVence) ? 1 : 0,
          d.paca === undefined ? viejo.paca ?? null : paca, d.paca === undefined ? viejo.codigoPaca ?? null : codigoPaca,
          d.paca === undefined ? viejo.precioPaca ?? null : precioPaca,
          !paca && d.paca !== undefined ? null : d.fotoPaca === undefined ? viejo.fotoPaca ?? null : (d.fotoPaca || null), t, d.id]);
      return buscarProducto(db, quien, d.id);
    }
    const id = nuevoId();
    const tienda = await tiendaId(db);
    await db.ejecutar(
      `insert into productos (id, tienda_id, creado, cambiado, nombre, codigo, categoria_id, unidad, precio_venta, costo,
       costo_cambiado, stock_minimo, activo, foto, controla_vence, paca, codigo_paca, precio_paca, costo_aprox, foto_paca) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, tienda, t, t, nombre, codigo, d.categoriaId ?? null, d.unidad ?? 'UND', Math.round(d.precioVenta),
        verCosto ? (d.costo ?? null) : null, verCosto && d.costo != null ? t : null, d.stockMinimo ?? 0, (d.activo ?? true) ? 1 : 0, d.foto ?? null,
        (d.controlaVence || venceInicial) ? 1 : 0, paca, codigoPaca, precioPaca, verCosto && d.costo != null && d.costoAprox ? 1 : 0, paca ? (d.fotoPaca || null) : null]);
    if (stockInicial > 0) {
      await agregarMovimiento(db, { tipo: 'INICIAL', productoId: id, cantidad: stockInicial, costoUnit: d.costo ?? null, usuarioId: quien.id });
      if (venceInicial) await agregarLote(db, { productoId: id, cantidad: stockInicial, vence: venceInicial, usuarioId: quien.id });
    }
    return buscarProducto(db, quien, id);
  });
}

export type TipoMovimiento = 'INICIAL' | 'ENTRADA' | 'VENTA' | 'ANULACION' | 'AJUSTE' | 'PERDIDA' | 'DEVOLUCION';

/**
 * Costo promedio: lo que queda y lo que llega se mezclan en la estantería, así que el costo
 * de cada unidad es el promedio. Ej.: quedan 20 a $2.000 y llegan 50 a $2.200 → 70 a $2.143.
 */
export async function costoPromedio(db: Db, productoId: string, cantidad: number, costoNuevo: number): Promise<number> {
  const [p] = await db.consultar<{ costo: number | null; costo_aprox: number | null }>('select costo, costo_aprox from productos where id = ?', [productoId]);
  const hay = await stockDe(db, productoId);
  // un costo aproximado (≈) no se promedia: el real lo reemplaza
  if (!p || p.costo == null || p.costo_aprox === 1 || hay <= 0) return Math.round(costoNuevo);
  return Math.round((hay * p.costo + cantidad * costoNuevo) / (hay + cantidad));
}

/** Llegó mercancía sin factura de proveedor (desde el producto). Con costo, se promedia; con fecha, queda su lote. */
export async function registrarEntrada(db: Db, quien: Usuario, productoId: string, cantidad: number,
  o: { costo?: number | null; vence?: string | null; motivo?: string } = {}): Promise<void> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  if (!(cantidad > 0)) throw new Error('La cantidad que entró debe ser mayor que cero');
  const conCosto = o.costo != null && o.costo > 0 && await puedeVerCostos(db, quien);
  await db.transaccion(async (db) => {
    if (conCosto) {
      const nuevo = await costoPromedio(db, productoId, cantidad, o.costo!);
      const t = ahora();
      await db.ejecutar('update productos set costo = ?, costo_cambiado = ?, cambiado = ?, pendiente = 1 where id = ?', [nuevo, t, t, productoId]);
    }
    await agregarMovimiento(db, { tipo: 'ENTRADA', productoId, cantidad, costoUnit: conCosto ? Math.round(o.costo!) : null, usuarioId: quien.id,
      motivo: o.motivo ?? 'Llegó mercancía' });
    if (o.vence) await agregarLote(db, { productoId, cantidad, vence: o.vence, usuarioId: quien.id });
  });
}

/** Se dañó, se venció o se perdió: sale del inventario y su costo cuenta como pérdida. */
export async function registrarPerdida(db: Db, quien: Usuario, productoId: string, cantidad: number, motivo: string, loteId?: string): Promise<void> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  if (!(cantidad > 0)) throw new Error('La cantidad debe ser mayor que cero');
  if (!motivo.trim()) throw new Error('Escriba qué pasó');
  await db.transaccion(async (db) => {
    const hay = await stockDe(db, productoId);
    if (cantidad > hay + 1e-9) throw new Error(`Solo hay ${String(hay).replace('.', ',')}; no puede salir más de eso`);
    const [p] = await db.consultar<{ costo: number | null }>('select costo from productos where id = ?', [productoId]);
    await agregarMovimiento(db, { tipo: 'PERDIDA', productoId, cantidad: -cantidad, costoUnit: p?.costo ?? null, usuarioId: quien.id, motivo: motivo.trim(), loteId });
  });
}

export async function agregarLote(db: Db, l: { productoId: string; cantidad: number; vence: string; compraId?: string | null; usuarioId?: string | null }): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(l.vence)) throw new Error('La fecha de vencimiento no es válida');
  const t = ahora();
  await db.ejecutar(`insert into lotes (id, tienda_id, creado, cambiado, producto_id, cantidad, vence, fecha, compra_id, usuario_id)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [nuevoId(), await tiendaId(db), t, t, l.productoId, l.cantidad, l.vence, t, l.compraId ?? null, l.usuarioId ?? null]);
  await db.ejecutar('update productos set controla_vence = 1, cambiado = ?, pendiente = 1 where id = ? and controla_vence = 0', [t, l.productoId]);
}

export interface NuevoMovimiento {
  tipo: TipoMovimiento;
  productoId: string;
  /** Positivo entra, negativo sale. */
  cantidad: number;
  costoUnit?: number | null;
  ventaId?: string | null;
  usuarioId?: string | null;
  motivo?: string | null;
  compraId?: string | null;
  /** Retiro de un lote vencido: de qué lote salió. */
  loteId?: string | null;
}

export async function agregarMovimiento(db: Db, m: NuevoMovimiento): Promise<void> {
  const t = ahora();
  await db.ejecutar(
    `insert into movimientos (id, tienda_id, creado, cambiado, tipo, producto_id, cantidad, costo_unit, venta_id,
     usuario_id, motivo, fecha, compra_id, lote_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [nuevoId(), await tiendaId(db), t, t, m.tipo, m.productoId, m.cantidad, m.costoUnit ?? null, m.ventaId ?? null,
      m.usuarioId ?? null, m.motivo ?? null, t, m.compraId ?? null, m.loteId ?? null]);
}

export async function faltantes(db: Db, quien: Usuario): Promise<ProductoConStock[]> {
  return (await listarProductos(db, quien, true)).filter((p) => p.stockMinimo > 0 && p.stock <= p.stockMinimo);
}

export async function guardarCategoria(db: Db, quien: Usuario, c: { id?: string; nombre: string; foto?: string | null }): Promise<Categoria> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  const nombre = c.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre de la categoría');
  const [rep] = await db.consultar<{ nombre: string }>(
    'select nombre from categorias where lower(trim(nombre)) = lower(?) and borrado = 0 and id <> ?', [nombre, c.id ?? '']);
  if (rep) throw new Error(`Ya existe la categoría «${rep.nombre}»`);
  const t = ahora();
  if (c.id) {
    if (c.foto !== undefined) {
      await db.ejecutar('update categorias set nombre = ?, foto = ?, cambiado = ?, pendiente = 1 where id = ?', [nombre, c.foto || null, t, c.id]);
    } else {
      await db.ejecutar('update categorias set nombre = ?, cambiado = ?, pendiente = 1 where id = ?', [nombre, t, c.id]);
    }
    return { id: c.id, nombre, foto: c.foto ?? undefined };
  }
  const id = nuevoId();
  await db.ejecutar('insert into categorias (id, tienda_id, creado, cambiado, nombre, foto) values (?, ?, ?, ?, ?, ?)',
    [id, await tiendaId(db), t, t, nombre, c.foto || null]);
  return { id, nombre, foto: c.foto || null };
}

export async function listarCategorias(db: Db): Promise<Categoria[]> {
  return db.consultar<Categoria>(
    `select c.id, c.nombre, c.foto, (select count(*) from productos p where p.categoria_id = c.id and p.borrado = 0) productos
     from categorias c where c.borrado = 0 order by c.nombre collate nocase`);
}

/** Conteo físico: deja el stock en lo que se contó con un movimiento AJUSTE por la diferencia. */
export async function ajustarInventario(db: Db, quien: Usuario, productoId: string, contado: number, motivo: string): Promise<void> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  if (!motivo.trim()) throw new Error('Escriba el motivo del ajuste');
  if (!(contado >= 0)) throw new Error('Lo contado no puede ser negativo');
  await db.transaccion(async (db) => {
    const dif = Math.round((contado - (await stockDe(db, productoId))) * 1000) / 1000;
    if (dif !== 0) await agregarMovimiento(db, { tipo: 'AJUSTE', productoId, cantidad: dif, usuarioId: quien.id, motivo: motivo.trim() });
  });
}

/** Pone el costo de un producto desde «Poner costos rápido». `aprox` = calculado desde el precio de venta (≈). */
export async function ponerCosto(db: Db, quien: Usuario, productoId: string, costo: number, aprox: boolean): Promise<void> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  if (!(await puedeVerCostos(db, quien))) throw new Error('Los costos solo se ponen en un celular de administración, con permiso de ver costos');
  if (!(costo > 0)) throw new Error('El costo debe ser mayor que cero');
  const t = ahora();
  await db.ejecutar('update productos set costo = ?, costo_cambiado = ?, costo_aprox = ?, cambiado = ?, pendiente = 1 where id = ?',
    [Math.round(costo), t, aprox ? 1 : 0, t, productoId]);
}

export interface ParaCosto extends ProductoConStock { vendido: number }
/** Los productos activos con lo vendido en los últimos 90 días (los que más se venden primero) y el avance de costos reales. */
export async function productosParaCostos(db: Db, quien: Usuario, desde: string): Promise<{ lista: ParaCosto[]; reales: number; total: number }> {
  const todos = await listarProductos(db, quien, true);
  const vend = await db.consultar<{ producto_id: string; n: number }>(
    `select vl.producto_id, sum(vl.cantidad) n from venta_lineas vl join ventas v on v.id = vl.venta_id
     where v.borrado = 0 and substr(v.fecha, 1, 10) >= ? and not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)
     group by vl.producto_id`, [desde]);
  const n = new Map(vend.map((x) => [x.producto_id, x.n]));
  const lista = todos.map((p) => ({ ...p, vendido: n.get(p.id) ?? 0 }))
    .sort((a, b) => b.vendido - a.vendido || a.nombre.localeCompare(b.nombre));
  return { lista, reales: todos.filter((p) => p.costo != null && !p.costoAprox).length, total: todos.length };
}

/** Borra un producto: deja de salir en la lista y no se puede vender. Las ventas, compras y movimientos pasados se conservan. */
export async function borrarProducto(db: Db, quien: Usuario, productoId: string): Promise<void> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  const t = ahora();
  await db.ejecutar('update productos set borrado = 1, activo = 0, cambiado = ?, pendiente = 1 where id = ? and borrado = 0', [t, productoId]);
}

/** Cambia solo el precio de venta (desde «Revisar precios»). */
export async function ponerPrecio(db: Db, quien: Usuario, productoId: string, precio: number): Promise<void> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  if (!(precio > 0)) throw new Error('El precio debe ser mayor que cero');
  const t = ahora();
  await db.ejecutar('update productos set precio_venta = ?, cambiado = ?, pendiente = 1 where id = ?', [Math.round(precio), t, productoId]);
}

/** Guarda el código con que un proveedor llama al producto (y cuántas unidades trae esa presentación). */
export async function guardarCodigoProveedor(db: Db, productoId: string, proveedorId: string, codigo: string, unidades: number): Promise<void> {
  const c = codigo.replace(/\s+/g, '');
  if (!c) return;
  const [f] = await db.consultar<{ cod_proveedor: string | null }>('select cod_proveedor from productos where id = ?', [productoId]);
  if (!f) return;
  const m = leerCodProveedor(f.cod_proveedor) ?? {};
  if (m[proveedorId]?.c === c && m[proveedorId]?.u === unidades) return;
  m[proveedorId] = { c, u: unidades > 1 ? unidades : 1 };
  const t = ahora();
  await db.ejecutar('update productos set cod_proveedor = ?, cambiado = ?, pendiente = 1 where id = ?', [JSON.stringify(m), t, productoId]);
}
