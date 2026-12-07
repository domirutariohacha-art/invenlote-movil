import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, stockDe, type ProductoConStock } from './productos';
import { cerrarConteo, cerrarDia, datosCierre, leerModo, ponerModo, resumenSemana, vendidoDelDia } from './conteo';
import { turnoAbierto } from './turnos';

let t: TiendaPrueba;
let azucar: ProductoConStock, cafe: ProductoConStock, gaseosa: ProductoConStock;
beforeEach(async () => {
  t = await tiendaPrueba();
  azucar = await guardarProducto(t.db, t.dueno, { nombre: 'Azúcar', precioVenta: 4000, costo: 3480 }, 125);
  cafe = await guardarProducto(t.db, t.dueno, { nombre: 'Café', precioVenta: 2500, costo: 2117 }, 100);
  gaseosa = await guardarProducto(t.db, t.dueno, { nombre: 'Gaseosa', precioVenta: 5000, costo: 3750 }, 6);
});

describe('modo conteo', () => {
  it('el modo se guarda', async () => {
    expect(await leerModo(t.db)).toBe('VENTA');
    await ponerModo(t.db, 'CONTEO');
    expect(await leerModo(t.db)).toBe('CONTEO');
  });

  it('cierre de la noche: lo vendido sale de la plata y la caja de mañana queda abierta con la base', async () => {
    const d = await datosCierre(t.db, t.dueno);
    expect(d.base).toBe(0);
    const c = { contado: 300000, transferencias: 38000, fiado: 12000, baseQueda: 50000 };
    expect(vendidoDelDia(d, c)).toEqual({ efectivo: 300000, total: 350000, guardar: 250000 });
    expect((await cerrarDia(t.db, t.dueno, c)).total).toBe(350000);
    expect((await turnoAbierto(t.db, t.dueno))?.base).toBe(50000);
    await expect(cerrarDia(t.db, t.dueno, { contado: 10, transferencias: 0, fiado: 0, baseQueda: 20 })).rejects.toThrow('no puede ser mayor');
  });

  it('conteo: lo que falta se vende (con su ganancia), lo perdido se pierde y lo que sobra se ajusta', async () => {
    const r = await cerrarConteo(t.db, t.dueno, [
      { productoId: azucar.id, contado: 87, perdido: false }, // faltan 38: vendidas
      { productoId: cafe.id, contado: 97, perdido: true },    // faltan 3: perdidos
      { productoId: gaseosa.id, contado: 8, perdido: false }, // sobran 2
    ]);
    expect(r).toMatchObject({ vendidos: 1, total: 38 * 4000, perdidos: 1, sobrantes: 1 });
    expect(await stockDe(t.db, azucar.id)).toBe(87);
    expect(await stockDe(t.db, cafe.id)).toBe(97);
    expect(await stockDe(t.db, gaseosa.id)).toBe(8);
    const s = await resumenSemana(t.db, t.dueno);
    expect(s.vendido).toBe(152000);
    expect(s.ganancia).toBe(38 * (4000 - 3480));
    expect(s.perdido).toBe(3 * 2117);
    expect(s.gananciaLibre).toBe(38 * 520 - 3 * 2117);
    expect(s.masVendidos[0].nombre).toBe('Azúcar');
  });

  it('la semana compara lo vendido con la plata de los cierres', async () => {
    await cerrarDia(t.db, t.dueno, { contado: 150000, transferencias: 0, fiado: 0, baseQueda: 0 });
    await cerrarConteo(t.db, t.dueno, [{ productoId: azucar.id, contado: 87, perdido: false }]);
    const s = await resumenSemana(t.db, t.dueno);
    expect(s.entroCierres).toBe(150000);
    expect(s.vendido - s.entroCierres).toBe(2000);
  });
});

describe('contar al recibir la mercancía', () => {
  it('con «cuántos quedaban», lo que falta se vende con su ganancia y después entra lo nuevo', async () => {
    const { guardarProveedor, registrarCompra } = await import('./compras');
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 4500, costo: 3750 }, 120);
    const pr = await guardarProveedor(t.db, t.dueno, { nombre: 'Mayorista' });
    const c = await registrarCompra(t.db, t.dueno, { proveedorId: pr.id, forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 200, costoUnit: 3750, quedaban: 3 }] });
    expect(c.vendidoConteo).toBe(117 * 4500);
    expect(await stockDe(t.db, arroz.id)).toBe(203);
    const s = await resumenSemana(t.db, t.dueno);
    expect(s.vendido).toBe(117 * 4500);
    expect(s.ganancia).toBe(117 * 750);
  });

  it('la semana es de lunes a domingo', async () => {
    const { semanaDe } = await import('./conteo');
    expect(semanaDe('2026-12-09')).toEqual({ lunes: '2026-12-07', domingo: '2026-12-13' });
    expect(semanaDe('2026-12-07')).toEqual({ lunes: '2026-12-07', domingo: '2026-12-13' });
    expect(semanaDe('2026-12-13', 1)).toEqual({ lunes: '2026-11-30', domingo: '2026-12-06' });
  });
});
