import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import {
  anularGasto, fijosPorVencer, guardarCategoriaGasto, guardarFijo, listarCategoriasGasto, listarFijos, listarGastos,
  pagarFijo, registrarGasto, type CategoriaGasto,
} from './gastos';
import { abrirTurno, resumenTurno } from './turnos';
import { cambiarPermisos } from './usuarios';
import { Permiso } from './permisos';
import { guardarAjuste } from './ajustes';

let t: TiendaPrueba;
let servicios: CategoriaGasto;
const HOY = '2026-12-10';

beforeEach(async () => {
  t = await tiendaPrueba();
  servicios = await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Servicios' });
});

describe('gastos', () => {
  it('un gasto en efectivo que sale de la caja baja lo que debe haber al cerrar', async () => {
    const turno = (await abrirTurno(t.db, t.dueno, 50000)).id;
    await registrarGasto(t.db, t.dueno, { categoriaId: servicios.id, descripcion: 'Recibo de luz', valor: 30000, medio: 'EFECTIVO',
      forma: 'CONTADO', turnoId: turno });
    const r = await resumenTurno(t.db, turno);
    expect(r.salidas).toBe(30000);
    expect(r.efectivoEsperado).toBe(20000);
  });

  it('pagado por Nequi o sin sacar de la caja no toca el turno', async () => {
    const turno = (await abrirTurno(t.db, t.dueno, 50000)).id;
    await registrarGasto(t.db, t.dueno, { categoriaId: servicios.id, descripcion: 'Internet', valor: 60000, medio: 'NEQUI', forma: 'CONTADO', turnoId: turno });
    await registrarGasto(t.db, t.dueno, { categoriaId: servicios.id, descripcion: 'Agua', valor: 20000, medio: 'EFECTIVO', forma: 'CONTADO', turnoId: null });
    expect((await resumenTurno(t.db, turno)).efectivoEsperado).toBe(50000);
  });

  it('a crédito vence a los 30 días si no se dice otra cosa', async () => {
    const g = await registrarGasto(t.db, t.dueno, { categoriaId: servicios.id, descripcion: 'Arreglo de la nevera', valor: 120000,
      medio: 'EFECTIVO', forma: 'CREDITO', fecha: `${HOY}T09:00:00.000-05:00` });
    expect(g.vence).toBe('2027-01-09');
  });

  it('valida y pide permiso', async () => {
    await expect(registrarGasto(t.db, t.dueno, { categoriaId: servicios.id, descripcion: ' ', valor: 1, medio: 'EFECTIVO', forma: 'CONTADO' }))
      .rejects.toThrow('Escriba en qué se gastó');
    await expect(registrarGasto(t.db, t.dueno, { categoriaId: servicios.id, descripcion: 'x', valor: 0, medio: 'EFECTIVO', forma: 'CONTADO' }))
      .rejects.toThrow('El valor debe ser mayor que cero');
    await expect(registrarGasto(t.db, t.cajera, { categoriaId: servicios.id, descripcion: 'x', valor: 1, medio: 'EFECTIVO', forma: 'CONTADO' }))
      .rejects.toThrow('No tiene permiso para registrar gastos');
    const c = await cambiarPermisos(t.db, t.dueno, t.cajera.id, [Permiso.REGISTRAR_GASTOS]);
    await registrarGasto(t.db, c, { categoriaId: servicios.id, descripcion: 'Bolsas', valor: 5000, medio: 'EFECTIVO', forma: 'CONTADO' });
  });

  it('se lista con su categoría y un gasto anulado no cuenta', async () => {
    const g = await registrarGasto(t.db, t.dueno, { categoriaId: servicios.id, descripcion: 'Luz', valor: 30000, medio: 'EFECTIVO',
      forma: 'CONTADO', fecha: `${HOY}T09:00:00.000-05:00` });
    await anularGasto(t.db, t.dueno, g.id, 'era de otro mes');
    const l = await listarGastos(t.db, t.dueno, '2026-12-01', '2026-12-31');
    expect(l.map((x) => [x.descripcion, x.categoria, x.anulado])).toEqual([['Luz', 'Servicios', true]]);
    await expect(anularGasto(t.db, t.dueno, g.id, 'otra vez')).rejects.toThrow('Ese gasto ya está anulado');
  });

  it('solo la administradora anula, y en su celular', async () => {
    const c = await cambiarPermisos(t.db, t.dueno, t.cajera.id, [Permiso.REGISTRAR_GASTOS]);
    const g = await registrarGasto(t.db, c, { categoriaId: servicios.id, descripcion: 'x', valor: 1, medio: 'EFECTIVO', forma: 'CONTADO' });
    await expect(anularGasto(t.db, c, g.id, 'x')).rejects.toThrow('Solo un administrador puede anular gastos');
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(anularGasto(t.db, t.dueno, g.id, 'x')).rejects.toThrow('Esto solo se puede hacer en el celular de la administradora');
  });

  it('categorías sin repetir', async () => {
    await expect(guardarCategoriaGasto(t.db, t.dueno, { nombre: 'servicios' })).rejects.toThrow('Ya existe la categoría «Servicios»');
    await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Equipos', inversion: true });
    expect((await listarCategoriasGasto(t.db)).map((c) => [c.nombre, c.inversion])).toEqual([['Equipos', true], ['Servicios', false]]);
  });
});

