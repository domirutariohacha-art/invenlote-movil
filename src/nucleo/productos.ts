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
  /** Foto de su categoría: se muestra cuando el producto no tiene foto propia. */
  fotoCategoria?: string | null;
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
  costo: number | null; stock_minimo: number; activo: number; foto: string | null; foto_categoria?: string | null; stock?: number;
}

const deFila = (f: Fila, verCosto: boolean): ProductoConStock => ({
  id: f.id, nombre: f.nombre, codigo: f.codigo, categoriaId: f.categoria_id, unidad: f.unidad, precioVenta: f.precio_venta,
  costo: verCosto ? f.costo : null, stockMinimo: f.stock_minimo, activo: f.activo === 1, foto: f.foto, fotoCategoria: f.foto_categoria ?? null,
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
export async function guardarProducto(db: Db, quien: Usuario, d: DatosProducto, stockInicial = 0): Promise<ProductoConStock> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  const nombre = d.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre');
  if (!(d.precioVenta > 0)) throw new Error('El precio de venta debe ser mayor que cero');
  if (stockInicial < 0) throw new Error('El stock inicial no puede ser negativo');
  const codigo = d.codigo?.trim() || null;
  if (codigo) {
    const [rep] = await db.consultar('select 1 from productos where codigo = ? and borrado = 0 and id <> ?', [codigo, d.id ?? '']);
    if (rep) throw new Error('Ya existe un producto con ese código');
  }
  const t = ahora();
  const verCosto = await puedeVerCostos(db, quien);
  return db.transaccion(async (db) => {
    if (d.id) {
      const viejo = await buscarProducto(db, quien, d.id);
      // quien no ve costos tampoco los cambia
      const [antes] = await db.consultar<{ costo: number | null; costo_cambiado: string | null }>(
        'select costo, costo_cambiado from productos where id = ?', [d.id]);
      const costo = verCosto ? (d.costo ?? null) : antes.costo;
      // el costo lleva su propia fecha de cambio: así no lo pisa una edición de la tendera hecha después
      const costoCambiado = costo !== antes.costo ? t : antes.costo_cambiado;
      await db.ejecutar(
        `update productos set nombre = ?, codigo = ?, categoria_id = ?, unidad = ?, precio_venta = ?, costo = ?, costo_cambiado = ?,
         stock_minimo = ?, activo = ?, foto = ?, cambiado = ?, pendiente = 1 where id = ?`,
        [nombre, codigo, d.categoriaId ?? null, d.unidad ?? viejo.unidad, Math.round(d.precioVenta), costo, costoCambiado,
          d.stockMinimo ?? viejo.stockMinimo, (d.activo ?? viejo.activo) ? 1 : 0, d.foto ?? viejo.foto, t, d.id]);
      return buscarProducto(db, quien, d.id);
    }
    const id = nuevoId();
    const tienda = await tiendaId(db);
    await db.ejecutar(
      `insert into productos (id, tienda_id, creado, cambiado, nombre, codigo, categoria_id, unidad, precio_venta, costo,
       costo_cambiado, stock_minimo, activo, foto) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, tienda, t, t, nombre, codigo, d.categoriaId ?? null, d.unidad ?? 'UND', Math.round(d.precioVenta),
        verCosto ? (d.costo ?? null) : null, verCosto && d.costo != null ? t : null, d.stockMinimo ?? 0, (d.activo ?? true) ? 1 : 0, d.foto ?? null]);
    if (stockInicial > 0) {
      await agregarMovimiento(db, { tipo: 'INICIAL', productoId: id, cantidad: stockInicial, costoUnit: d.costo ?? null, usuarioId: quien.id });
    }
    return buscarProducto(db, quien, id);
  });
}

export type TipoMovimiento = 'INICIAL' | 'ENTRADA' | 'VENTA' | 'ANULACION' | 'AJUSTE';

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
}

export async function agregarMovimiento(db: Db, m: NuevoMovimiento): Promise<void> {
  const t = ahora();
  await db.ejecutar(
    `insert into movimientos (id, tienda_id, creado, cambiado, tipo, producto_id, cantidad, costo_unit, venta_id,
     usuario_id, motivo, fecha, compra_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [nuevoId(), await tiendaId(db), t, t, m.tipo, m.productoId, m.cantidad, m.costoUnit ?? null, m.ventaId ?? null,
      m.usuarioId ?? null, m.motivo ?? null, t, m.compraId ?? null]);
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
