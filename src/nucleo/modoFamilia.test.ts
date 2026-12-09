import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { guardarProducto, stockDe, type ProductoConStock } from './productos';
import { abrirTurno, resumenTurno } from './turnos';
import { guardarCliente, saldoCliente, buscarCliente } from './clientes';
import { guardarAjuste, leerAjuste } from './ajustes';
import { aplicarPedidoFamilia, deshacerCasa, colaFamilia, encolarPedido, guardarProductosFamilia, productosFamilia, quitarDeCola, cursorProductosFamilia, type PedidoFamilia } from './modoFamilia';

let t: TiendaPrueba;
let gaseosa: ProductoConStock;
beforeEach(async () => {
  t = await tiendaPrueba();
  gaseosa = await guardarProducto(t.db, t.dueno, { nombre: 'Gaseosa', precioVenta: 2600, costo: 2000 }, 1);
});

const pedido = (forma: PedidoFamilia['forma'], clienteId: string, extra: Partial<PedidoFamilia> = {}): PedidoFamilia => ({
  id: '91000000-0000-0000-0000-000000000001', cliente_id: clienteId, nombre: 'Juan', creado: '2026-12-09', forma, medio: null, estado: 'TOMADO',
  lineas: [{ producto_id: gaseosa.id, nombre: 'Gaseosa', unidad: 'UND', cantidad: 2, precio_unit: 2600, total: 5200 }], total: 5200, ...extra,
});

describe('pedidos de la familia en la caja abierta', () => {
  it('fiado: queda como venta en la caja de la cajera, a nombre de Juan, aunque el inventario diga que no hay y sin cupo', async () => {
    const juan = await guardarCliente(t.db, t.dueno, { nombre: 'Juan', cupo: 0, familia: true, familiaOpciones: ['FIADO', 'CASA'] });
    expect((await buscarCliente(t.db, juan.id)).familiaOpciones).toEqual(['FIADO', 'CASA']);
    const tu = await abrirTurno(t.db, t.cajera, 10000);
    await guardarAjuste(t.db, 'carrito_actual', '[{"algo":1}]'); // la cajera está armando otra venta
    const id = await aplicarPedidoFamilia(t.db, t.cajera, tu.id, pedido('FIADO', juan.id));
    expect(id).toBe('91000000-0000-0000-0000-000000000001');
    expect(await saldoCliente(t.db, juan.id)).toBe(5200);
    expect(await stockDe(t.db, gaseosa.id)).toBe(-1); // se llevaron 2 y el inventario decía 1
    expect((await resumenTurno(t.db, tu.id)).efectivoEsperado).toBe(10000); // el fiado no mete plata a la caja
    expect(await leerAjuste(t.db, 'carrito_actual')).toBe('[{"algo":1}]'); // no le borra la venta que estaba armando
    // si se intenta otra vez, no se repite
    await aplicarPedidoFamilia(t.db, t.cajera, tu.id, pedido('FIADO', juan.id));
    expect(await saldoCliente(t.db, juan.id)).toBe(5200);
  });

  it('pagado en efectivo: la plata entra a la caja', async () => {
    const juan = await guardarCliente(t.db, t.dueno, { nombre: 'Juan', familia: true });
    const tu = await abrirTurno(t.db, t.cajera, 10000);
    await aplicarPedidoFamilia(t.db, t.cajera, tu.id, pedido('PAGADO', juan.id, { medio: 'EFECTIVO' }));
    expect((await resumenTurno(t.db, tu.id)).efectivoEsperado).toBe(15200);
    expect(await saldoCliente(t.db, juan.id)).toBe(0);
  });

  it('para la casa: sale del inventario como consumo de la casa, sin venta ni plata; no se repite', async () => {
    const juan = await guardarCliente(t.db, t.dueno, { nombre: 'Juan', familia: true });
    const tu = await abrirTurno(t.db, t.cajera, 0);
    expect(await aplicarPedidoFamilia(t.db, t.cajera, tu.id, pedido('CASA', juan.id))).toBeNull();
    await aplicarPedidoFamilia(t.db, t.cajera, tu.id, pedido('CASA', juan.id));
    expect(await stockDe(t.db, gaseosa.id)).toBe(-1);
    const [m] = await t.db.consultar<{ tipo: string; motivo: string; costo_unit: number }>("select tipo, motivo, costo_unit from movimientos where tipo = 'PERDIDA'");
    expect(m.motivo).toContain('Para la casa: Juan');
    expect(m.costo_unit).toBe(2000);
    expect((await t.db.consultar<{ n: number }>('select count(*) n from ventas'))[0].n).toBe(0);
    expect((await resumenTurno(t.db, tu.id)).efectivoEsperado).toBe(0);
  });
});

describe('celular de familia', () => {
  it('guarda los productos que baja (sin costos) y la cola de lo que falta enviar', async () => {
    expect(await cursorProductosFamilia(t.db)).toEqual({ desde: '', id: null });
    await guardarProductosFamilia(t.db, [
      { id: 'p1', nombre: 'Pan', codigo: '7701', codigo_paca: null, paca: null, precio_venta: 500, precio_paca: null, unidad: 'UND', foto: null, activo: 1, borrado: 0, cambiado: '2026-12-01' },
      { id: 'p2', nombre: 'Viejo', codigo: null, codigo_paca: null, paca: null, precio_venta: 100, precio_paca: null, unidad: 'UND', foto: null, activo: 1, borrado: 1, cambiado: '2026-12-02' },
    ]);
    expect((await productosFamilia(t.db)).map((p) => [p.nombre, p.costo])).toEqual([['Pan', null]]);
    expect(await cursorProductosFamilia(t.db)).toEqual({ desde: '2026-12-02', id: 'p2' });
    const x = await encolarPedido(t.db, { lineas: [{ producto_id: 'p1', cantidad: 2 }], forma: 'FIADO', medio: null, total: 1000, nombres: ['Pan'] });
    expect((await colaFamilia(t.db)).map((c) => c.id)).toEqual([x.id]);
    await quitarDeCola(t.db, x.id);
    expect(await colaFamilia(t.db)).toEqual([]);
  });
});

describe('QR fijo de la familia', () => {
  it('el QR lleva a la página de InvenLote y la app saca el código del enlace o de lo escrito', async () => {
    const { codigoDeQr, enlaceQrFamilia } = await import('./modoFamilia');
    const enlace = enlaceQrFamilia('AB12CD34EF');
    expect(enlace).toBe('https://domirutariohacha-art.github.io/invenlote-movil/?familia=AB12CD34EF');
    expect(codigoDeQr(enlace)).toBe('AB12CD34EF');
    expect(codigoDeQr(' ab12-cd34 ef ')).toBe('AB12CD34EF');
  });
});

describe('deshacer «para la casa»', () => {
  it('los productos vuelven al inventario una sola vez', async () => {
    const juan = await guardarCliente(t.db, t.dueno, { nombre: 'Juan', familia: true });
    const tu = await abrirTurno(t.db, t.cajera, 0);
    await aplicarPedidoFamilia(t.db, t.cajera, tu.id, pedido('CASA', juan.id));
    expect(await stockDe(t.db, gaseosa.id)).toBe(-1);
    await deshacerCasa(t.db, t.dueno, pedido('CASA', juan.id));
    await deshacerCasa(t.db, t.dueno, pedido('CASA', juan.id));
    expect(await stockDe(t.db, gaseosa.id)).toBe(1);
    await expect(deshacerCasa(t.db, t.dueno, pedido('FIADO', juan.id))).rejects.toThrow('historial de ventas');
  });
});