describe('gastos fijos', () => {
  it('el mes pasado sin pagar sale primero y vencido; pagarlo tarde no tapa el mes actual', async () => {
    const f = await guardarFijo(t.db, t.dueno, { nombre: 'Arriendo', categoriaId: servicios.id, valor: 500000, dia: 1, medio: 'NEQUI' });
    await t.db.ejecutar("update gastos_fijos set creado = '2026-10-15T08:00:00.000-05:00' where id = ?", [f.id]); // empezó en noviembre
    let [x] = await listarFijos(t.db, '2026-12-02');
    expect(x).toMatchObject({ periodo: '2026-11', proximo: '2026-11-01', pagadoEsteMes: false });
    const g = await pagarFijo(t.db, t.dueno, f.id, null, '2026-12-02T09:00:00.000-05:00');
    expect(g.descripcion).toBe('Arriendo (noviembre)');
    [x] = await listarFijos(t.db, '2026-12-02');
    expect(x).toMatchObject({ periodo: '2026-12', proximo: '2026-12-01', diasPara: -1, pagadoEsteMes: false });
    await pagarFijo(t.db, t.dueno, f.id, null, '2026-12-02T09:01:00.000-05:00');
    [x] = await listarFijos(t.db, '2026-12-02');
    expect(x).toMatchObject({ periodo: '2027-01', pagadoEsteMes: true });
  });


  it('dice cuándo toca pagar y avisa los que están por vencer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); // el gasto fijo se crea «hoy»: la prueba no depende del día en que se corre
    vi.setSystemTime(new Date(`${HOY}T12:00:00-05:00`));
    await guardarFijo(t.db, t.dueno, { nombre: 'Arriendo', categoriaId: servicios.id, valor: 800000, dia: 12, medio: 'NEQUI' });
    await guardarFijo(t.db, t.dueno, { nombre: 'Internet', categoriaId: servicios.id, valor: 60000, dia: 28, medio: 'NEQUI' });
    const l = await listarFijos(t.db, HOY);
    expect(l.map((f) => [f.nombre, f.proximo, f.diasPara, f.pagadoEsteMes])).toEqual([['Arriendo', '2026-12-12', 2, false], ['Internet', '2026-12-28', 18, false]]);
    expect((await fijosPorVencer(t.db, HOY, 5)).map((f) => f.nombre)).toEqual(['Arriendo']);
    vi.useRealTimers();
  });

  it('pagar un fijo crea el gasto y pasa al mes siguiente', async () => {
    const f = await guardarFijo(t.db, t.dueno, { nombre: 'Arriendo', categoriaId: servicios.id, valor: 800000, dia: 31, medio: 'NEQUI' });
    await pagarFijo(t.db, t.dueno, f.id, null, `${HOY}T09:00:00.000-05:00`);
    const [x] = await listarFijos(t.db, HOY);
    expect(x.pagadoEsteMes).toBe(true);
    expect(x.proximo).toBe('2027-01-31');
    expect((await listarGastos(t.db, t.dueno, '2026-12-01', '2026-12-31')).map((g) => [g.descripcion, g.valor])).toEqual([['Arriendo (diciembre)', 800000]]);
    expect(await fijosPorVencer(t.db, HOY, 5)).toEqual([]);
  });

  it('el día 31 en febrero cae el último día del mes', async () => {
    const f = await guardarFijo(t.db, t.dueno, { nombre: 'Arriendo', categoriaId: servicios.id, valor: 1, dia: 31, medio: 'EFECTIVO' });
    await pagarFijo(t.db, t.dueno, f.id, null, '2027-01-31T09:00:00.000-05:00'); // paga diciembre (vencido)
    await pagarFijo(t.db, t.dueno, f.id, null, '2027-01-31T09:05:00.000-05:00'); // y enero
    expect((await listarFijos(t.db, '2027-02-03'))[0].proximo).toBe('2027-02-28');
  });

  it('valida el día', async () => {
    await expect(guardarFijo(t.db, t.dueno, { nombre: 'x', categoriaId: servicios.id, valor: 1, dia: 0, medio: 'EFECTIVO' }))
      .rejects.toThrow('El día debe ser de 1 a 31');
  });
});
