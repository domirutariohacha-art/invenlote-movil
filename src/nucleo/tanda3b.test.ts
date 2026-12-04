import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarNegocio, leerNegocio } from './negocio';
import { datosComprobante } from './comprobante';
import { crearXlsx, leerHoja } from './excel';
import { analizarImportacion, aplicarImportacion, plantillaProductos } from './importar';
import { libroExportar } from './exportar';
import { guardarProducto, listarProductos, stockDe, listarCategorias } from './productos';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abrirTurno } from './turnos';
import { guardarCliente } from './clientes';
import { guardarAjuste } from './ajustes';
import { guardarCategoriaGasto, registrarGasto } from './gastos';

let t: TiendaPrueba;
beforeEach(async () => { t = await tiendaPrueba(); });

describe('mi negocio', () => {
  it('sin datos usa el nombre de la tienda y el mensaje de gracias de siempre', async () => {
    const n = await leerNegocio(t.db, 'Tienda La Florida');
    expect(n.nombre).toBe('Tienda La Florida');
    expect(n.gracias).toBe('GRACIAS POR SU COMPRA');
    expect(n.logo).toBeNull();
  });

  it('la administradora guarda los datos y se pueden leer', async () => {
    await guardarNegocio(t.db, t.dueno, { nombre: ' Tienda Rosita ', nit: '123', direccion: 'Calle 1', telefono: '300', ciudad: 'Riohacha',
      regimen: 'No responsable de IVA', gracias: 'Vuelva pronto', pie: '', logo: 'data:image/png;base64,AAA' });
    const n = await leerNegocio(t.db, 'x');
    expect(n.nombre).toBe('Tienda Rosita');
    expect(n.logo).toBe('data:image/png;base64,AAA');
    await guardarNegocio(t.db, t.dueno, { ...n, nit: '999' });
    expect((await t.db.consultar('select * from negocio')).length).toBe(1); // una sola fila, se actualiza
    expect((await leerNegocio(t.db, 'x')).nit).toBe('999');
  });

  it('la cajera o el celular de la tendera no lo cambian', async () => {
    await expect(guardarNegocio(t.db, t.cajera, { nombre: 'X' })).rejects.toThrow('administrador');
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(guardarNegocio(t.db, t.dueno, { nombre: 'X' })).rejects.toThrow('celular de la administradora');
  });

  it('el nombre no puede quedar vacío', async () => {
    await expect(guardarNegocio(t.db, t.dueno, { nombre: '  ' })).rejects.toThrow('nombre');
  });
});

describe('comprobante', () => {
  it('trae negocio, productos con su unitario, pagos, vueltas y quién atendió', async () => {
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500 }, 10);
    const azucar = await guardarProducto(t.db, t.dueno, { nombre: 'Azúcar', precioVenta: 3000, unidad: 'LB' }, 10);
    await guardarNegocio(t.db, t.dueno, { nombre: 'Tienda Rosita', nit: '123' });
    const turno = (await abrirTurno(t.db, t.cajera, 0)).id;
    const c = new Carrito();
    c.agregar(arroz, 2);
    c.descuento(0, 500);
    c.agregarPorValor(azucar, 1500);
    const rosa = await guardarCliente(t.db, t.dueno, { nombre: 'Doña Rosa', cupo: 50000 });
    const v = await cobrar(t.db, t.cajera, turno, c, [{ medio: 'EFECTIVO', valor: 5000 }, { medio: 'FIADO', valor: 1500 }], rosa.id);
    const d = await datosComprobante(t.db, v.id, 'Tienda');
    expect(d.negocio.nombre).toBe('Tienda Rosita');
    expect(d.numero).toBe(v.numero);
    expect(d.atendio).toBe('Ana');
    expect(d.cliente).toBe('Doña Rosa');
    expect(d.lineas[0]).toMatchObject({ nombre: 'Arroz', cantidad: '2', unitario: '$ 2.500', bruto: 5000, descuento: 500 });
    expect(d.lineas[1].unitario).toBe('$ 3.000/lb');
    expect(d.total).toBe(6000);
    expect(d.pagos).toEqual([{ medio: 'Efectivo', valor: 4500 }, { medio: 'Fiado', valor: 1500 }]); // el efectivo sin las vueltas
    expect(d.recibidoEfectivo).toBe(5000);
    expect(d.vueltas).toBe(500);
    expect(d.anulada).toBe(false);
    expect(d.items).toBe(2);
    expect(d.productos).toBe(3); // 2 arroces + 1 cosa a granel
  });
});

