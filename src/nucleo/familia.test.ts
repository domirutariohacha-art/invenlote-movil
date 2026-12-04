import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto } from './productos';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abrirTurno, resumenTurno } from './turnos';
import { abonar, guardarCliente, movimientosCliente, saldoCliente } from './clientes';
import { listarFamilia, ponerTopeFamilia, registrarRetiro, resumenFamilia } from './familia';
import { guardarAjuste } from './ajustes';
import { dia, ahora } from './tiempo';

let t: TiendaPrueba;
let turno: string;
const HOY = dia(ahora());
const MES = HOY.slice(0, 7);

beforeEach(async () => {
  t = await tiendaPrueba();
  turno = (await abrirTurno(t.db, t.cajera, 100000)).id;
});

describe('cambio de retiros', () => {
  it('la familia compra o fía como cualquier cliente y se ve aparte', async () => {
    const hija = await guardarCliente(t.db, t.dueno, { nombre: 'Hija', familia: true, cupo: 200000 });
    await guardarCliente(t.db, t.dueno, { nombre: 'Vecino', cupo: 0 });
    expect((await listarFamilia(t.db)).map((p) => p.nombre)).toEqual(['Hija']);
    const gaseosa = await guardarProducto(t.db, t.dueno, { nombre: 'Gaseosa', precioVenta: 4000, costo: 3000 }, 20);
    const c = new Carrito();
    c.agregar(gaseosa, 3);
    await cobrar(t.db, t.cajera, turno, c, [{ medio: 'FIADO', valor: 12000 }], hija.id);
    const r = await resumenFamilia(t.db, t.dueno, MES, HOY);
    expect(r.personas[0]).toMatchObject({ nombre: 'Hija', compras: 12000, debe: 12000 });
  });

  it('la plata que sacan de la caja: el préstamo se debe, el retiro no; la caja cuadra en los dos casos', async () => {
    const esposo = await guardarCliente(t.db, t.dueno, { nombre: 'Esposo', familia: true });
    await registrarRetiro(t.db, t.cajera, turno, esposo.id, 50000, 'PRESTAMO', 'Gasolina');
    await registrarRetiro(t.db, t.cajera, turno, esposo.id, 20000, 'RETIRO', 'Almuerzo');
    expect((await resumenTurno(t.db, turno)).efectivoEsperado).toBe(30000);
    expect(await saldoCliente(t.db, esposo.id)).toBe(50000);
    expect((await movimientosCliente(t.db, esposo.id))[0]).toMatchObject({ tipo: 'PRESTAMO', valor: 50000 });
    const r = await resumenFamilia(t.db, t.dueno, MES, HOY);
    expect(r).toMatchObject({ retiros: 20000, prestamos: 50000, debe: 50000, usado: 70000 });
    await expect(registrarRetiro(t.db, t.cajera, turno, esposo.id, 999999, 'RETIRO', 'x')).rejects.toThrow('no alcanza');
  });

  it('no se paga con la plata de la caja de la tienda', async () => {
    const duena = await guardarCliente(t.db, t.dueno, { nombre: 'Dueña', familia: true });
    await registrarRetiro(t.db, t.cajera, turno, duena.id, 10000, 'PRESTAMO', 'Mercado');
    await expect(abonar(t.db, t.cajera, turno, duena.id, 10000, 'EFECTIVO', undefined, true)).rejects.toThrow('no es pagar');
    await abonar(t.db, t.cajera, turno, duena.id, 10000, 'NEQUI');
    expect(await saldoCliente(t.db, duena.id)).toBe(0);
  });

  it('solo para la familia; la cajera no marca a nadie como familia; avisos de tope', async () => {
    const vecino = await guardarCliente(t.db, t.dueno, { nombre: 'Vecino' });
    await expect(registrarRetiro(t.db, t.cajera, turno, vecino.id, 1000, 'RETIRO', 'x')).rejects.toThrow('no está marcado');
    const raro = await guardarCliente(t.db, t.cajera, { nombre: 'Primo', familia: true });
    expect(raro.familia).toBe(false);
    const hija = await guardarCliente(t.db, t.dueno, { nombre: 'Hija', familia: true });
    await ponerTopeFamilia(t.db, t.dueno, 50000);
    await registrarRetiro(t.db, t.cajera, turno, hija.id, 45000, 'RETIRO', 'Útiles');
    expect((await resumenFamilia(t.db, t.dueno, MES, HOY)).avisos[0]).toContain('90 %');
    await registrarRetiro(t.db, t.cajera, turno, hija.id, 5000, 'RETIRO', 'Bus');
    expect((await resumenFamilia(t.db, t.dueno, MES, HOY)).avisos[0]).toContain('se pasó del tope');
  });

  it('avisa si alguien de la familia lleva más de 30 días sin abonar', async () => {
    const esposo = await guardarCliente(t.db, t.dueno, { nombre: 'Esposo', familia: true });
    await registrarRetiro(t.db, t.cajera, turno, esposo.id, 30000, 'PRESTAMO', 'Repuesto');
    const r = await resumenFamilia(t.db, t.dueno, MES, '2099-01-01');
    expect(r.avisos.some((a) => a.includes('días sin abonar'))).toBe(true);
  });

  it('solo la administradora ve el resumen de la familia', async () => {
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(resumenFamilia(t.db, t.dueno, MES, HOY)).rejects.toThrow('celular de la administradora');
  });
});
