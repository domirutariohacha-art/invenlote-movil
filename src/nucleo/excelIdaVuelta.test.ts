import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { crearXlsx, leerHoja, type Celda } from './excel';
import { analizarImportacion, aplicarImportacion } from './importar';
import { libroExportar } from './exportar';
import { guardarProducto, listarProductos, stockDe } from './productos';
import { dia, ahora } from './tiempo';

let t: TiendaPrueba;
beforeEach(async () => { t = await tiendaPrueba(); });

describe('el Excel que exporta la app se puede volver a cargar', () => {
  it('se lee la hoja «Inventario»; cambiar precios no toca la cantidad', async () => {
    const aceite = await guardarProducto(t.db, t.dueno, { nombre: 'Aceite', precioVenta: 12000, costo: 10000, codigo: '7701' }, 6);
    await guardarProducto(t.db, t.dueno, { nombre: 'Panela', precioVenta: 2000 }, 10);
    const hoy = dia(ahora());
    const libro = await libroExportar(t.db, t.dueno, hoy, hoy);
    expect(libro[0].nombre).not.toBe('Inventario'); // la primera hoja es otra: igual se encuentra
    const inv = libro.find((h) => h.nombre === 'Inventario')!;
    // en el computador: sube el precio del aceite y pone que hay 4
    const fila = inv.filas.find((f) => f[0] === 'Aceite')!;
    fila[inv.filas[0].indexOf('Precio de venta')] = 13000;
    fila[inv.filas[0].indexOf('Cantidad')] = 4;
    const filas = await leerHoja(crearXlsx(libro));
    expect((filas[0] as Celda[])[0]).toBe('Producto');
    const a = await analizarImportacion(t.db, t.dueno, filas);
    expect(a).toMatchObject({ nuevos: [], errores: [], cantidadDistinta: 1 });
    expect(a.actualizar).toHaveLength(2);
    expect(await aplicarImportacion(t.db, t.dueno, a)).toEqual({ creados: 0, actualizados: 2, ajustados: 0 });
    const p = (await listarProductos(t.db, t.dueno)).find((x) => x.id === aceite.id)!;
    expect(p).toMatchObject({ precioVenta: 13000, stock: 6, costo: 10000 });
  });

  it('con «usar como conteo» la cantidad del archivo queda como ajuste', async () => {
    const aceite = await guardarProducto(t.db, t.dueno, { nombre: 'Aceite', precioVenta: 12000, codigo: '7701' }, 6);
    const panela = await guardarProducto(t.db, t.dueno, { nombre: 'Panela', precioVenta: 2000 }, 10);
    const a = await analizarImportacion(t.db, t.dueno, [['Nombre', 'Código', 'Precio de venta', 'Cantidad'], ['Aceite', '7701', 12000, 4], ['Panela', '', 2000, '']]);
    expect(await aplicarImportacion(t.db, t.dueno, a, { comoConteo: true })).toEqual({ creados: 0, actualizados: 2, ajustados: 1 });
    expect(await stockDe(t.db, aceite.id)).toBe(4);
    expect(await stockDe(t.db, panela.id)).toBe(10); // sin cantidad en el archivo: no se toca
    const [m] = await t.db.consultar<{ tipo: string; cantidad: number; motivo: string }>(
      "select tipo, cantidad, motivo from movimientos where producto_id = ? and tipo = 'AJUSTE'", [aceite.id]);
    expect(m).toEqual({ tipo: 'AJUSTE', cantidad: -2, motivo: 'Conteo desde Excel' });
  });
});

describe('archivo solo con código y costo', () => {
  it('actualiza el costo de los que ya existen sin tocar nombre, precio ni cantidad', async () => {
    const { tiendaPrueba } = await import('./pruebas/tienda');
    const { guardarProducto, buscarProducto, stockDe } = await import('./productos');
    const { analizarImportacion, aplicarImportacion } = await import('./importar');
    const t = await tiendaPrueba();
    const p = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz Pinillar', codigo: '7700798036139', precioVenta: 4500 }, 72);
    const a = await analizarImportacion(t.db, t.dueno, [['Código', 'Costo'], ['7700798036139', 3750], ['999', 100]]);
    expect(a.actualizar.length).toBe(1);
    expect(a.errores[0].mensaje).toMatch('No hay ningún producto con el código 999');
    await aplicarImportacion(t.db, t.dueno, a);
    const x = await buscarProducto(t.db, t.dueno, p.id);
    expect([x.nombre, x.precioVenta, x.costo]).toEqual(['Arroz Pinillar', 4500, 3750]);
    expect(await stockDe(t.db, p.id)).toBe(72);
  });
});