describe('excel', () => {
  it('lo que se escribe se vuelve a leer igual (texto, números, tildes y celdas vacías)', async () => {
    const bytes = crearXlsx([{ nombre: 'Productos', filas: [['Nombre', 'Precio'], ['Azúcar & café <1>', 2500], ['', 3.5]] }, { nombre: 'Otra', filas: [['x']] }]);
    const filas = await leerHoja(bytes);
    expect(filas).toEqual([['Nombre', 'Precio'], ['Azúcar & café <1>', 2500], ['', 3.5]]);
  });

  it('también lee CSV con punto y coma o coma', async () => {
    const enc = new TextEncoder();
    expect(await leerHoja(enc.encode('Nombre;Precio\n"Arroz; diana";2.500\n'))).toEqual([['Nombre', 'Precio'], ['Arroz; diana', '2.500']]);
    expect(await leerHoja(enc.encode('﻿Nombre,Precio\r\nPan,500\r\n'))).toEqual([['Nombre', 'Precio'], ['Pan', '500']]);
  });

  it('un archivo que no es Excel ni CSV da un error claro', async () => {
    await expect(leerHoja(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).rejects.toThrow('No se pudo leer');
  });
});

describe('importar productos', () => {
  it('carga entero el productos.csv que exporta DomiRuta', async () => {
    const { readFileSync } = await import('node:fs');
    const filas = await leerHoja(new Uint8Array(readFileSync(new URL('./pruebas/archivos/domiruta-productos.csv', import.meta.url))));
    const a = await analizarImportacion(t.db, t.dueno, filas);
    expect(a.errores).toEqual([]);
    expect(a.nuevos).toHaveLength(194);
    expect(await aplicarImportacion(t.db, t.dueno, a)).toEqual({ creados: 194, actualizados: 0, ajustados: 0 });
    const lista = await listarProductos(t.db, t.dueno);
    // el 0 del comienzo del código se conserva; el costo 0 queda «sin costo»
    expect(lista.find((p) => p.codigo === '0799192211430')).toMatchObject({ nombre: 'Aceite Mi Palma 3250 ml , Ref 900', precioVenta: 5500, costo: 4160, stock: 19, stockMinimo: 5 });
    expect(lista.find((p) => p.nombre === 'Huevos')).toMatchObject({ codigo: null, costo: null, stock: 45 });
    // tres presentaciones de Coca-Cola con el mismo nombre y distinto código: las tres entran
    expect(lista.filter((p) => p.nombre === 'Gaseosa Coca-Cola Sabor Original')).toHaveLength(3);
    expect((await listarCategorias(t.db)).length).toBe(11);
    // importarlo otra vez actualiza (por código o por nombre) y no duplica
    const b = await analizarImportacion(t.db, t.dueno, filas);
    expect([b.nuevos.length, b.actualizar.length]).toEqual([0, 194]);
  });


  it('la plantilla trae los encabezados que se esperan', () => {
    expect(plantillaProductos()[0]).toEqual(['nombre', 'codigo', 'unidad', 'precio_venta', 'precio_compra', 'stock', 'minimo', 'categoria']); // las de DomiRuta
  });

  it('separa nuevos, los que ya existen y las filas con error, sin tocar nada todavía', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'Arroz Diana 500 g', precioVenta: 2500, codigo: '770111' }, 5);
    const filas = [
      ['nombre', 'codigo', 'categoria', 'unidad', 'precio', 'costo', 'cantidad', 'minimo'],
      ['Arroz Diana', '770111', 'Granos', 'und', '$ 2.700', '2.100', '10', '3'], // mismo código: se actualiza
      ['Azúcar', '', 'Granos', 'libra', 3000, 2400, 20, 5],
      ['', '', '', '', '', '', '', ''], // vacía: se ignora
      ['Sin precio', '', '', '', '', '', '', ''],
      ['Raro', '', '', 'galón', 1000, '', '', ''],
      ['Azúcar', '', '', '', 3100, '', '', ''], // repetido dentro del archivo
    ];
    const a = await analizarImportacion(t.db, t.dueno, filas);
    expect(a.nuevos.map((p) => p.nombre)).toEqual(['Azúcar']);
    expect(a.nuevos[0]).toMatchObject({ unidad: 'LB', precioVenta: 3000, costo: 2400, cantidad: 20, stockMinimo: 5, categoria: 'Granos' });
    expect(a.actualizar.map((p) => p.nombre)).toEqual(['Arroz Diana']);
    expect(a.errores).toEqual([
      { fila: 5, mensaje: 'Falta el precio de venta' },
      { fila: 6, mensaje: 'Unidad «galón» no se conoce (use und, lb o kg)' },
      { fila: 7, mensaje: 'Azúcar está repetido en el archivo' },
    ]);
    expect((await listarProductos(t.db, t.dueno)).length).toBe(1);
  });

  it('al aplicar crea categorías, productos con su cantidad y actualiza precios sin tocar el stock', async () => {
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, codigo: '770111' }, 5);
    const a = await analizarImportacion(t.db, t.dueno, [
      ['Nombre', 'Código', 'Categoría', 'Unidad', 'Precio de venta', 'Costo', 'Cantidad', 'Mínimo'],
      ['Arroz', '770111', '', '', 2700, '', 99, ''],
      ['Azúcar', '', 'Granos', 'lb', 3000, 2400, 20, 5],
      ['Fríjol', '', 'granos', '', 4000, '', '', ''],
    ]);
    const r = await aplicarImportacion(t.db, t.dueno, a);
    expect(r).toEqual({ creados: 2, actualizados: 1, ajustados: 0 });
    const lista = await listarProductos(t.db, t.dueno);
    expect(lista.find((p) => p.id === arroz.id)).toMatchObject({ precioVenta: 2700, stock: 5 });
    const azucar = lista.find((p) => p.nombre === 'Azúcar')!;
    expect(await stockDe(t.db, azucar.id)).toBe(20);
    expect((await listarCategorias(t.db)).map((c) => c.nombre)).toEqual(['Granos']); // «granos» es la misma
  });

  it('necesita permiso para editar productos', async () => {
    await expect(analizarImportacion(t.db, t.cajera, [['Nombre']])).rejects.toThrow('permiso');
  });
});

