import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, type ProductoConStock } from './productos';
import { Carrito } from './carrito';
import { anularVenta, cobrar } from './ventas';
import { abrirTurno, cerrarTurno, resumenTurno, turnoAbierto, turnosAbiertosDeOtros } from './turnos';
import { ventasSinEnviar } from './sincronizar';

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

describe('turnos que otra persona dejó abiertos', () => {
  it('la administradora los ve y los cierra contando la plata; la cajera no los ve', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 50000);
    await vender(tu.id, 2, [{ medio: 'EFECTIVO', valor: 20000 }]);
    expect(await turnosAbiertosDeOtros(t.db, t.cajera)).toEqual([]);
    const otros = await turnosAbiertosDeOtros(t.db, t.dueno);
    expect(otros.map((x) => [x.id, x.nombre])).toEqual([[tu.id, 'Ana']]);
    const r = await cerrarTurno(t.db, t.dueno, tu.id, 70000, 'Lo cerró Dueña: perdió el celular');
    expect(r.diferencia).toBe(0);
    expect(await turnosAbiertosDeOtros(t.db, t.dueno)).toEqual([]);
    // su propio turno abierto no sale en la lista
    await abrirTurno(t.db, t.dueno, 0);
    expect(await turnosAbiertosDeOtros(t.db, t.dueno)).toEqual([]);
  });
});

describe('aviso de ventas sin enviar', () => {
  it('avisa solo cuando hay ventas que llevan horas sin llegar a la nube', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 0);
    expect(await ventasSinEnviar(t.db)).toBeNull();
    await vender(tu.id, 1, [{ medio: 'EFECTIVO', valor: 10000 }]);
    expect(await ventasSinEnviar(t.db)).toBeNull(); // recién hecha: todavía no
    const en7h = Date.now() + 7 * 3600_000;
    expect((await ventasSinEnviar(t.db, en7h))?.n).toBe(1);
    await t.db.ejecutar('update ventas set pendiente = 0');
    expect(await ventasSinEnviar(t.db, en7h)).toBeNull(); // ya se enviaron
  });
});

describe('vender en la caja de la cajera', () => {
  it('la administradora vende en la caja abierta de la cajera: la venta queda a su nombre y la caja cuadra', async () => {
    const tu = await abrirTurno(t.db, t.cajera, 50000);
    const c = new Carrito();
    c.agregar(p, 2);
    const v = await cobrar(t.db, t.dueno, tu.id, c, [{ medio: 'EFECTIVO', valor: 20000 }]);
    const [f] = await t.db.consultar<{ usuario_id: string; turno_id: string }>('select usuario_id, turno_id from ventas where id = ?', [v.id]);
    expect(f).toEqual({ usuario_id: t.dueno.id, turno_id: tu.id });
    expect((await resumenTurno(t.db, tu.id)).efectivoEsperado).toBe(70000);
    expect((await cerrarTurno(t.db, t.cajera, tu.id, 70000)).diferencia).toBe(0);
    // cerrada la caja, ya no se puede vender en ella
    const c2 = new Carrito();
    c2.agregar(p, 1);
    await expect(cobrar(t.db, t.dueno, tu.id, c2, [{ medio: 'EFECTIVO', valor: 10000 }])).rejects.toThrow('Esa caja ya se cerró');
  });
  it('la cajera no puede vender en la caja de otra persona', async () => {
    const delDueno = await abrirTurno(t.db, t.dueno, 0);
    const c = new Carrito();
    c.agregar(p, 1);
    await expect(cobrar(t.db, t.cajera, delDueno.id, c, [{ medio: 'EFECTIVO', valor: 10000 }])).rejects.toThrow('Solo puede vender en su propia caja');
  });
});
