import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, type ProductoConStock } from './productos';
import { Carrito } from './carrito';
import { anularVenta, cobrar, type Pago } from './ventas';
import { abrirTurno } from './turnos';
import { ganancia, masVendidos, ventasDelDia, ventasPorDia, ventasPorMedio } from './reportes';

let t: TiendaPrueba;
let arroz: ProductoConStock, leche: ProductoConStock;
let turno: string;

async function venderEl(dia: string, prod: ProductoConStock, cant: number, pago: Pago['medio'] = 'EFECTIVO') {
  const c = new Carrito();
  c.agregar(prod, cant);
  const v = await cobrar(t.db, t.cajera, turno, c, [{ medio: pago, valor: c.total() }]);
  await t.db.ejecutar('update ventas set fecha = ? where id = ?', [`${dia}T10:00:00.000-05:00`, v.id]);
  return v;
}

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 100);
  leche = await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 4000, costo: 3200 }, 100);
  turno = (await abrirTurno(t.db, t.cajera, 0)).id;
  await venderEl('2026-12-01', arroz, 2);           // 5.000
  await venderEl('2026-12-01', leche, 1, 'NEQUI');  // 4.000
  await venderEl('2026-12-02', arroz, 4);           // 10.000
  const anulada = await venderEl('2026-12-03', leche, 5); // 20.000 anulada
  await anularVenta(t.db, t.dueno, anulada.id, 'prueba');
  await venderEl('2026-12-03', leche, 2);           // 8.000
});

describe('reportes', () => {
  it('ventas por día sin las anuladas', async () => {
    expect(await ventasPorDia(t.db, '2026-12-01', '2026-12-03')).toEqual([
      { dia: '2026-12-01', total: 9000, cantidad: 2 },
      { dia: '2026-12-02', total: 10000, cantidad: 1 },
      { dia: '2026-12-03', total: 8000, cantidad: 1 },
    ]);
  });
  it('solo cuenta el rango pedido', async () => {
    expect(await ventasPorDia(t.db, '2026-12-02', '2026-12-02')).toEqual([{ dia: '2026-12-02', total: 10000, cantidad: 1 }]);
  });
  it('ventas por medio de pago', async () => {
    expect(await ventasPorMedio(t.db, '2026-12-01', '2026-12-03')).toEqual([
      { medio: 'EFECTIVO', total: 23000 },
      { medio: 'NEQUI', total: 4000 },
    ]);
  });
  it('más vendidos por valor', async () => {
    expect(await masVendidos(t.db, '2026-12-01', '2026-12-03')).toEqual([
      { productoId: arroz.id, nombre: 'Arroz', cantidad: 6, total: 15000 },
      { productoId: leche.id, nombre: 'Leche', cantidad: 3, total: 12000 },
    ]);
  });
  it('ganancia con el costo del momento de la venta', async () => {
    expect(await ganancia(t.db, t.dueno, '2026-12-01', '2026-12-03')).toEqual({ ventas: 27000, costo: 21600, ganancia: 5400, sinCosto: 0 });
  });
  it('la cajera sin permiso no ve ganancias', async () => {
    await expect(ganancia(t.db, t.cajera, '2026-12-01', '2026-12-03')).rejects.toThrow('No tiene permiso para ver ganancias');
  });
});

describe('ventas del día', () => {
  it('lista las ventas del día con su estado, la más nueva primero', async () => {
    const l = await ventasDelDia(t.db, '2026-12-03');
    expect(l.map((v) => [v.total, v.anulada])).toEqual([[8000, false], [20000, true]]);
    expect(l[0].usuario).toBe('Ana');
  });
});