describe('exportar a Excel', () => {
  it('arma las hojas de ventas, detalle, gastos, inventario y fiado del periodo', async () => {
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    const turno = (await abrirTurno(t.db, t.dueno, 0)).id;
    const c = new Carrito();
    c.agregar(arroz, 2);
    await cobrar(t.db, t.dueno, turno, c, [{ medio: 'NEQUI', valor: 5000 }]);
    const cat = await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Servicios' });
    await registrarGasto(t.db, t.dueno, { categoriaId: cat.id, descripcion: 'Luz', valor: 30000, medio: 'EFECTIVO', forma: 'CONTADO' });
    const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
    const hojas = await libroExportar(t.db, t.dueno, hoy, hoy);
    expect(hojas.map((h) => h.nombre)).toEqual(['Ventas', 'Detalle de ventas', 'Gastos', 'Inventario', 'Fiado']);
    const ventas = hojas[0].filas;
    expect(ventas[0]).toContain('Total');
    expect(ventas[1]).toContain(5000);
    expect(ventas[1]).toContain('Nequi');
    const inv = hojas[3].filas;
    expect(inv[0]).toContain('Costo');
    expect(inv[1]).toEqual(expect.arrayContaining(['Arroz', 8, 2500, 2000]));
    expect(hojas[2].filas[1]).toEqual(expect.arrayContaining(['Luz', 30000]));
  });

  it('solo un administrador y en el celular de la administradora', async () => {
    const hoy = '2026-12-01';
    await expect(libroExportar(t.db, t.cajera, hoy, hoy)).rejects.toThrow('administrador');
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(libroExportar(t.db, t.dueno, hoy, hoy)).rejects.toThrow('celular de la administradora');
  });
});

