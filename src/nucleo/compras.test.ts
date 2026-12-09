import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { ajustarInventario, buscarProducto, guardarProducto, stockDe, type ProductoConStock } from './productos';
import { guardarProveedor, listarCompras, listarProveedores, registrarCompra } from './compras';
import { cambiarPermisos } from './usuarios';
import { Permiso } from './permisos';
import { guardarAjuste } from './ajustes';

let t: TiendaPrueba;
let arroz: ProductoConStock, leche: ProductoConStock;

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
  leche = await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 4200, costo: 3500 }, 2);
});

describe('compras', () => {
  it('una compra de contado sube el stock y deja el costo promedio', async () => {
    const pr = await guardarProveedor(t.db, t.dueno, { nombre: 'Distribuidora Costa', plazoDias: 15 });
    const c = await registrarCompra(t.db, t.dueno, { proveedorId: pr.id, factura: 'FV-101', forma: 'CONTADO', lineas: [
      { productoId: arroz.id, cantidad: 24, costoUnit: 2100 }, { productoId: leche.id, cantidad: 12, costoUnit: 3400 }] });
    expect(c.total).toBe(24 * 2100 + 12 * 3400);
    expect(c.vence).toBeNull();
    expect(await stockDe(t.db, arroz.id)).toBe(34);
    expect((await buscarProducto(t.db, t.dueno, arroz.id)).costo).toBe(2071); // promedio: (10 × 2.000 + 24 × 2.100) ÷ 34
  });

  it('a crédito vence según el plazo del proveedor', async () => {
    const pr = await guardarProveedor(t.db, t.dueno, { nombre: 'Postobón', plazoDias: 30 });
    const c = await registrarCompra(t.db, t.dueno, { proveedorId: pr.id, factura: '9', forma: 'CREDITO', lineas: [
      { productoId: leche.id, cantidad: 1, costoUnit: 3500 }] });
    const dias = (Date.parse(c.vence!) - Date.parse(c.fecha.slice(0, 10))) / 86400000;
    expect(dias).toBe(30);
  });

  it('la cajera necesita el permiso y estar en el celular de la administradora', async () => {
    const pr = await guardarProveedor(t.db, t.dueno, { nombre: 'X' });
    const compra = { proveedorId: pr.id, forma: 'CONTADO' as const, lineas: [{ productoId: arroz.id, cantidad: 1, costoUnit: 1 }] };
    await expect(registrarCompra(t.db, t.cajera, compra)).rejects.toThrow('No tiene permiso para registrar compras');
    const c = await cambiarPermisos(t.db, t.dueno, t.cajera.id, [Permiso.REGISTRAR_COMPRAS]);
    await registrarCompra(t.db, c, compra);
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(registrarCompra(t.db, t.dueno, compra)).rejects.toThrow('Esto solo se puede hacer en el celular de la administradora');
  });

  it('valida las líneas', async () => {
    const pr = await guardarProveedor(t.db, t.dueno, { nombre: 'X' });
    await expect(registrarCompra(t.db, t.dueno, { proveedorId: pr.id, forma: 'CONTADO', lineas: [] })).rejects.toThrow('Agregue al menos un producto');
    await expect(registrarCompra(t.db, t.dueno, { proveedorId: pr.id, forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 0, costoUnit: 1 }] }))
      .rejects.toThrow('La cantidad de Arroz debe ser mayor que cero');
  });

  it('lista compras y proveedores', async () => {
    const pr = await guardarProveedor(t.db, t.dueno, { nombre: 'Distribuidora Costa' });
    await registrarCompra(t.db, t.dueno, { proveedorId: pr.id, forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 2, costoUnit: 2000 }] });
    const l = await listarCompras(t.db, t.dueno, '2000-01-01', '2100-01-01');
    expect(l.map((c) => [c.proveedor, c.total])).toEqual([['Distribuidora Costa', 4000]]);
    expect((await listarProveedores(t.db)).map((p) => p.nombre)).toEqual(['Distribuidora Costa']);
  });
});

describe('ajuste de inventario', () => {
  it('deja el stock en lo contado', async () => {
    await ajustarInventario(t.db, t.dueno, arroz.id, 7, 'Conteo del sábado');
    expect(await stockDe(t.db, arroz.id)).toBe(7);
    await ajustarInventario(t.db, t.dueno, arroz.id, 12.5, 'Llegó un bulto');
    expect(await stockDe(t.db, arroz.id)).toBe(12.5);
  });
  it('pide motivo y permiso', async () => {
    await expect(ajustarInventario(t.db, t.dueno, arroz.id, 7, ' ')).rejects.toThrow('Escriba el motivo del ajuste');
    await expect(ajustarInventario(t.db, t.cajera, arroz.id, 7, 'x')).rejects.toThrow('No tiene permiso para editar productos');
    await expect(ajustarInventario(t.db, t.dueno, arroz.id, -1, 'x')).rejects.toThrow('Lo contado no puede ser negativo');
  });
});

describe('código del proveedor', () => {
  it('se recuerda por producto y por proveedor, y no se pisa con el de otro proveedor', async () => {
    const a = await guardarProveedor(t.db, t.dueno, { nombre: 'Distribuidora Costa', plazoDias: 0 });
    const b = await guardarProveedor(t.db, t.dueno, { nombre: 'Mayorista Uribia', plazoDias: 0 });
    await registrarCompra(t.db, t.dueno, { proveedorId: a.id, forma: 'CONTADO', lineas: [
      { productoId: arroz.id, cantidad: 25, costoUnit: 2000, codigoProveedor: ' 778 631 ', unidadesProveedor: 25 }] });
    await registrarCompra(t.db, t.dueno, { proveedorId: b.id, forma: 'CONTADO', lineas: [
      { productoId: arroz.id, cantidad: 1, costoUnit: 2000, codigoProveedor: 'AR-1' }] });
    const p = await buscarProducto(t.db, t.dueno, arroz.id);
    expect(p.codProveedor).toEqual({ [a.id]: { c: '778631', u: 25 }, [b.id]: { c: 'AR-1', u: 1 } });
    const [f] = await t.db.consultar<{ pendiente: number }>('select pendiente from productos where id = ?', [arroz.id]);
    expect(f.pendiente).toBe(1);
  });
});
