import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { faltantes, guardarCategoria, guardarProducto, listarCategorias, listarProductos, stockDe } from './productos';
import { cambiarPermisos } from './usuarios';
import { Permiso } from './permisos';

let t: TiendaPrueba;
beforeEach(async () => { t = await tiendaPrueba(); });

describe('productos', () => {
  it('crear con stock inicial deja ese stock', async () => {
    const p = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz Diana 500 g', precioVenta: 2500, costo: 2000 }, 10);
    expect(await stockDe(t.db, p.id)).toBe(10);
    expect(p.unidad).toBe('UND');
  });

  it('un cajero sin permiso no crea productos', async () => {
    await expect(guardarProducto(t.db, t.cajera, { nombre: 'X', precioVenta: 1 }))
      .rejects.toThrow('No tiene permiso para editar productos');
    const c = await cambiarPermisos(t.db, t.dueno, t.cajera.id, [Permiso.EDITAR_PRODUCTOS]);
    await guardarProducto(t.db, c, { nombre: 'X', precioVenta: 1 });
  });

  it('el cajero no ve el precio de compra', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 3);
    const [deCajera] = await listarProductos(t.db, t.cajera);
    expect(deCajera.costo).toBeNull();
    expect(deCajera.stock).toBe(3);
    const [deDueno] = await listarProductos(t.db, t.dueno);
    expect(deDueno.costo).toBe(2000);
  });

  it('no deja códigos de barras repetidos', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'A', precioVenta: 1, codigo: '770' });
    await expect(guardarProducto(t.db, t.dueno, { nombre: 'B', precioVenta: 1, codigo: '770' }))
      .rejects.toThrow('Ya existe un producto con el código 770');
  });

  it('editar conserva el id y no cambia el stock', async () => {
    const p = await guardarProducto(t.db, t.dueno, { nombre: 'Panela', precioVenta: 2000 }, 4);
    const e = await guardarProducto(t.db, t.dueno, { ...p, precioVenta: 2200 });
    expect(e.id).toBe(p.id);
    expect(e.precioVenta).toBe(2200);
    expect(await stockDe(t.db, p.id)).toBe(4);
  });

  it('valida nombre y precio', async () => {
    await expect(guardarProducto(t.db, t.dueno, { nombre: ' ', precioVenta: 1 })).rejects.toThrow('Escriba el nombre');
    await expect(guardarProducto(t.db, t.dueno, { nombre: 'A', precioVenta: 0 })).rejects.toThrow('El precio de venta debe ser mayor que cero');
  });

  it('faltantes lista los que están en o bajo el mínimo', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 3000, stockMinimo: 5 }, 5);
    await guardarProducto(t.db, t.dueno, { nombre: 'Pan', precioVenta: 500, stockMinimo: 5 }, 9);
    expect((await faltantes(t.db, t.dueno)).map((p) => p.nombre)).toEqual(['Leche']);
  });

  it('categorías', async () => {
    const c = await guardarCategoria(t.db, t.dueno, { nombre: 'Granos' });
    const p = await guardarProducto(t.db, t.dueno, { nombre: 'Frijol', precioVenta: 4000, categoriaId: c.id, unidad: 'LB' });
    expect((await listarCategorias(t.db)).map((x) => x.nombre)).toEqual(['Granos']);
    expect(p.categoriaId).toBe(c.id);
  });
});
