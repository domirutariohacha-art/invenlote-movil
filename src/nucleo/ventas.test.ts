import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, stockDe, type ProductoConStock } from './productos';
import { Carrito } from './carrito';
import { anularVenta, cobrar, guardarCarritoActual, guardarEnEspera, leerCarritoActual, listarEnEspera, MEDIOS_VISIBLES, nombreMedio, retomar, vueltas } from './ventas';
import { abrirTurno } from './turnos';
import { guardarAjuste } from './ajustes';
import { cambiarPermisos, cambiarPin, crearUsuario } from './usuarios';
import { ganancia } from './reportes';
import { listarProductos } from './productos';

let t: TiendaPrueba;
let arroz: ProductoConStock, azucar: ProductoConStock;
let turnoId: string;

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
  azucar = await guardarProducto(t.db, t.dueno, { nombre: 'Azúcar', precioVenta: 3000, costo: 2400, unidad: 'LB' }, 20);
  turnoId = (await abrirTurno(t.db, t.cajera, 50000)).id;
});

describe('carrito', () => {
  it('suma líneas, cantidades y descuentos', () => {
    const c = new Carrito();
    c.agregar(arroz, 2);
    c.agregar(arroz); // se junta con la misma línea
    c.agregarPorValor(azucar, 2000);
    expect(c.lineas).toHaveLength(2);
    expect(c.lineas[0].cantidad).toBe(3);
    expect(c.total()).toBe(9500);
    c.descuento(0, 500);
    expect(c.total()).toBe(9000);
    c.quitar(1);
    expect(c.total()).toBe(7000);
  });
  it('granel por valor cobra exacto', () => {
    const c = new Carrito();
    c.agregarPorValor(azucar, 2000);
    expect(c.lineas[0].cantidad).toBe(0.667);
    expect(c.total()).toBe(2000);
  });
  it('el descuento no puede pasar el valor de la línea', () => {
    const c = new Carrito();
    c.agregar(arroz);
    expect(() => c.descuento(0, 3000)).toThrow('El descuento no puede ser mayor que el valor');
  });
});

describe('cobrar', () => {
  it('venta en efectivo da las vueltas y baja el stock', async () => {
    const c = new Carrito();
    c.agregar(arroz, 3);
    c.agregarPorValor(azucar, 6000);
    const v = await cobrar(t.db, t.cajera, turnoId, c, [{ medio: 'EFECTIVO', valor: 20000 }]);
    expect(v.total).toBe(13500);
    expect(v.vueltas).toBe(6500);
    expect(await stockDe(t.db, arroz.id)).toBe(7);
    expect(await stockDe(t.db, azucar.id)).toBe(18);
  });
  it('pago combinado Nequi y efectivo', async () => {
    const c = new Carrito();
    c.agregar(arroz, 4); // 10.000
    const v = await cobrar(t.db, t.cajera, turnoId, c, [{ medio: 'NEQUI', valor: 5000 }, { medio: 'EFECTIVO', valor: 10000 }]);
    expect(v.vueltas).toBe(5000);
    const pagos = await t.db.consultar<{ medio: string; valor: number }>('select medio, valor from venta_pagos where venta_id = ? order by medio', [v.id]);
    expect(pagos).toEqual([{ medio: 'EFECTIVO', valor: 5000 }, { medio: 'NEQUI', valor: 5000 }]);
  });
  it('si la plata no alcanza no guarda nada', async () => {
    const c = new Carrito();
    c.agregar(arroz, 2);
    await expect(cobrar(t.db, t.cajera, turnoId, c, [{ medio: 'EFECTIVO', valor: 4000 }])).rejects.toThrow('Falta plata: faltan $ 1.000');
    expect(await stockDe(t.db, arroz.id)).toBe(10);
  });
  it('los pagos que no son efectivo no pueden pasarse del total', () => {
    expect(() => vueltas(5000, [{ medio: 'NEQUI', valor: 6000 }])).toThrow('Por Nequi, Daviplata o tarjeta no se pueden dar vueltas');
  });
  it('vender sin turno abierto no se puede', async () => {
    const c = new Carrito();
    c.agregar(arroz);
    await expect(cobrar(t.db, t.dueno, 'no-existe', c, [{ medio: 'EFECTIVO', valor: 2500 }])).rejects.toThrow('Abra el turno para vender');
  });
  it('carrito vacío no se cobra', async () => {
    await expect(cobrar(t.db, t.cajera, turnoId, new Carrito(), [])).rejects.toThrow('No hay productos en la venta');
  });
  it('los números de venta siguen en orden en el celular', async () => {
    const c = new Carrito();
    c.agregar(arroz);
    const a = await cobrar(t.db, t.cajera, turnoId, c, [{ medio: 'EFECTIVO', valor: 2500 }]);
    const b = await cobrar(t.db, t.cajera, turnoId, c, [{ medio: 'EFECTIVO', valor: 2500 }]);
    expect(Number(b.numero.split('-')[1])).toBe(Number(a.numero.split('-')[1]) + 1);
  });
});

