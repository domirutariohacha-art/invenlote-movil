// Modo familia: el hijo, el papá… registran desde su celular lo que se llevan.
// En la tienda, el celular que tiene la caja abierta vuelve cada pedido una venta (pagado o fiado) o un consumo
// «para la casa» (sale del inventario y su costo cuenta como pérdida, sin tocar la plata de la caja).
// En el celular de familia: sus productos (sin costos) y lo que todavía no se ha podido enviar.
import type { Db } from './db';
import type { Usuario } from './usuarios';
import type { FormaFamilia } from './clientes';
import type { Medio } from './ventas';
import { cobrar } from './ventas';
import { Carrito } from './carrito';
import { agregarMovimiento, type Producto, type Unidad } from './productos';
import { normalizar } from './catalogo';
import { ahora } from './tiempo';
import { guardarAjuste, leerAjuste } from './ajustes';
import { nuevoId } from './ids';
import { REPO } from './actualizar';

export interface LineaPedido { producto_id: string; nombre: string; unidad: Unidad; cantidad: number; precio_unit: number; total: number }

export interface PedidoFamilia {
  id: string;
  cliente_id: string;
  nombre?: string;
  creado: string;
  lineas: LineaPedido[];
  total: number;
  forma: FormaFamilia;
  medio: Medio | null;
  estado: 'PENDIENTE' | 'TOMADO' | 'HECHO' | 'RECHAZADO';
  nota?: string | null;
}

export const TEXTO_FORMA: Record<FormaFamilia, string> = { PAGADO: 'Lo pago ahora', FIADO: 'Me lo fían', CASA: 'Para la casa' };

/** «Juan se llevó 2 productos: $ 5.200, fiado». */
export function textoPedido(p: PedidoFamilia, pesos: (n: number) => string): string {
  const n = p.lineas.length;
  const como = p.forma === 'FIADO' ? 'fiado' : p.forma === 'CASA' ? 'para la casa' : `pagado con ${(p.medio ?? 'EFECTIVO').toLowerCase()}`;
  return `${p.nombre ?? 'La familia'} se llevó ${n === 1 ? p.lineas[0].nombre : `${n} productos`}: ${pesos(p.total)}, ${como}`;
}

const marca = (id: string) => `[pedido ${id.slice(0, 8)}]`;

/**
 * Registra en este celular un pedido de la familia, dentro de la caja abierta. Si ya estaba registrado
 * (por ejemplo, se cortó la luz a la mitad y se vuelve a intentar), no lo repite. Devuelve el id de la venta (o null si fue «para la casa»).
 */
export async function aplicarPedidoFamilia(db: Db, quien: Usuario, turnoId: string, p: PedidoFamilia): Promise<string | null> {
  if (p.forma === 'CASA') {
    const [ya] = await db.consultar<{ n: number }>('select count(*) n from movimientos where motivo like ?', [`%${marca(p.id)}%`]);
    if (ya.n > 0) return null;
    await db.transaccion(async (db) => {
      for (const l of p.lineas) {
        const [x] = await db.consultar<{ costo: number | null }>('select costo from productos where id = ?', [l.producto_id]);
        await agregarMovimiento(db, { tipo: 'PERDIDA', productoId: l.producto_id, cantidad: -l.cantidad, costoUnit: x?.costo ?? null,
          usuarioId: quien.id, motivo: `Para la casa: ${p.nombre ?? 'familia'} ${marca(p.id)}` });
      }
    });
    return null;
  }
  const [ya] = await db.consultar<{ n: number }>('select count(*) n from ventas where id = ?', [p.id]);
  if (ya.n > 0) return p.id;
  const carrito = new Carrito();
  for (const l of p.lineas) {
    // con el precio que quedó en el pedido (el de la tienda en ese momento)
    const prod: Producto = { id: l.producto_id, nombre: l.nombre, codigo: null, categoriaId: null, unidad: l.unidad ?? 'UND',
      precioVenta: l.precio_unit, costo: null, stockMinimo: 0, activo: true, foto: null };
    carrito.agregar(prod, l.cantidad);
  }
  const total = carrito.total();
  const medio: Medio = p.forma === 'FIADO' ? 'FIADO' : (p.medio ?? 'EFECTIVO');
  const v = await cobrar(db, quien, turnoId, carrito, [{ medio, valor: total }], p.cliente_id,
    { id: p.id, sinRevisarStock: true, sinRevisarCupo: true, noTocarCarrito: true });
  return v.id;
}

// ---------- En el celular de familia ----------

export interface ProductoFamilia {
  id: string; nombre: string; codigo: string | null; codigo_paca: string | null; paca: number | null; precio_venta: number;
  precio_paca: number | null; unidad: Unidad; foto: string | null; activo: number; borrado: number; cambiado: string;
}

/** Hasta dónde se han bajado los productos (fecha de cambio y id). */
export async function cursorProductosFamilia(db: Db): Promise<{ desde: string; id: string | null }> {
  const [f] = await db.consultar<{ cambiado: string; id: string }>('select cambiado, id from familia_productos order by cambiado desc, id desc limit 1');
  return f ? { desde: f.cambiado, id: f.id } : { desde: '', id: null };
}

