import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { buscarProducto, guardarProducto, listarProductos, registrarEntrada } from './productos';
import { Catalogo } from './catalogo';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abrirTurno } from './turnos';
import { costoPorUnidad, enPacas, ganancia, nivelGanancia, precioConPorcentaje, redondearPrecio } from './precios';
import { alertasNuevas, alertasTrasVenta, estadoStock, minimoSugerido, pedidoSugerido, resumenAlertas, textoPedido } from './alertas';
import { dia, ahora } from './tiempo';

let t: TiendaPrueba;
beforeEach(async () => { t = await tiendaPrueba(); });

describe('cambio de pacas y precios', () => {
  it('cuentas de precios: costo por unidad, ganancia, precio con porcentaje y redondeo', () => {
    expect(costoPorUnidad(15600, 6)).toBe(2600);
    expect(costoPorUnidad(85000, 24)).toBe(3542);
    expect(ganancia(3500, 2600)).toEqual({ pesos: 900, sobreVenta: 26, sobreCosto: 35 });
    expect(ganancia(3500, 0)).toBeNull();
    expect(precioConPorcentaje(2600, 25)).toBe(3500); // 3.466,67 → 3.500
    expect(redondearPrecio(1420)).toBe(1450);
    expect(redondearPrecio(3401)).toBe(3500);
    expect(nivelGanancia(ganancia(2500, 2700))).toBe('pierde');
    expect(nivelGanancia(ganancia(1050, 1000))).toBe('poco');
    expect(nivelGanancia(null)).toBe('sin-costo');
  });

  it('el inventario va en unidades; se muestra en pacas y sueltas', () => {
    expect(enPacas(21, 6)).toBe('3 pacas y 3 sueltas');
    expect(enPacas(12, 6)).toBe('2 pacas');
    expect(enPacas(4, 6)).toBeNull();
    expect(enPacas(10, null)).toBeNull();
  });

  it('el código de la paca vende la paca completa con su precio especial; la unidad se vende sola', async () => {
    const costena = await guardarProducto(t.db, t.dueno, { nombre: 'Costeña lata', precioVenta: 3500, costo: 2600, codigo: '770100', paca: 6, codigoPaca: '770106', precioPaca: 19000 }, 24);
    const cat = new Catalogo(await listarProductos(t.db, t.dueno, true));
    expect(cat.leerCodigo('770106')).toMatchObject({ paca: true });
    expect(cat.leerCodigo('770100')).toMatchObject({ paca: false });
    const c = new Carrito();
    c.agregarPaca(cat.leerCodigo('770106')!.producto);
    c.agregar(cat.porCodigo('770100')!);
    expect(c.lineas[0]).toMatchObject({ cantidad: 7, descuento: 2000 });
    expect(c.total()).toBe(19000 + 3500);
    const turno = (await abrirTurno(t.db, t.dueno, 0)).id;
    await cobrar(t.db, t.dueno, turno, c, [{ medio: 'EFECTIVO', valor: c.total() }]);
    expect((await buscarProducto(t.db, t.dueno, costena.id)).stock).toBe(17);
  });

  it('el código de la paca no puede repetirse ni ser igual al de la unidad', async () => {
    await guardarProducto(t.db, t.dueno, { nombre: 'Gaseosa', precioVenta: 2500, codigo: '111', paca: 12, codigoPaca: '222' });
    await expect(guardarProducto(t.db, t.dueno, { nombre: 'Otra', precioVenta: 1000, codigo: '222' })).rejects.toThrow('código 222');
    await expect(guardarProducto(t.db, t.dueno, { nombre: 'Rara', precioVenta: 1000, codigo: '333', paca: 6, codigoPaca: '333' })).rejects.toThrow('distinto');
  });
});

