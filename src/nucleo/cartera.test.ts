import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, type ProductoConStock } from './productos';
import { guardarProveedor, registrarCompra } from './compras';
import { guardarCategoriaGasto, registrarGasto, type CategoriaGasto } from './gastos';
import { asignarPresupuesto, copiarMesAnterior, cuentasPorPagar, flujo, pagar, presupuesto } from './cartera';
import { abrirTurno, resumenTurno } from './turnos';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abonar, guardarCliente } from './clientes';
import { guardarAjuste } from './ajustes';

let t: TiendaPrueba;
let arroz: ProductoConStock;
let serv: CategoriaGasto, equipos: CategoriaGasto;
const F = (d: string) => `${d}T10:00:00.000-05:00`;

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 100);
  serv = await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Servicios' });
  equipos = await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Equipos', inversion: true });
});

async function compraCredito(plazo: number, total: number) {
  const pr = await guardarProveedor(t.db, t.dueno, { nombre: `Prov ${plazo}`, plazoDias: plazo });
  const c = await registrarCompra(t.db, t.dueno, { proveedorId: pr.id, forma: 'CREDITO', lineas: [{ productoId: arroz.id, cantidad: 1, costoUnit: total }] });
  await t.db.ejecutar('update compras set fecha = ?, vence = ? where id = ?', [F('2026-12-01'), `2026-12-${String(1 + plazo).padStart(2, '0')}`, c.id]);
  return c;
}

describe('cuentas por pagar', () => {
  it('trae compras y gastos a crédito, el que vence primero arriba, con días de vencido', async () => {
    await compraCredito(20, 100000);
    await compraCredito(5, 40000);
    await registrarGasto(t.db, t.dueno, { categoriaId: serv.id, descripcion: 'Nevera', valor: 90000, medio: 'EFECTIVO', forma: 'CREDITO', vence: '2026-12-15' });
    const l = await cuentasPorPagar(t.db, t.dueno, '2026-12-10');
    expect(l.map((d) => [d.tipo, d.vence, d.saldo, d.diasVencido])).toEqual([
      ['COMPRA', '2026-12-06', 40000, 4], ['GASTO', '2026-12-15', 90000, -5], ['COMPRA', '2026-12-21', 100000, -11]]);
    expect(l[0].nombre).toBe('Prov 5');
  });

  it('pagar baja el saldo; lo pagado del todo sale de la lista', async () => {
    const c = await compraCredito(5, 40000);
    await pagar(t.db, t.dueno, null, 'COMPRA', c.id, 15000, 'NEQUI');
    expect((await cuentasPorPagar(t.db, t.dueno, '2026-12-10'))[0].saldo).toBe(25000);
    await expect(pagar(t.db, t.dueno, null, 'COMPRA', c.id, 30000, 'NEQUI')).rejects.toThrow('Se deben $ 25.000; no pague más de eso');
    await pagar(t.db, t.dueno, null, 'COMPRA', c.id, 25000, 'NEQUI');
    expect(await cuentasPorPagar(t.db, t.dueno, '2026-12-10')).toEqual([]);
  });

  it('un pago en efectivo desde la caja baja el efectivo del turno', async () => {
    const c = await compraCredito(5, 40000);
    const turno = (await abrirTurno(t.db, t.dueno, 50000)).id;
    await pagar(t.db, t.dueno, turno, 'COMPRA', c.id, 10000, 'EFECTIVO');
    expect((await resumenTurno(t.db, turno)).efectivoEsperado).toBe(40000);
  });

  it('pide permiso y el celular de la administradora', async () => {
    await expect(cuentasPorPagar(t.db, t.cajera, '2026-12-10')).rejects.toThrow('No tiene permiso para ver las cuentas');
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(cuentasPorPagar(t.db, t.dueno, '2026-12-10')).rejects.toThrow('Esto solo se puede hacer en el celular de la administradora');
  });
});

