import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { buscarProducto, guardarProducto, ponerCosto, productosParaCostos } from './productos';
import { guardarProveedor, registrarCompra } from './compras';

let t: TiendaPrueba;
beforeEach(async () => { t = await tiendaPrueba(); });

describe('costos aproximados (≈)', () => {
  it('se pone aproximado y la primera compra real lo reemplaza (no lo promedia)', async () => {
    const p = await guardarProducto(t.db, t.dueno, { nombre: 'Oreo', precioVenta: 1300 }, 30);
    await ponerCosto(t.db, t.dueno, p.id, 1040, true);
    let x = await buscarProducto(t.db, t.dueno, p.id);
    expect(x.costo).toBe(1040);
    expect(x.costoAprox).toBe(true);
    const pr = await guardarProveedor(t.db, t.dueno, { nombre: 'Dist' });
    await registrarCompra(t.db, t.dueno, { proveedorId: pr.id, forma: 'CONTADO', lineas: [{ productoId: p.id, cantidad: 12, costoUnit: 950 }] });
    x = await buscarProducto(t.db, t.dueno, p.id);
    expect(x.costo).toBe(950);
    expect(x.costoAprox).toBe(false);
  });

  it('el avance cuenta solo los costos reales', async () => {
    const a = await guardarProducto(t.db, t.dueno, { nombre: 'A', precioVenta: 1000 });
    await guardarProducto(t.db, t.dueno, { nombre: 'B', precioVenta: 1000, costo: 800 });
    const antes = await productosParaCostos(t.db, t.dueno, '2000-01-01');
    await ponerCosto(t.db, t.dueno, a.id, 800, true);
    const d = await productosParaCostos(t.db, t.dueno, '2000-01-01');
    expect(d.reales).toBe(antes.reales);
    await ponerCosto(t.db, t.dueno, a.id, 820, false);
    expect((await productosParaCostos(t.db, t.dueno, '2000-01-01')).reales).toBe(antes.reales + 1);
  });

  it('al editar el producto y cambiar el costo, deja de ser aproximado', async () => {
    const p = await guardarProducto(t.db, t.dueno, { nombre: 'C', precioVenta: 1000 });
    await ponerCosto(t.db, t.dueno, p.id, 800, true);
    const x = await buscarProducto(t.db, t.dueno, p.id);
    await guardarProducto(t.db, t.dueno, { ...x, costo: 780 });
    expect((await buscarProducto(t.db, t.dueno, p.id)).costoAprox).toBe(false);
    await ponerCosto(t.db, t.dueno, p.id, 800, true);
    const y = await buscarProducto(t.db, t.dueno, p.id);
    await guardarProducto(t.db, t.dueno, { ...y, nombre: 'C2' }); // otro cambio: sigue aproximado
    expect((await buscarProducto(t.db, t.dueno, p.id)).costoAprox).toBe(true);
  });
});
