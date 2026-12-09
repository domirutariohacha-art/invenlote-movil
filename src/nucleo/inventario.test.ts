import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { ajustarInventario, guardarCategoria, guardarProducto, listarCategorias, type ProductoConStock } from './productos';
import { borrarCategoria, kardex, valorInventario } from './inventario';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abrirTurno } from './turnos';
import { guardarAjuste } from './ajustes';

let t: TiendaPrueba;
let arroz: ProductoConStock;

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
});

describe('kárdex', () => {
  it('muestra cada entrada y salida con el saldo, la más nueva arriba', async () => {
    const turno = (await abrirTurno(t.db, t.cajera, 0)).id;
    const c = new Carrito();
    c.agregar(arroz, 3);
    await cobrar(t.db, t.cajera, turno, c, [{ medio: 'EFECTIVO', valor: 7500 }]);
    await ajustarInventario(t.db, t.dueno, arroz.id, 6, 'se dañó uno');
    const k = await kardex(t.db, arroz.id);
    expect(k.map((m) => [m.tipo, m.cantidad, m.saldo])).toEqual([['AJUSTE', -1, 6], ['VENTA', -3, 7], ['INICIAL', 10, 10]]);
    expect(k[1].usuario).toBe('Ana');
    expect(k[0].motivo).toBe('se dañó uno');
  });
});

describe('valor del inventario', () => {
  it('suma lo que hay por su costo y por su precio', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 4000, costo: 3000 }, 2);
    expect(await valorInventario(t.db, t.dueno)).toEqual({ costo: 10 * 2000 + 2 * 3000, venta: 10 * 2500 + 2 * 4000, productos: 2, sinCosto: 0 });
  });
  it('cuenta los productos que no tienen costo', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'Pan', precioVenta: 500 }, 4);
    expect((await valorInventario(t.db, t.dueno)).sinCosto).toBe(1);
  });
  it('la cajera sin permiso no lo ve, ni nadie en el celular de la tendera', async () => {
    await expect(valorInventario(t.db, t.cajera)).rejects.toThrow('No tiene permiso para ver costos');
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(valorInventario(t.db, t.dueno)).rejects.toThrow('Esto solo se puede hacer en el celular de la administradora');
  });
});

describe('categorías', () => {
  it('se borra una categoría vacía y los productos no quedan huérfanos', async () => {
    const g = await guardarCategoria(t.db, t.dueno, { nombre: 'Granos' });
    const v = await guardarCategoria(t.db, t.dueno, { nombre: 'Varios' });
    await guardarProducto(t.db, t.dueno, { ...arroz, categoriaId: g.id });
    await expect(borrarCategoria(t.db, t.dueno, g.id)).rejects.toThrow('Granos tiene 1 producto: muévalo a otra categoría antes de borrarla');
    await borrarCategoria(t.db, t.dueno, v.id);
    expect((await listarCategorias(t.db)).map((c) => c.nombre)).toEqual(['Granos']);
  });
  it('lista cuántos productos tiene cada una', async () => {
    const g = await guardarCategoria(t.db, t.dueno, { nombre: 'Granos' });
    await guardarProducto(t.db, t.dueno, { ...arroz, categoriaId: g.id });
    expect((await listarCategorias(t.db)).map((c) => [c.nombre, c.productos])).toEqual([['Granos', 1]]);
  });
  it('no deja nombres repetidos', async () => {
    await guardarCategoria(t.db, t.dueno, { nombre: 'Granos' });
    await expect(guardarCategoria(t.db, t.dueno, { nombre: 'granos ' })).rejects.toThrow('Ya existe la categoría «Granos»');
  });
});

describe('borrar producto', () => {
  it('deja de salir en la lista y su código queda libre', async () => {
    const { tiendaPrueba } = await import('./pruebas/tienda');
    const { borrarProducto, guardarProducto, listarProductos } = await import('./productos');
    const t = await tiendaPrueba();
    const p = await guardarProducto(t.db, t.dueno, { nombre: 'Nada', codigo: '0', precioVenta: 100 });
    await borrarProducto(t.db, t.dueno, p.id);
    expect((await listarProductos(t.db, t.dueno)).some((x) => x.id === p.id)).toBe(false);
    await guardarProducto(t.db, t.dueno, { nombre: 'Otro', codigo: '0', precioVenta: 100 }); // el código ya no está ocupado
    await expect(borrarProducto(t.db, t.cajera, p.id)).rejects.toThrow('No tiene permiso');
  });
});

describe('revisar precios', () => {
  it('marca los de relleno, los que pierden y los que ganan poco', async () => {
    const { revisarPrecio } = await import('./precios');
    expect(revisarPrecio(100, null)).toBe('relleno');
    expect(revisarPrecio(100, 3750)).toBe('relleno');
    expect(revisarPrecio(2000, 2417)).toBe('pierde');
    expect(revisarPrecio(6000, 5600)).toBe('poco');
    expect(revisarPrecio(5000, 3750)).toBeNull();
    expect(revisarPrecio(1300, null)).toBeNull();
  });
});