export async function guardarProductosFamilia(db: Db, filas: ProductoFamilia[]): Promise<void> {
  if (!filas.length) return;
  await db.transaccion(async (db) => {
    for (const f of filas) {
      await db.ejecutar(`insert into familia_productos (id, nombre, codigo, codigo_paca, paca, precio_venta, precio_paca, unidad, foto, activo, borrado, cambiado)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (id) do update set nombre = excluded.nombre, codigo = excluded.codigo,
        codigo_paca = excluded.codigo_paca, paca = excluded.paca, precio_venta = excluded.precio_venta, precio_paca = excluded.precio_paca,
        unidad = excluded.unidad, foto = excluded.foto, activo = excluded.activo, borrado = excluded.borrado, cambiado = excluded.cambiado`,
        [f.id, f.nombre, f.codigo, f.codigo_paca, f.paca, f.precio_venta, f.precio_paca, f.unidad ?? 'UND', f.foto, f.activo ?? 1, f.borrado ?? 0, f.cambiado]);
    }
  });
}

/** Los productos que se pueden llevar (activos), como «Producto» para buscarlos y escanearlos igual que en la tienda. */
export async function productosFamilia(db: Db): Promise<Producto[]> {
  const fs = await db.consultar<ProductoFamilia>('select * from familia_productos where borrado = 0 and activo = 1 order by nombre');
  return fs.map((f) => ({ id: f.id, nombre: f.nombre, codigo: f.codigo, categoriaId: null, unidad: f.unidad, precioVenta: f.precio_venta,
    costo: null, stockMinimo: 0, activo: true, foto: f.foto, paca: f.paca, codigoPaca: f.codigo_paca, precioPaca: f.precio_paca }));
}

export interface EnCola { id: string; lineas: { producto_id: string; cantidad: number }[]; forma: FormaFamilia; medio: Medio | null; total: number; nombres: string[] }

/** Lo que registró y todavía no llega a la nube (sin internet): se envía solo al volver. */
export async function encolarPedido(db: Db, p: Omit<EnCola, 'id'>): Promise<EnCola> {
  const x: EnCola = { ...p, id: nuevoId() };
  await db.ejecutar('insert into familia_cola (id, datos, creado) values (?, ?, ?)', [x.id, JSON.stringify(x), ahora()]);
  return x;
}
export async function colaFamilia(db: Db): Promise<(EnCola & { creado: string; error: string | null })[]> {
  const fs = await db.consultar<{ datos: string; creado: string; error: string | null }>('select datos, creado, error from familia_cola order by creado');
  return fs.map((f) => ({ ...(JSON.parse(f.datos) as EnCola), creado: f.creado, error: f.error }));
}
export const quitarDeCola = (db: Db, id: string) => db.ejecutar('delete from familia_cola where id = ?', [id]);
export const marcarErrorCola = (db: Db, id: string, error: string) => db.ejecutar('update familia_cola set error = ? where id = ?', [error, id]);

/** Este celular es de familia: queda atado a la persona (no entra con PIN ni ve nada más de la tienda). */
export async function unirCelularFamilia(db: Db, d: { tiendaId: string; tienda: string; clienteId: string; nombre: string }): Promise<void> {
  await guardarAjuste(db, 'tienda_id', d.tiendaId);
  await guardarAjuste(db, 'tienda', d.tienda);
  await guardarAjuste(db, 'rol_celular', 'FAMILIA');
  await guardarAjuste(db, 'familia_cliente', d.clienteId);
  await guardarAjuste(db, 'familia_nombre', d.nombre);
}
export async function esCelularDeFamilia(db: Db): Promise<boolean> {
  return (await leerAjuste(db, 'rol_celular')) === 'FAMILIA';
}
export async function datosFamilia(db: Db): Promise<{ tienda: string; nombre: string; clienteId: string }> {
  return { tienda: (await leerAjuste(db, 'tienda')) ?? '', nombre: (await leerAjuste(db, 'familia_nombre')) ?? '', clienteId: (await leerAjuste(db, 'familia_cliente')) ?? '' };
}

/** Busca sin tildes ni mayúsculas (para la lista de productos del celular de familia). */
export const coincide = (p: Producto, texto: string) => normalizar(p.nombre).includes(normalizar(texto));

/** Lo que va dentro del QR: la página de InvenLote (si lo escanean con la cámara, sale para descargar la app) con el código. */
export const enlaceQrFamilia = (codigo: string) => `https://${REPO.split('/')[0]}.github.io/${REPO.split('/')[1]}/?familia=${codigo}`;
/** El código de la tienda sacado de lo que se escaneó o escribió (el enlace completo o solo el código). */
export function codigoDeQr(texto: string): string {
  const t = texto.trim();
  const m = t.match(/[?&]familia=([A-Za-z0-9]+)/);
  return (m ? m[1] : t).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}


/** La dueña deshace un «para la casa»: los productos vuelven al inventario (una sola vez aunque se intente de nuevo). */
export async function deshacerCasa(db: Db, quien: Usuario, p: PedidoFamilia): Promise<void> {
  if (p.forma !== 'CASA') throw new Error('Solo se deshace lo que fue para la casa; lo demás se devuelve desde el historial de ventas');
  const marcaDeshecho = `[deshecho ${p.id.slice(0, 8)}]`;
  const [ya] = await db.consultar<{ n: number }>('select count(*) n from movimientos where motivo like ?', [`%${marcaDeshecho}%`]);
  if (ya.n > 0) return;
  await db.transaccion(async (db) => {
    for (const l of p.lineas) {
      const [x] = await db.consultar<{ costo: number | null }>('select costo from productos where id = ?', [l.producto_id]);
      await agregarMovimiento(db, { tipo: 'DEVOLUCION', productoId: l.producto_id, cantidad: l.cantidad, costoUnit: x?.costo ?? null,
        usuarioId: quien.id, motivo: `Se deshizo «para la casa» de ${p.nombre ?? 'la familia'} ${marcaDeshecho}` });
    }
  });
}
