import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { buscarProducto, guardarProducto, registrarEntrada, registrarPerdida, stockDe, type ProductoConStock } from './productos';
import { guardarProveedor, registrarCompra } from './compras';
import { Carrito } from './carrito';
import { cobrar, anularVenta } from './ventas';
import { abrirTurno } from './turnos';
import { ganancia, gananciaPorProducto } from './reportes';
import { clientesQueMasCompran, comprasCliente, guardarCliente, resumenCliente } from './clientes';
import { lotesDe, porVencer, retirarVencido } from './lotes';
import { cambio, porDia, porHora, porMes, resultadoMes, ritmoProducto } from './finanzas';
import { guardarCategoriaGasto, registrarGasto } from './gastos';
import { guardarAjuste } from './ajustes';
import { dia, ahora } from './tiempo';

let t: TiendaPrueba;
let arroz: ProductoConStock;
let turno: string;
const HOY = dia(ahora());
const MES = HOY.slice(0, 7);

async function vender(p: ProductoConStock, n: number, medio: 'EFECTIVO' | 'FIADO' = 'EFECTIVO', clienteId: string | null = null) {
  const c = new Carrito();
  c.agregar(p, n);
  return cobrar(t.db, t.dueno, turno, c, [{ medio, valor: c.total() }], clienteId);
}

beforeEach(async () => {
  t = await tiendaPrueba();
  arroz = await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 50);
  turno = (await abrirTurno(t.db, t.dueno, 0)).id;
});

describe('cambio de ganancias', () => {
  it('quedan 20 a $2.000 y llegan 50 a $2.200: quedan 70 a costo promedio $2.143', async () => {
    await vender(arroz, 30);
    const prov = await guardarProveedor(t.db, t.dueno, { nombre: 'Costa', plazoDias: 0 });
    await registrarCompra(t.db, t.dueno, { proveedorId: prov.id, forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 50, costoUnit: 2200 }] });
    const a = await buscarProducto(t.db, t.dueno, arroz.id);
    expect(a.stock).toBe(70);
    expect(a.costo).toBe(2143);
    await vender(a, 10);
    const g = await ganancia(t.db, t.dueno, HOY, HOY);
    expect(g.ganancia).toBe(30 * 500 + 10 * (2500 - 2143));
  });

  it('si no quedaba nada, el costo es el de lo que llegó; la entrada desde el producto también promedia', async () => {
    await vender(arroz, 50);
    await registrarEntrada(t.db, t.dueno, arroz.id, 10, { costo: 2400 });
    expect((await buscarProducto(t.db, t.dueno, arroz.id)).costo).toBe(2400);
    await registrarEntrada(t.db, t.dueno, arroz.id, 10, { costo: 2600 });
    expect((await buscarProducto(t.db, t.dueno, arroz.id)).costo).toBe(2500);
    await registrarEntrada(t.db, t.dueno, arroz.id, 5); // sin costo: no cambia el costo
    expect((await buscarProducto(t.db, t.dueno, arroz.id)).costo).toBe(2500);
  });

  it('lo vendido sin costo no se cuenta como ganancia: va aparte', async () => {
    const huevo = await guardarProducto(t.db, t.dueno, { nombre: 'Huevo', precioVenta: 600 }, 30);
    await vender(arroz, 2);
    await vender(huevo, 10);
    const g = await ganancia(t.db, t.dueno, HOY, HOY);
    expect(g).toEqual({ ventas: 11000, costo: 4000, ganancia: 1000, sinCosto: 6000 });
    const p = await gananciaPorProducto(t.db, t.dueno, HOY, HOY);
    expect(p.map((x) => [x.nombre, x.ganancia, x.margen])).toEqual([['Arroz', 1000, 20], ['Huevo', null, null]]);
  });

  it('lo dañado sale del inventario y cuenta como pérdida del mes', async () => {
    await registrarPerdida(t.db, t.dueno, arroz.id, 3, 'Se mojaron');
    expect(await stockDe(t.db, arroz.id)).toBe(47);
    expect((await resultadoMes(t.db, t.dueno, MES)).perdidas).toBe(6000);
    await expect(registrarPerdida(t.db, t.dueno, arroz.id, 100, 'x')).rejects.toThrow('Solo hay 47');
  });
});

