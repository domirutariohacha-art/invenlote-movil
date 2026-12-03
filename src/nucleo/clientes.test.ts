import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, type ProductoConStock } from './productos';
import { Carrito } from './carrito';
import { anularVenta, cobrar } from './ventas';
import { abrirTurno, resumenTurno } from './turnos';
import { abonar, guardarCliente, listarClientes, movimientosCliente, saldoCliente, type Cliente } from './clientes';
import { guardarAjuste } from './ajustes';

let t: TiendaPrueba;
let arroz: ProductoConStock;
let turno: string;
let dona: Cliente;

const carrito = (n: number) => { const c = new Carrito(); c.agregar(arroz, n); return c; };

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500 }, 100);
  turno = (await abrirTurno(t.db, t.cajera, 0)).id;
  dona = await guardarCliente(t.db, t.dueno, { nombre: 'Doña Rosa', celular: '3001234567', cupo: 20000 });
});

describe('fiado', () => {
  it('vender fiado sube el saldo del cliente', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(4), [{ medio: 'FIADO', valor: 10000 }], dona.id);
    expect(await saldoCliente(t.db, dona.id)).toBe(10000);
  });

  it('dentro del cupo sí, uno más no', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(8), [{ medio: 'FIADO', valor: 20000 }], dona.id);
    await expect(cobrar(t.db, t.cajera, turno, carrito(1), [{ medio: 'FIADO', valor: 2500 }], dona.id))
      .rejects.toThrow('Pasa el cupo: debe $ 20.000 y el cupo es $ 20.000');
  });

  it('fiado sin cliente no se puede', async () => {
    await expect(cobrar(t.db, t.cajera, turno, carrito(1), [{ medio: 'FIADO', valor: 2500 }]))
      .rejects.toThrow('Escoja a quién se le fía');
  });

  it('pagar parte en efectivo y el resto fiado', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(4), [{ medio: 'EFECTIVO', valor: 4000 }, { medio: 'FIADO', valor: 6000 }], dona.id);
    expect(await saldoCliente(t.db, dona.id)).toBe(6000);
  });

  it('anular una venta fiada baja el saldo', async () => {
    const v = await cobrar(t.db, t.cajera, turno, carrito(2), [{ medio: 'FIADO', valor: 5000 }], dona.id);
    await anularVenta(t.db, t.dueno, v.id, 'devolvió');
    expect(await saldoCliente(t.db, dona.id)).toBe(0);
  });

  it('abonar baja el saldo y el efectivo cuenta en el turno', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(4), [{ medio: 'FIADO', valor: 10000 }], dona.id);
    await abonar(t.db, t.cajera, turno, dona.id, 3000, 'EFECTIVO');
    await abonar(t.db, t.cajera, turno, dona.id, 2000, 'NEQUI');
    expect(await saldoCliente(t.db, dona.id)).toBe(5000);
    const r = await resumenTurno(t.db, turno);
    expect(r.efectivoEsperado).toBe(3000);
    expect(r.abonos).toBe(5000);
    expect(r.ventas).toBe(10000);
  });

  it('no se abona más de lo que debe', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(2), [{ medio: 'FIADO', valor: 5000 }], dona.id);
    await expect(abonar(t.db, t.cajera, turno, dona.id, 6000, 'EFECTIVO')).rejects.toThrow('Debe $ 5.000; no abone más de eso');
  });

  it('la corrección (abono negativo) solo la hace la administradora', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(2), [{ medio: 'FIADO', valor: 5000 }], dona.id);
    await abonar(t.db, t.cajera, turno, dona.id, 5000, 'EFECTIVO');
    await expect(abonar(t.db, t.cajera, turno, dona.id, -5000, 'EFECTIVO', 'me equivoqué')).rejects.toThrow('Solo la administradora corrige abonos');
    await abonar(t.db, t.dueno, null, dona.id, -5000, 'EFECTIVO', 'abono repetido');
    expect(await saldoCliente(t.db, dona.id)).toBe(5000);
  });

  it('el historial muestra ventas fiadas y abonos, el más nuevo primero', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(2), [{ medio: 'FIADO', valor: 5000 }], dona.id);
    await abonar(t.db, t.cajera, turno, dona.id, 1000, 'EFECTIVO');
    const m = await movimientosCliente(t.db, dona.id);
    expect(m.map((x) => [x.tipo, x.valor])).toEqual([['ABONO', 1000], ['FIADO', 5000]]);
  });
});

describe('clientes', () => {
  it('la lista trae el saldo y los que deben primero', async () => {
    const otro = await guardarCliente(t.db, t.dueno, { nombre: 'Andrés', cupo: 0 });
    await cobrar(t.db, t.cajera, turno, carrito(2), [{ medio: 'FIADO', valor: 5000 }], dona.id);
    const l = await listarClientes(t.db);
    expect(l.map((c) => [c.nombre, c.saldo])).toEqual([['Doña Rosa', 5000], ['Andrés', 0]]);
    expect(otro.cupo).toBe(0);
  });

  it('la tendera crea clientes pero no les da cupo ni se lo cambia', async () => {
    const c = await guardarCliente(t.db, t.cajera, { nombre: 'Luis', cupo: 50000 });
    expect(c.cupo).toBe(0);
    const d = await guardarCliente(t.db, t.cajera, { ...dona, celular: '3109998888', cupo: 999999 });
    expect(d.cupo).toBe(20000);
    expect(d.celular).toBe('3109998888');
  });

  it('en el celular de la tendera nadie cambia el cupo', async () => {
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    const d = await guardarCliente(t.db, t.dueno, { ...dona, cupo: 1 });
    expect(d.cupo).toBe(20000);
  });

  it('pide el nombre', async () => {
    await expect(guardarCliente(t.db, t.dueno, { nombre: '  ' })).rejects.toThrow('Escriba el nombre del cliente');
  });
});

describe('correcciones de abonos', () => {
  it('no entran a la caja de ningún turno', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(4), [{ medio: 'FIADO', valor: 10000 }], dona.id);
    await abonar(t.db, t.cajera, turno, dona.id, 5000, 'EFECTIVO');
    const turnoDuena = (await abrirTurno(t.db, t.dueno, 0)).id;
    await abonar(t.db, t.dueno, turnoDuena, dona.id, -5000, 'EFECTIVO', 'repetido');
    expect((await resumenTurno(t.db, turnoDuena)).efectivoEsperado).toBe(0);
  });
  it('no pueden pasar de lo que se ha abonado', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(4), [{ medio: 'FIADO', valor: 10000 }], dona.id);
    await abonar(t.db, t.cajera, turno, dona.id, 3000, 'EFECTIVO');
    await expect(abonar(t.db, t.dueno, null, dona.id, -4000, 'EFECTIVO', 'x')).rejects.toThrow('Solo se han abonado $ 3.000');
  });
  it('un abono en efectivo necesita un turno abierto', async () => {
    await cobrar(t.db, t.cajera, turno, carrito(4), [{ medio: 'FIADO', valor: 10000 }], dona.id);
    await expect(abonar(t.db, t.cajera, null, dona.id, 1000, 'EFECTIVO')).rejects.toThrow('Abra su turno para recibir plata en efectivo');
  });
});
