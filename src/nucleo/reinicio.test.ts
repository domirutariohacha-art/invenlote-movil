import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, listarProductos, stockDe } from './productos';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abrirTurno } from './turnos';
import { leerAjuste } from './ajustes';
import { aplicarReinicio, mismoNombre } from './reinicio';

let t: TiendaPrueba;
beforeEach(async () => { t = await tiendaPrueba(); });

describe('empezar de cero en el celular', () => {
  it('borra lo de la práctica, deja los productos con existencias en 0 y no lo hace dos veces', async () => {
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    const turno = await abrirTurno(t.db, t.cajera, 50000);
    const c = new Carrito(); c.agregar(arroz, 2);
    await cobrar(t.db, t.cajera, turno.id, c, [{ medio: 'EFECTIVO', valor: 5000 }]);
    await t.db.ejecutar("insert into sync_estado (tabla, cursor) values ('ventas', 99), ('productos', 50)");
    await t.db.ejecutar('update ventas set pendiente = 0');

    const r = await aplicarReinicio(t.db, { reinicio: 1, fecha: new Date(Date.now() + 60_000).toISOString() });
    expect(r).not.toBeNull();
    expect(r!.sinEnviar).toBeGreaterThan(0); // los movimientos y el turno no se habían enviado
    expect((await t.db.consultar<{ n: number }>('select count(*) n from ventas'))[0].n).toBe(0);
    expect((await t.db.consultar<{ n: number }>('select count(*) n from turnos'))[0].n).toBe(0);
    expect(await stockDe(t.db, arroz.id)).toBe(0);
    expect((await listarProductos(t.db, t.dueno)).map((p) => p.nombre)).toEqual(['Arroz']);
    // las ventas se vuelven a bajar desde el principio; los productos no
    expect(await t.db.consultar('select tabla from sync_estado')).toEqual([{ tabla: 'productos' }]);
    expect(await leerAjuste(t.db, 'reinicio')).toBe('1');
    expect(await aplicarReinicio(t.db, { reinicio: 1, fecha: null })).toBeNull();
  });

  it('lo hecho después de empezar de cero y sin enviar se queda', async () => {
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500 }, 10);
    const antes = new Date(Date.now() - 60_000).toISOString();
    await aplicarReinicio(t.db, { reinicio: 1, fecha: antes });
    expect(await stockDe(t.db, arroz.id)).toBe(10); // el movimiento inicial es de después y no se ha enviado
  });

  it('confirma con el nombre de la tienda sin importar tildes ni mayúsculas', () => {
    expect(mismoNombre(' tienda la  florida', 'Tienda La Florida')).toBe(true);
    expect(mismoNombre('Miscelánea', 'miscelanea')).toBe(true);
    expect(mismoNombre('Florida', 'Tienda La Florida')).toBe(false);
    expect(mismoNombre('', '')).toBe(false);
  });
});
