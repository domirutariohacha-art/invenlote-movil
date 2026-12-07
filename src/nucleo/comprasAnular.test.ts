import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { buscarProducto, guardarProducto, stockDe, type ProductoConStock } from './productos';
import { anularCompra, guardarProveedor, lineasDeCompra, listarCompras, registrarCompra } from './compras';
import { cuentasPorPagar } from './cartera';
import { lotesDe } from './lotes';
import { ahora, dia } from './tiempo';

let t: TiendaPrueba;
let arroz: ProductoConStock;
let prov: string;

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
  prov = (await guardarProveedor(t.db, t.dueno, { nombre: 'Distribuidora', plazoDias: 15 })).id;
});
const hoy = () => dia(ahora());

describe('anular y corregir compras', () => {
  it('anular resta lo que sumó y deja el costo de antes; queda en el historial como anulada', async () => {
    const c = await registrarCompra(t.db, t.dueno, { proveedorId: prov, factura: 'F1', forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 24, costoUnit: 2400 }] });
    expect(await stockDe(t.db, arroz.id)).toBe(34);
    await anularCompra(t.db, t.dueno, c.id, 'Mal registrada');
    expect(await stockDe(t.db, arroz.id)).toBe(10);
    expect((await buscarProducto(t.db, t.dueno, arroz.id)).costo).toBe(2000);
    const [l] = await listarCompras(t.db, t.dueno, hoy(), hoy());
    expect(l.anulada).toBeTruthy();
    expect(l.motivoAnulacion).toBe('Mal registrada');
    await expect(anularCompra(t.db, t.dueno, c.id, 'otra vez')).rejects.toThrow('ya está anulada');
  });

  it('una compra a crédito anulada ya no es cuenta por pagar', async () => {
    const c = await registrarCompra(t.db, t.dueno, { proveedorId: prov, forma: 'CREDITO', lineas: [{ productoId: arroz.id, cantidad: 2, costoUnit: 2000 }] });
    expect((await cuentasPorPagar(t.db, t.dueno, hoy())).length).toBe(1);
    await anularCompra(t.db, t.dueno, c.id, 'x');
    expect((await cuentasPorPagar(t.db, t.dueno, hoy())).length).toBe(0);
  });

  it('anular también saca lo del lote con fecha', async () => {
    const c = await registrarCompra(t.db, t.dueno, { proveedorId: prov, forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 5, costoUnit: 2000, vence: '2027-01-31' }] });
    expect((await lotesDe(t.db, arroz.id)).lotes.length).toBe(1);
    await anularCompra(t.db, t.dueno, c.id, 'x');
    expect((await lotesDe(t.db, arroz.id)).lotes.length).toBe(0);
  });

  it('«ya estaba contado» guarda el costo pero no suma unidades', async () => {
    await registrarCompra(t.db, t.dueno, { proveedorId: prov, forma: 'CONTADO', yaContada: true, lineas: [{ productoId: arroz.id, cantidad: 24, costoUnit: 2300 }] });
    expect(await stockDe(t.db, arroz.id)).toBe(10);
    expect((await buscarProducto(t.db, t.dueno, arroz.id)).costo).toBe(2300);
  });

  it('corregir: la nueva reemplaza a la vieja y el inventario queda exacto', async () => {
    const c = await registrarCompra(t.db, t.dueno, { proveedorId: prov, factura: 'F2', forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 240, costoUnit: 2000 }] });
    expect((await lineasDeCompra(t.db, t.dueno, c.id))[0].cantidad).toBe(240);
    await registrarCompra(t.db, t.dueno, { proveedorId: prov, factura: 'F2', forma: 'CONTADO', reemplaza: c.id, lineas: [{ productoId: arroz.id, cantidad: 24, costoUnit: 2000 }] });
    expect(await stockDe(t.db, arroz.id)).toBe(34);
    const lista = await listarCompras(t.db, t.dueno, hoy(), hoy());
    expect(lista.filter((x) => !x.anulada).length).toBe(1);
    expect(lista.find((x) => x.id === c.id)?.motivoAnulacion).toBe('Corregida');
  });
});
