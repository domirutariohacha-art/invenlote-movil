import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, stockDe } from './productos';
import { Carrito } from './carrito';
import { cobrar, primeroQueNoAlcanza } from './ventas';
import { abrirTurno } from './turnos';

let t: TiendaPrueba;
let turno: string;
beforeEach(async () => {
  t = await tiendaPrueba();
  turno = (await abrirTurno(t.db, t.cajera, 100000)).id;
});

describe('cambio de agotados', () => {
  it('no se cobra más de lo que hay (y no queda nada a medias)', async () => {
    const aceite = await guardarProducto(t.db, t.dueno, { nombre: 'Aceite', precioVenta: 12000 }, 3);
    const agua = await guardarProducto(t.db, t.dueno, { nombre: 'Agua', precioVenta: 1500 }, 0);
    const c = new Carrito(); c.agregar(aceite, 4);
    await expect(cobrar(t.db, t.cajera, turno, c, [{ medio: 'EFECTIVO', valor: 48000 }])).rejects.toThrow('Solo quedan 3 de Aceite');
    const c2 = new Carrito(); c2.agregar(agua, 1);
    await expect(cobrar(t.db, t.cajera, turno, c2, [{ medio: 'EFECTIVO', valor: 1500 }])).rejects.toThrow('No queda Agua');
    expect(await stockDe(t.db, aceite.id)).toBe(3);
    const c3 = new Carrito(); c3.agregar(aceite, 3);
    await cobrar(t.db, t.cajera, turno, c3, [{ medio: 'EFECTIVO', valor: 36000 }]);
    expect(await stockDe(t.db, aceite.id)).toBe(0);
  });

  it('a granel y en dos líneas del mismo producto se suma lo que se pide', async () => {
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 3000, unidad: 'LB' }, 2.5);
    const c = new Carrito(); c.agregar(arroz, 2); c.agregarPorValor(arroz, 3000);
    expect(primeroQueNoAlcanza(c, () => 2.5)).toBe('Solo quedan 2,5 lb de Arroz.');
    expect(primeroQueNoAlcanza(c, () => 3)).toBeNull();
  });

  it('quitar o bajar siempre se deja, aunque ya se hubiera pasado', () => {
    const p = { id: 'x', nombre: 'Pan', precioVenta: 500, unidad: 'UND' } as Parameters<Carrito['agregar']>[0];
    const antes = new Carrito(); antes.agregar(p, 5);
    const ahora = Carrito.deJson(antes.aJson()); ahora.cambiarCantidad(0, 4);
    expect(primeroQueNoAlcanza(ahora, () => 2, antes)).toBeNull();
    const mas = Carrito.deJson(antes.aJson()); mas.cambiarCantidad(0, 6);
    expect(primeroQueNoAlcanza(mas, () => 2, antes)).toBe('Solo quedan 2 de Pan.');
  });
});