describe('cambio de clientes', () => {
  it('cuenta lo que compra cada cliente, de contado y fiado, y lo que más lleva', async () => {
    const rosa = await guardarCliente(t.db, t.dueno, { nombre: 'Doña Rosa', cupo: 50000 });
    const pan = await guardarProducto(t.db, t.dueno, { nombre: 'Pan', precioVenta: 500 }, 100);
    await vender(arroz, 2, 'EFECTIVO', rosa.id);
    await vender(pan, 4, 'FIADO', rosa.id);
    const anulada = await vender(pan, 10, 'EFECTIVO', rosa.id);
    await anularVenta(t.db, t.dueno, anulada.id, 'error');
    const r = await resumenCliente(t.db, rosa.id, MES);
    expect(r).toMatchObject({ comprado: 7000, compradoMes: 7000, visitas: 2, saldo: 2000 });
    expect(r.masCompra.map((m) => m.nombre)).toEqual(['Arroz', 'Pan']);
    const compras = await comprasCliente(t.db, rosa.id);
    expect(compras.map((c) => [c.total, c.fiado, c.anulada])).toEqual([[5000, 0, true], [2000, 2000, false], [5000, 0, false]]);
    expect(compras[2].productos).toBe('Arroz x2');
    const top = await clientesQueMasCompran(t.db);
    expect(top[0]).toMatchObject({ nombre: 'Doña Rosa', comprado: 7000, visitas: 2 });
  });
});

describe('cambio de lotes (vencimientos)', () => {
  it('cada llegada es un lote; se vende primero lo que vence primero', async () => {
    const leche = await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 4000, costo: 3000 }, 20, '2026-12-15');
    await registrarEntrada(t.db, t.dueno, leche.id, 50, { costo: 3000, vence: '2027-03-30' });
    expect((await lotesDe(t.db, leche.id)).lotes.map((l) => [l.vence, l.quedan])).toEqual([['2026-12-15', 20], ['2027-03-30', 50]]);
    await vender(await buscarProducto(t.db, t.dueno, leche.id), 25);
    expect((await lotesDe(t.db, leche.id)).lotes.map((l) => [l.vence, l.quedan])).toEqual([['2027-03-30', 45]]);
    expect((await buscarProducto(t.db, t.dueno, leche.id)).controlaVence).toBe(true);
  });

  it('avisa lo que vence pronto y lo vencido se retira como pérdida', async () => {
    const leche = await guardarProducto(t.db, t.dueno, { nombre: 'Leche', precioVenta: 4000, costo: 3000 }, 6, '2026-12-01');
    await registrarEntrada(t.db, t.dueno, leche.id, 10, { vence: '2026-12-20' });
    await registrarEntrada(t.db, t.dueno, leche.id, 10, { vence: '2027-06-01' });
    const pv = await porVencer(t.db, '2026-12-04', 30);
    expect(pv.map((x) => [x.vence, x.quedan, x.dias])).toEqual([['2026-12-01', 6, -3], ['2026-12-20', 10, 16]]);
    expect(await retirarVencido(t.db, t.dueno, leche.id, pv[0].loteId)).toBe(6);
    expect(await stockDe(t.db, leche.id)).toBe(20);
    expect((await porVencer(t.db, '2026-12-04', 30)).map((x) => x.vence)).toEqual(['2026-12-20']);
  });

  it('retirar un lote vencido lo saca aunque haya mercancía sin fecha (y no se puede retirar dos veces)', async () => {
    // 50 de arroz sin fecha; llega un lote de 10 que ya venció
    await registrarEntrada(t.db, t.dueno, arroz.id, 10, { vence: '2026-11-01' });
    const [l] = (await lotesDe(t.db, arroz.id)).lotes;
    expect(await retirarVencido(t.db, t.dueno, arroz.id, l.id)).toBe(10);
    const despues = await lotesDe(t.db, arroz.id);
    expect(despues.lotes).toEqual([]);
    expect(despues.sinFecha).toBe(50);
    await expect(retirarVencido(t.db, t.dueno, arroz.id, l.id)).rejects.toThrow('ya no queda nada');
  });

  it('una compra con fecha deja su lote; lo que había sin fecha queda aparte', async () => {
    const prov = await guardarProveedor(t.db, t.dueno, { nombre: 'Costa', plazoDias: 0 });
    await registrarCompra(t.db, t.dueno, { proveedorId: prov.id, forma: 'CONTADO', lineas: [{ productoId: arroz.id, cantidad: 30, costoUnit: 2000, vence: '2027-05-01' }] });
    const l = await lotesDe(t.db, arroz.id);
    expect(l.lotes.map((x) => x.quedan)).toEqual([30]);
    expect(l.sinFecha).toBe(50);
  });
});

