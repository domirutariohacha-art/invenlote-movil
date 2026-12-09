import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, stockDe, type ProductoConStock } from './productos';
import { abrirTurno, cerrarTurno, resumenTurno } from './turnos';
import { Carrito } from './carrito';
import { anularVenta, cobrar } from './ventas';
import { guardarCliente, saldoCliente } from './clientes';
import { devolver, paraDevolver, porQueNoCorregir } from './devoluciones';
import { guardarAjuste } from './ajustes';

let t: TiendaPrueba;
let leche: ProductoConStock, pan: ProductoConStock;
beforeEach(async () => {
  t = await tiendaPrueba();
  leche = await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 4000, costo: 3000 }, 10);
  pan = await guardarProducto(t.db, t.dueno, { nombre: 'Pan', precioVenta: 500, costo: 300 }, 20);
});
const vender = async (quien = t.cajera, turnoId: string, pagos: Parameters<typeof cobrar>[4] = [{ medio: 'EFECTIVO', valor: 9000 }], clienteId: string | null = null) => {
  const c = new Carrito();
  c.agregar(leche, 2);
  c.agregar(pan, 2);
  return cobrar(t.db, quien, turnoId, c, pagos, clienteId);
};

describe('devolver una parte de la venta', () => {
  it('la plata sale de la caja abierta, el producto vuelve al inventario y no se puede devolver más de lo vendido', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 10000);
    const v = await vender(t.cajera, tu.id);
    expect((await resumenTurno(t.db, tu.id)).efectivoEsperado).toBe(19000);
    const r = await devolver(t.db, t.cajera, { ventaId: v.id, turnoId: tu.id, medio: 'EFECTIVO', motivo: 'Se equivocó de leche',
      lineas: [{ productoId: leche.id, cantidad: 1 }] });
    expect(r.total).toBe(4000);
    const res = await resumenTurno(t.db, tu.id);
    expect(res.efectivoEsperado).toBe(15000); // sale de la caja: cuadra
    expect(res.ventas).toBe(5000);
    expect(res.cantidadVentas).toBe(1); // la devolución no cuenta como otra venta
    expect(await stockDe(t.db, leche.id)).toBe(9); // 10 − 2 + 1
    expect((await paraDevolver(t.db, v.id)).lineas.find((l) => l.productoId === leche.id)?.devuelto).toBe(1);
    await expect(devolver(t.db, t.cajera, { ventaId: v.id, turnoId: tu.id, medio: 'EFECTIVO', motivo: 'x', lineas: [{ productoId: leche.id, cantidad: 2 }] }))
      .rejects.toThrow('solo se pueden devolver 1');
  });

  it('si vino dañado no vuelve al inventario (queda como pérdida); si era fiado, se le baja de la deuda', async () => {
    const ana = await guardarCliente(t.db, t.dueno, { nombre: 'Doña Ana', cupo: 50000 });
    const tu = await abrirTurno(t.db, t.cajera, 0);
    const v = await vender(t.cajera, tu.id, [{ medio: 'FIADO', valor: 9000 }], ana.id);
    expect(await saldoCliente(t.db, ana.id)).toBe(9000);
    await devolver(t.db, t.cajera, { ventaId: v.id, turnoId: tu.id, medio: 'FIADO', motivo: 'Venía vencida',
      lineas: [{ productoId: leche.id, cantidad: 1, danado: true }] });
    expect(await saldoCliente(t.db, ana.id)).toBe(5000);
    expect(await stockDe(t.db, leche.id)).toBe(8); // no volvió al inventario
    expect((await resumenTurno(t.db, tu.id)).efectivoEsperado).toBe(0);
  });

  it('una venta de contado no se puede devolver como fiado', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 0);
    const v = await vender(t.cajera, tu.id);
    await expect(devolver(t.db, t.cajera, { ventaId: v.id, turnoId: tu.id, medio: 'FIADO', motivo: 'x', lineas: [{ productoId: pan.id, cantidad: 1 }] }))
      .rejects.toThrow('no fue fiada');
  });
});

describe('quién corrige', () => {
  it('la tendera corrige su venta del turno abierto hasta 30 minutos; después, o de un turno cerrado, la administradora', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 0);
    const v = await vender(t.cajera, tu.id);
    const ahora = Date.parse(v.fecha);
    expect(await porQueNoCorregir(t.db, t.cajera, v.id, ahora + 10 * 60_000)).toBeNull();
    expect(await porQueNoCorregir(t.db, t.cajera, v.id, ahora + 31 * 60_000)).toContain('más de 30 minutos');
    expect(await porQueNoCorregir(t.db, t.dueno, v.id, ahora + 5 * 3600_000)).toBeNull();
    await anularVenta(t.db, t.cajera, v.id, 'Cobré dos veces', ahora + 60_000);
    expect(await stockDe(t.db, leche.id)).toBe(10);
    expect(await porQueNoCorregir(t.db, t.cajera, v.id, ahora + 2 * 60_000)).toBe('Esa venta ya está anulada');
    const v2 = await vender(t.cajera, tu.id);
    await cerrarTurno(t.db, t.cajera, tu.id, 9000);
    expect(await porQueNoCorregir(t.db, t.cajera, v2.id, Date.parse(v2.fecha) + 60_000)).toContain('turno ya cerrado');
  });

  it('la tendera no corrige ventas de otra persona; en el celular de la tendera la administradora tampoco', async () => {
    const delDueno = await abrirTurno(t.db, t.dueno, 0);
    const v = await vender(t.dueno, delDueno.id);
    expect(await porQueNoCorregir(t.db, t.cajera, v.id, Date.parse(v.fecha))).toContain('sus propias ventas');
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    expect(await porQueNoCorregir(t.db, t.dueno, v.id, Date.parse(v.fecha))).toContain('celular de la administradora');
  });
});
