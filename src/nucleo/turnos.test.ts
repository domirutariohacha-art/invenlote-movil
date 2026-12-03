import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, type ProductoConStock } from './productos';
import { Carrito } from './carrito';
import { anularVenta, cobrar } from './ventas';
import { abrirTurno, cerrarTurno, resumenTurno, turnoAbierto } from './turnos';

let t: TiendaPrueba;
let p: ProductoConStock;
beforeEach(async () => {
  t = await tiendaPrueba();
  p = await guardarProducto(t.db, t.dueno, { nombre: 'Gaseosa', precioVenta: 10000 }, 100);
});

const vender = async (turnoId: string, cant: number, pagos: Parameters<typeof cobrar>[4]) => {
  const c = new Carrito();
  c.agregar(p, cant);
  return cobrar(t.db, t.cajera, turnoId, c, pagos);
};

describe('turnos', () => {
  it('efectivo esperado = base + efectivo de las ventas', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 50000);
    await vender(tu.id, 3, [{ medio: 'EFECTIVO', valor: 50000 }]); // 30.000 con vueltas 20.000
    await vender(tu.id, 1, [{ medio: 'NEQUI', valor: 10000 }]);
    const r = await resumenTurno(t.db, tu.id);
    expect(r.efectivoEsperado).toBe(80000);
    expect(r.ventas).toBe(40000);
    expect(r.cantidadVentas).toBe(2);
    expect(r.porMedio.EFECTIVO).toBe(30000);
    expect(r.porMedio.NEQUI).toBe(10000);
  });

  it('al cerrar calcula la diferencia y el turno queda cerrado', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 50000);
    await vender(tu.id, 3, [{ medio: 'EFECTIVO', valor: 30000 }]);
    const r = await cerrarTurno(t.db, t.cajera, tu.id, 79000, 'faltó una moneda');
    expect(r.diferencia).toBe(-1000);
    expect(await turnoAbierto(t.db, t.cajera)).toBeNull();
    await expect(cerrarTurno(t.db, t.cajera, tu.id, 0)).rejects.toThrow('Ese turno ya está cerrado');
  });

  it('no se abren dos turnos', async () => {
    await abrirTurno(t.db, t.cajera, 0);
    await expect(abrirTurno(t.db, t.cajera, 0)).rejects.toThrow('Ya tiene un turno abierto');
  });

  it('las ventas anuladas no cuentan', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 0);
    const v = await vender(tu.id, 2, [{ medio: 'EFECTIVO', valor: 20000 }]);
    await anularVenta(t.db, t.dueno, v.id, 'devolución');
    const r = await resumenTurno(t.db, tu.id);
    expect(r.ventas).toBe(0);
    expect(r.efectivoEsperado).toBe(0);
    expect(r.anuladas).toBe(1);
  });

  it('una cajera no cierra el turno de otra persona', async () => {
    const tu = await abrirTurno(t.db, t.dueno, 0);
    await expect(cerrarTurno(t.db, t.cajera, tu.id, 0)).rejects.toThrow('Solo quien abrió el turno o un administrador lo puede cerrar');
  });
});
