import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto } from './productos';
import { Carrito } from './carrito';
import { cobrar, anularVenta } from './ventas';
import { abrirTurno } from './turnos';
import { abonar, guardarCliente, movimientosCliente, saldoCliente } from './clientes';
import { registrarRetiro } from './familia';
import { historialVentas } from './reportes';
import { datosCuenta, textoCuenta } from './comprobante';
import { diaCorto, fechaConHora, horaCorta } from './fechas';
import { dia, ahora } from './tiempo';

let t: TiendaPrueba;
let turno: string;
const HOY = dia(ahora());

beforeEach(async () => {
  t = await tiendaPrueba();
  turno = (await abrirTurno(t.db, t.cajera, 100000)).id;
});

describe('cambio de historial: fechas', () => {
  it('fecha con hora, en hora de Colombia', () => {
    expect(horaCorta('2026-12-03T16:20:00.000-05:00')).toBe('4:20 p. m.');
    expect(horaCorta('2026-12-03T00:05:00.000-05:00')).toBe('12:05 a. m.');
    expect(horaCorta('2026-12-03T17:00:00.000Z')).toBe('12:00 p. m.'); // guardada en UTC: igual sale en hora de Colombia
    expect(fechaConHora('2026-12-03T09:05:00.000-05:00', '2026-12-03')).toBe('Hoy · 9:05 a. m.');
    expect(diaCorto('2026-12-02T09:05:00.000-05:00', '2026-12-03')).toBe('Ayer');
    expect(diaCorto('2026-11-15T09:05:00.000-05:00', '2026-12-03')).toBe('15 nov');
    expect(diaCorto('2025-11-15', '2026-12-03')).toBe('15 nov 2025');
  });
});

describe('cambio de historial: ventas', () => {
  it('busca por cliente, producto (sin tildes) o número; las anuladas no suman', async () => {
    const cafe = await guardarProducto(t.db, t.dueno, { nombre: 'Café Sello Rojo', precioVenta: 5000 }, 20);
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500 }, 20);
    const maria = await guardarCliente(t.db, t.dueno, { nombre: 'María Pérez', cupo: 100000 });
    const c1 = new Carrito(); c1.agregar(cafe, 2);
    const v1 = await cobrar(t.db, t.cajera, turno, c1, [{ medio: 'FIADO', valor: 10000 }], maria.id);
    const c2 = new Carrito(); c2.agregar(arroz, 1);
    await cobrar(t.db, t.cajera, turno, c2, [{ medio: 'EFECTIVO', valor: 2500 }]);
    const c3 = new Carrito(); c3.agregar(arroz, 2);
    const v3 = await cobrar(t.db, t.cajera, turno, c3, [{ medio: 'EFECTIVO', valor: 5000 }]);
    await anularVenta(t.db, t.dueno, v3.id, 'error');

    const todo = await historialVentas(t.db, HOY, HOY);
    expect(todo.ventas).toHaveLength(3);
    expect(todo).toMatchObject({ total: 12500, cantidad: 2 });
    const f = todo.ventas.find((v) => v.id === v1.id)!;
    expect(f).toMatchObject({ cliente: 'María Pérez', fiado: 10000, productos: 'Café Sello Rojo x2' });

    expect((await historialVentas(t.db, HOY, HOY, 'maria')).ventas.map((v) => v.id)).toEqual([v1.id]);
    expect((await historialVentas(t.db, HOY, HOY, 'CAFE')).ventas).toHaveLength(1);
    expect((await historialVentas(t.db, HOY, HOY, 'arroz')).cantidad).toBe(1);
    expect((await historialVentas(t.db, HOY, HOY, f.numero)).ventas[0].id).toBe(v1.id);
    expect((await historialVentas(t.db, '2020-01-01', '2020-01-31')).ventas).toHaveLength(0);
    const pocas = await historialVentas(t.db, HOY, HOY, '', 2);
    expect(pocas.ventas).toHaveLength(2);
    expect(pocas.hayMas).toBe(true);
  });
});

describe('cambio de historial: la deuda como extracto', () => {
  it('cada movimiento dice cuánto quedó debiendo', async () => {
    const leche = await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 4000 }, 20);
    const ana = await guardarCliente(t.db, t.dueno, { nombre: 'Ana', cupo: 100000, familia: true });
    const c1 = new Carrito(); c1.agregar(leche, 2);
    const pausa = () => new Promise((r) => setTimeout(r, 5)); // cada movimiento en su propio momento
    await cobrar(t.db, t.cajera, turno, c1, [{ medio: 'FIADO', valor: 8000 }], ana.id);
    await pausa();
    await abonar(t.db, t.cajera, turno, ana.id, 5000, 'EFECTIVO');
    await pausa();
    await registrarRetiro(t.db, t.cajera, turno, ana.id, 10000, 'PRESTAMO', 'Gas');
    await pausa();
    await abonar(t.db, t.dueno, turno, ana.id, -1000, 'EFECTIVO', 'se anotó de más');
    const m = await movimientosCliente(t.db, ana.id);
    // el más nuevo primero
    expect(m.map((x) => [x.tipo, x.valor, x.saldo])).toEqual([
      ['ABONO', -1000, 14000], ['PRESTAMO', 10000, 13000], ['ABONO', 5000, 3000], ['FIADO', 8000, 8000],
    ]);
    expect(m[0].saldo).toBe(await saldoCliente(t.db, ana.id));

    const d = await datosCuenta(t.db, ana.id, 'Tienda', 3);
    expect(d).toMatchObject({ cliente: 'Ana', debe: 14000, masViejos: 1 });
    expect(d.movimientos[2]).toMatchObject({ texto: 'Abono', valor: 5000, sube: false, saldo: 3000 });
    const txt = textoCuenta(d);
    expect(txt).toContain('CUENTA DE ANA');
    expect(txt).toContain('DEBE HOY: $ 14.000');
  });
});