describe('anular', () => {
  it('la tendera no anula ventas viejas; la administradora sí, y el stock vuelve', async () => {
    const c = new Carrito();
    c.agregar(arroz, 2);
    const v = await cobrar(t.db, t.cajera, turnoId, c, [{ medio: 'EFECTIVO', valor: 5000 }]);
    // la tendera solo corrige su error de los últimos 30 minutos; después, la administradora
    await expect(anularVenta(t.db, t.cajera, v.id, 'error', Date.parse(v.fecha) + 2 * 3600_000)).rejects.toThrow('Pídaselo a la administradora');
    await anularVenta(t.db, t.dueno, v.id, 'se equivocó de producto');
    expect(await stockDe(t.db, arroz.id)).toBe(10);
    await expect(anularVenta(t.db, t.dueno, v.id, 'otra vez')).rejects.toThrow('Esa venta ya está anulada');
  });
  it('pide el motivo', async () => {
    await expect(anularVenta(t.db, t.dueno, 'x', ' ')).rejects.toThrow('Escriba el motivo');
  });
});

describe('carrito guardado', () => {
  it('carrito se recupera', async () => {
    const c = new Carrito();
    c.agregar(arroz, 2);
    c.agregarPorValor(azucar, 2000);
    await guardarCarritoActual(t.db, c);
    const r = await leerCarritoActual(t.db);
    expect(r.lineas).toEqual(c.lineas);
    expect(r.total()).toBe(7000);
  });
  it('venta en espera se guarda y se retoma', async () => {
    const c = new Carrito();
    c.agregar(arroz);
    const id = await guardarEnEspera(t.db, c, 'Señora del 5');
    expect((await listarEnEspera(t.db)).map((e) => e.nombre)).toEqual(['Señora del 5']);
    const r = await retomar(t.db, id);
    expect(r.total()).toBe(2500);
    expect(await listarEnEspera(t.db)).toEqual([]);
  });
});

describe('descuentos', () => {
  it('bajar la cantidad no deja una línea negativa', () => {
    const c = new Carrito();
    c.agregar(arroz, 2); // 5.000
    c.descuento(0, 4000);
    c.cambiarCantidad(0, 1); // vale 2.500: el descuento queda en 2.500
    expect(c.lineas[0].total).toBe(0);
    expect(c.lineas[0].descuento).toBe(2500);
    expect(c.total()).toBe(0);
  });
});

describe('en el celular de la tendera', () => {
  it('ni la administradora anula, crea usuarios ni ve ganancias (eso se hace en su celular)', async () => {
    const c = new Carrito();
    c.agregar(arroz);
    const v = await cobrar(t.db, t.cajera, turnoId, c, [{ medio: 'EFECTIVO', valor: 2500 }]);
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    const msg = 'Esto solo se puede hacer en el celular de la administradora';
    await expect(anularVenta(t.db, t.dueno, v.id, 'x')).rejects.toThrow(msg);
    await expect(crearUsuario(t.db, t.dueno, { nombre: 'X', usuario: 'xxx', rol: 'CAJERO', pin: '1234' })).rejects.toThrow(msg);
    await expect(cambiarPermisos(t.db, t.dueno, t.cajera.id, [])).rejects.toThrow(msg);
    await expect(ganancia(t.db, t.dueno, '2000-01-01', '2100-01-01')).rejects.toThrow(msg);
    expect((await listarProductos(t.db, t.dueno))[0].costo).toBeNull();
  });
  it('la tendera sí cambia su propio PIN allí', async () => {
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await cambiarPin(t.db, t.cajera, t.cajera.id, '7777');
    await expect(cambiarPin(t.db, t.dueno, t.dueno.id, '7777')).rejects.toThrow('Esto solo se puede hacer en el celular de la administradora');
  });
});

describe('medios de pago como en DomiRuta', () => {
  it('trae los medios de DomiRuta, cada uno con su logo', () => {
    expect(MEDIOS_VISIBLES.map((m) => m.medio)).toEqual(['EFECTIVO', 'NEQUI', 'DAVIPLATA', 'BREB', 'TRANSFERENCIA', 'BANCOLOMBIA',
      'DEBITO', 'CREDITO', 'NU', 'DALE', 'MERCADOPAGO', 'FIADO']);
    for (const m of MEDIOS_VISIBLES) expect(m.logo).toMatch(/^img\/pagos\/.+\.png$/);
  });
  it('los nuevos medios tampoco dan vueltas', () => {
    expect(() => vueltas(5000, [{ medio: 'BANCOLOMBIA', valor: 6000 }])).toThrow('no se pueden dar vueltas');
  });
  it('las ventas viejas con tarjeta se siguen nombrando', () => {
    expect(nombreMedio('TARJETA')).toBe('Tarjeta');
    expect(nombreMedio('MERCADOPAGO')).toBe('Mercado Pago');
  });
});