describe('cambio de finanzas', () => {
  it('el resultado del mes resta costo, gastos y pérdidas', async () => {
    await vender(arroz, 10); // vende 25.000, costo 20.000
    const cat = await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Servicios' });
    const equipos = await guardarCategoriaGasto(t.db, t.dueno, { nombre: 'Equipos', inversion: true });
    await registrarGasto(t.db, t.dueno, { categoriaId: cat.id, descripcion: 'Luz', valor: 3000, medio: 'EFECTIVO', forma: 'CONTADO' });
    await registrarGasto(t.db, t.dueno, { categoriaId: equipos.id, descripcion: 'Nevera', valor: 900000, medio: 'EFECTIVO', forma: 'CONTADO' });
    await registrarPerdida(t.db, t.dueno, arroz.id, 1, 'Roto');
    const r = await resultadoMes(t.db, t.dueno, MES);
    expect(r).toMatchObject({ ventas: 25000, costo: 20000, gananciaBruta: 5000, gastos: 3000, inversion: 900000, perdidas: 2000, neto: 0 });
    expect(cambio(120, 100)).toBe(20);
    expect(cambio(5, 0)).toBeNull();
  });

  it('series para las gráficas: 12 meses, días del mes, horas y ritmo del producto', async () => {
    await vender(arroz, 4);
    const m = await porMes(t.db, t.dueno, MES);
    expect(m).toHaveLength(12);
    expect(m[11]).toEqual({ mes: MES, ventas: 10000, ganancia: 2000 });
    const d = await porDia(t.db, t.dueno, MES);
    expect(d.find((x) => x.dia === HOY)?.ventas).toBe(10000);
    expect((await porHora(t.db, t.dueno, HOY, HOY)).reduce((s, h) => s + h.cantidad, 0)).toBe(1);
    const r = await ritmoProducto(t.db, arroz.id, HOY, 46, 12, true);
    expect(r.semanas[11]).toMatchObject({ cantidad: 4, ventas: 10000, ganancia: 2000 });
    expect(r.porSemana).toBe(1);
    expect(r.alcanzaDias).toBe(322);
  });

  it('la tendera no ve finanzas', async () => {
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(resultadoMes(t.db, t.dueno, MES)).rejects.toThrow('celular de la administradora');
  });
});

describe('importar con vencimiento', () => {
  it('la columna «vencimiento» deja el lote del producto nuevo', async () => {
    const { analizarImportacion, aplicarImportacion } = await import('./importar');
    const a = await analizarImportacion(t.db, t.dueno, [['nombre', 'precio_venta', 'stock', 'vencimiento'], ['Leche', 4000, 12, '30/03/2027'], ['Queso', 9000, 3, 'mañana']]);
    expect(a.errores[0].mensaje).toContain('no se entiende');
    await aplicarImportacion(t.db, t.dueno, a);
    const { listarProductos } = await import('./productos');
    const leche = (await listarProductos(t.db, t.dueno)).find((p) => p.nombre === 'Leche')!;
    expect((await lotesDe(t.db, leche.id)).lotes.map((l) => [l.vence, l.quedan])).toEqual([['2027-03-30', 12]]);
  });
});