describe('presupuesto', () => {
  it('compara lo presupuestado con lo gastado del mes', async () => {
    await asignarPresupuesto(t.db, t.dueno, serv.id, '2026-12', 100000, true);
    await registrarGasto(t.db, t.dueno, { categoriaId: serv.id, descripcion: 'Luz', valor: 85000, medio: 'NEQUI', forma: 'CONTADO', fecha: F('2026-12-05') });
    await registrarGasto(t.db, t.dueno, { categoriaId: serv.id, descripcion: 'Luz nov', valor: 70000, medio: 'NEQUI', forma: 'CONTADO', fecha: F('2026-11-05') });
    const p = await presupuesto(t.db, t.dueno, '2026-12');
    const s = p.find((x) => x.categoriaId === serv.id)!;
    expect([s.valor, s.gastado, s.usado, s.todosLosMeses]).toEqual([100000, 85000, 85, true]);
    // "todos los meses" también vale para enero
    expect((await presupuesto(t.db, t.dueno, '2027-01')).find((x) => x.categoriaId === serv.id)!.valor).toBe(100000);
  });

  it('un valor de un mes solo manda sobre el de todos los meses, y se copia al siguiente', async () => {
    await asignarPresupuesto(t.db, t.dueno, serv.id, '2026-12', 100000, true);
    await asignarPresupuesto(t.db, t.dueno, serv.id, '2026-12', 150000, false);
    expect((await presupuesto(t.db, t.dueno, '2026-12')).find((x) => x.categoriaId === serv.id)!.valor).toBe(150000);
    expect(await copiarMesAnterior(t.db, t.dueno, '2027-01')).toBe(1);
    expect((await presupuesto(t.db, t.dueno, '2027-01')).find((x) => x.categoriaId === serv.id)!.valor).toBe(150000);
  });
});

describe('flujo de efectivo', () => {
  it('suma lo que entró y salió de verdad, por actividad y por medio', async () => {
    const turno = (await abrirTurno(t.db, t.cajera, 0)).id;
    const c = new Carrito();
    c.agregar(arroz, 4); // 10.000: 6.000 efectivo + 4.000 fiado (el fiado no es plata que entró)
    const rosa = await guardarCliente(t.db, t.dueno, { nombre: 'Rosa', cupo: 50000 });
    await cobrar(t.db, t.cajera, turno, c, [{ medio: 'EFECTIVO', valor: 6000 }, { medio: 'FIADO', valor: 4000 }], rosa.id);
    await abonar(t.db, t.cajera, turno, rosa.id, 1000, 'NEQUI');
    await registrarGasto(t.db, t.dueno, { categoriaId: serv.id, descripcion: 'Luz', valor: 3000, medio: 'NEQUI', forma: 'CONTADO' });
    await registrarGasto(t.db, t.dueno, { categoriaId: equipos.id, descripcion: 'Balanza', valor: 2000, medio: 'EFECTIVO', forma: 'CONTADO' });
    await registrarGasto(t.db, t.dueno, { categoriaId: serv.id, descripcion: 'A crédito no sale', valor: 9999, medio: 'EFECTIVO', forma: 'CREDITO' });
    const hoy = new Date().toISOString().slice(0, 10);
    const f = await flujo(t.db, t.dueno, '2000-01-01', '2100-01-01');
    expect(f.entra).toBe(7000);
    expect(f.sale).toBe(5000);
    expect(f.neto).toBe(2000);
    expect(f.lineas.filter((l) => l.actividad === 'INVERSION').map((l) => [l.concepto, l.sale])).toEqual([['Compra de equipos y muebles', 2000]]);
    expect(f.porMedio.EFECTIVO).toEqual({ entra: 6000, sale: 2000 });
    expect(f.porMedio.NEQUI).toEqual({ entra: 1000, sale: 3000 });
    expect(hoy).toBeTruthy();
  });
});