describe('cambio de alertas', () => {
  it('avisa al vender lo que quedó en el mínimo o se acabó', async () => {
    const arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, stockMinimo: 5 }, 7);
    const pan = await guardarProducto(t.db, t.dueno, { nombre: 'Pan', precioVenta: 500 }, 2);
    const turno = (await abrirTurno(t.db, t.dueno, 0)).id;
    const c = new Carrito();
    c.agregar(arroz, 3);
    c.agregar(pan, 2);
    await cobrar(t.db, t.dueno, turno, c, [{ medio: 'EFECTIVO', valor: c.total() }]);
    expect(await alertasTrasVenta(t.db, t.dueno, [arroz.id, pan.id])).toEqual(['Quedan 4 de Arroz: hay que pedir', 'Se acabó Pan']);
    const r = await resumenAlertas(t.db, t.dueno);
    expect([r.agotados.map((p) => p.nombre), r.seAcaban.map((p) => p.nombre)]).toEqual([['Pan'], ['Arroz']]);
    expect(estadoStock({ stock: 10, stockMinimo: 0 })).toBe('bien');
  });

  it('la notificación avisa una sola vez, y otra vez si se vuelve a acabar', async () => {
    const pan = await guardarProducto(t.db, t.dueno, { nombre: 'Pan', precioVenta: 500 }, 0);
    expect((await alertasNuevas(t.db, t.dueno)).map((a) => a.texto)).toEqual(['Se acabó Pan']);
    expect(await alertasNuevas(t.db, t.dueno)).toEqual([]);
    await registrarEntrada(t.db, t.dueno, pan.id, 10);
    expect(await alertasNuevas(t.db, t.dueno)).toEqual([]);
    const turno = (await abrirTurno(t.db, t.dueno, 0)).id;
    const c = new Carrito();
    c.agregar(await buscarProducto(t.db, t.dueno, pan.id), 10);
    await cobrar(t.db, t.dueno, turno, c, [{ medio: 'EFECTIVO', valor: c.total() }]);
    expect((await alertasNuevas(t.db, t.dueno)).map((a) => a.texto)).toEqual(['Se acabó Pan']);
  });

  it('el pedido sugerido alcanza para dos semanas y redondea a pacas completas', async () => {
    const gaseosa = await guardarProducto(t.db, t.dueno, { nombre: 'Gaseosa', precioVenta: 2500, stockMinimo: 6, paca: 12 }, 30);
    const turno = (await abrirTurno(t.db, t.dueno, 0)).id;
    const c = new Carrito();
    c.agregar(gaseosa, 26); // se venden 26 en estas 4 semanas → 6,5 por semana; quedan 4
    await cobrar(t.db, t.dueno, turno, c, [{ medio: 'EFECTIVO', valor: c.total() }]);
    const p = await pedidoSugerido(t.db, t.dueno, dia(ahora()));
    expect(p).toEqual([expect.objectContaining({ nombre: 'Gaseosa', hay: 4, pacas: 1, pedir: 12 })]); // objetivo 13 − 4 = 9 → 1 paca
    expect(textoPedido(p, 'Tienda Rosita')).toContain('• Gaseosa: 1 paca de 12');
    expect(minimoSugerido(6.5)).toBe(7);
  });
});

describe('foto de la paca', () => {
  it('se guarda aparte, se puede quitar, y se borra si deja de venir en paca', async () => {
    const t2 = await tiendaPrueba();
    const p = await guardarProducto(t2.db, t2.dueno, { nombre: 'Oreo', precioVenta: 1300, foto: 'data:u', paca: 12, fotoPaca: 'data:p' });
    expect((await buscarProducto(t2.db, t2.dueno, p.id)).fotoPaca).toBe('data:p');
    // editar sin tocar la foto de la paca la deja como estaba
    await guardarProducto(t2.db, t2.dueno, { ...(await buscarProducto(t2.db, t2.dueno, p.id)), fotoPaca: undefined, precioVenta: 1400 });
    expect((await buscarProducto(t2.db, t2.dueno, p.id)).fotoPaca).toBe('data:p');
    // quitar las fotos
    await guardarProducto(t2.db, t2.dueno, { ...(await buscarProducto(t2.db, t2.dueno, p.id)), foto: null, fotoPaca: null });
    const q = await buscarProducto(t2.db, t2.dueno, p.id);
    expect([q.foto, q.fotoPaca]).toEqual([null, null]);
    await guardarProducto(t2.db, t2.dueno, { ...q, fotoPaca: 'data:p2' });
    await guardarProducto(t2.db, t2.dueno, { ...(await buscarProducto(t2.db, t2.dueno, p.id)), paca: null });
    expect((await buscarProducto(t2.db, t2.dueno, p.id)).fotoPaca).toBeNull();
  });
});