describe('arreglos de la revisión', () => {
  it('un CSV guardado por Excel en Windows (ANSI) se lee con tildes', async () => {
    const ansi = new Uint8Array([...'Nombre;Categor'].map((c) => c.charCodeAt(0)).concat([0xed, 0x61, 0x0a], [...'Az'].map((c) => c.charCodeAt(0)), [0xfa], [...'car;Granos\n'].map((c) => c.charCodeAt(0))));
    expect(await leerHoja(ansi)).toEqual([['Nombre', 'Categoría'], ['Azúcar', 'Granos']]);
  });

  it('una fila vacía en el Excel no se come la siguiente, y se leen etiquetas con prefijo', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const hoja = '<x:worksheet xmlns:x="m"><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>Nombre</x:t></x:is></x:c></x:row><x:row r="2"/>'
      + '<x:row r="3"><x:c r="A3" t="inlineStr"><x:is><x:t>Pan</x:t></x:is></x:c><x:c r="B3"><x:v>500</x:v></x:c></x:row></x:sheetData></x:worksheet>';
    const bytes = zipSync({ 'xl/worksheets/sheet1.xml': strToU8(hoja) });
    expect(await leerHoja(bytes)).toEqual([['Nombre'], [], ['Pan', 500]]);
  });

  it('actualizar sin columna Unidad no cambia un producto de libra a unidad; «0.250» kg es un cuarto', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'Arroz a granel', precioVenta: 2000, unidad: 'LB' }, 10);
    const a = await analizarImportacion(t.db, t.dueno, [['Nombre', 'Precio', 'Cantidad', 'Código'], ['Arroz a granel', 2200, '', ''], ['Queso', 14000, '0.250', 7702511000014]]);
    expect(a.nuevos[0]).toMatchObject({ cantidad: 0.25, codigo: '7702511000014' });
    await aplicarImportacion(t.db, t.dueno, a);
    const arroz = (await listarProductos(t.db, t.dueno)).find((p) => p.nombre === 'Arroz a granel')!;
    expect(arroz).toMatchObject({ unidad: 'LB', precioVenta: 2200 });
  });

  it('un código que Excel volvió «7,70251E+12» se avisa en vez de crear un producto con ese código', async () => {
    const a = await analizarImportacion(t.db, t.dueno, [['Nombre', 'Código', 'Precio'], ['Gaseosa', '7,70251E+12', 2500]]);
    expect(a.nuevos).toEqual([]);
    expect(a.errores[0].mensaje).toContain('lo dañó Excel');
  });

  it('si una fila falla al cargar, no queda nada a medias', async () => {
    const a = await analizarImportacion(t.db, t.dueno, [['Nombre', 'Precio'], ['Uno', 1000], ['Dos', 2000]]);
    a.nuevos[1].precioVenta = 0; // forzar que la segunda falle
    await expect(aplicarImportacion(t.db, t.dueno, a)).rejects.toThrow();
    expect(await listarProductos(t.db, t.dueno)).toEqual([]);
  });

  it('la cajera anota gastos pero no arma categorías, fijos ni presupuesto', async () => {
    const { guardarFijo } = await import('./gastos');
    const { asignarPresupuesto } = await import('./cartera');
    await expect(guardarCategoriaGasto(t.db, t.cajera, { nombre: 'X' })).rejects.toThrow('administrador');
    const cat = await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Servicios' });
    await expect(guardarFijo(t.db, t.cajera, { nombre: 'Arriendo', categoriaId: cat.id, valor: 1, dia: 1, medio: 'EFECTIVO' })).rejects.toThrow('administrador');
    await expect(asignarPresupuesto(t.db, t.cajera, cat.id, '2026-12', 1000, false)).rejects.toThrow('administrador');
  });

  it('un logo muy pesado no se guarda (no frenaría la sincronización)', async () => {
    await expect(guardarNegocio(t.db, t.dueno, { nombre: 'X', logo: 'data:image/png;base64,' + 'A'.repeat(260_000) })).rejects.toThrow('logo');
  });
});
