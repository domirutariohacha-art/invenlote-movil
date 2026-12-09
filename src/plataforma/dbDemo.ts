// Solo para probar en el navegador (npm run dev, ?demo): una tienda de ejemplo en memoria, sin nube.
import initSqlJs from 'sql.js';
import wasm from 'sql.js/dist/sql-wasm.wasm?url';
import { crearDb, type Db } from '../nucleo/db';
import { migrar } from '../nucleo/esquema';
import { crearTiendaLocal } from '../nucleo/sesion';
import { crearUsuario } from '../nucleo/usuarios';
import { guardarProducto } from '../nucleo/productos';
import { guardarCliente } from '../nucleo/clientes';
import { guardarProveedor, registrarCompra } from '../nucleo/compras';
import { guardarCategoriaGasto, guardarFijo, registrarGasto } from '../nucleo/gastos';
import { asignarPresupuesto } from '../nucleo/cartera';
import { guardarNegocio } from '../nucleo/negocio';
import { guardarCategoria, listarProductos, registrarEntrada } from '../nucleo/productos';
import { ahora, dia } from '../nucleo/tiempo';
import { sumarDias } from '../nucleo/fechas';

export async function abrirDbDemo(vacia: boolean, familia = false): Promise<Db> {
  const SQL = await initSqlJs({ locateFile: () => wasm });
  const s = new SQL.Database();
  const db: Db = crearDb({
    async ejecutar(sql, params = []) { s.run(sql, params as never[]); },
    async consultar<T>(sql: string, params: unknown[] = []) {
      const st = s.prepare(sql);
      st.bind(params as never[]);
      const r: T[] = [];
      while (st.step()) r.push(st.getAsObject() as T);
      st.free();
      return r;
    },
  });
  if (vacia) return db;
  await migrar(db);
  const duena = await crearTiendaLocal(db, { tiendaId: 'demo', tienda: 'Tienda La Florida' },
    { nombre: 'Temistocle', usuario: 'temis', pin: '1111' });
  await crearUsuario(db, duena, { nombre: 'Ana', usuario: 'ana', rol: 'CAJERO', pin: '3333' });
  const productos: [string, number, number, number, 'UND' | 'LB', string?][] = [
    ['Arroz Diana 500 g', 2500, 2000, 24, 'UND', '7702511000014'], ['Azúcar', 3000, 2400, 30, 'LB'],
    ['Leche Alpina 1 L', 4200, 3500, 4, 'UND', '7702001023456'], ['Aceite Gourmet 1 L', 12500, 10200, 4, 'UND', '7702141000018'],
    ['Panela redonda', 2000, 1500, 15, 'UND'], ['Huevo', 600, 450, 60, 'UND'], ['Frijol cargamanto', 6000, 4800, 12, 'LB'],
    ['Gaseosa Postobón 1,5 L', 4500, 3600, 3, 'UND', '7702090012345'], ['Pan tajado Bimbo', 5800, 4700, 8, 'UND', '7705326000017'],
  ];
  // categorías de muestra con su imagen (un dibujo sencillo de color con la inicial)
  const dibujo = (color: string, letra: string) => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/><text x="32" y="43" font-size="30" text-anchor="middle" fill="#fff" font-family="Arial" font-weight="bold">${letra}</text></svg>`);
  const cat: Record<string, string> = {};
  for (const [n, color] of [['Granos', '#8d6e3f'], ['Lácteos y huevos', '#3a7bd5'], ['Bebidas', '#d64545'], ['Panadería', '#e0a030'], ['Aceites', '#5a9e3a']]) {
    cat[n] = (await guardarCategoria(db, duena, { nombre: n, foto: dibujo(color, n[0]) })).id;
  }
  const catDe: Record<string, string> = { 'Arroz Diana 500 g': 'Granos', 'Azúcar': 'Granos', 'Frijol cargamanto': 'Granos', 'Panela redonda': 'Granos',
    'Leche Alpina 1 L': 'Lácteos y huevos', 'Huevo': 'Lácteos y huevos', 'Gaseosa Postobón 1,5 L': 'Bebidas', 'Pan tajado Bimbo': 'Panadería', 'Aceite Gourmet 1 L': 'Aceites' };
  for (const [nombre, precioVenta, costo, stock, unidad, codigo] of productos) {
    const paca = nombre.startsWith('Gaseosa') ? { paca: 12, codigoPaca: '7702090012999', precioPaca: 50000 } : {};
    await guardarProducto(db, duena, { nombre, precioVenta, costo, unidad, codigo, stockMinimo: 5, categoriaId: cat[catDe[nombre]], ...paca }, stock);
  }
  await guardarCliente(db, duena, { nombre: 'Doña Rosa', celular: '3001234567', cupo: 30000 });
  await guardarCliente(db, duena, { nombre: 'Andrés el de la esquina', cupo: 0 });
  await guardarCliente(db, duena, { nombre: 'Esposo (familia)', familia: true, cupo: 300000 });
  await guardarCliente(db, duena, { nombre: 'Hija (familia)', familia: true, cupo: 100000 });
  const costa = await guardarProveedor(db, duena, { nombre: 'Distribuidora La Costa', plazoDias: 15 });
  const lista = await listarProductos(db, duena);
  const arroz = lista.find((p) => p.nombre.startsWith('Arroz'))!;
  // un lote de leche que vence en 5 días (para ver los avisos de vencimiento)
  const leche = lista.find((p) => p.nombre.startsWith('Leche'))!;
  await registrarEntrada(db, duena, leche.id, 6, { vence: sumarDias(dia(ahora()), 5) });
  await registrarCompra(db, duena, { proveedorId: costa.id, factura: 'FC-118', forma: 'CREDITO', lineas: [{ productoId: arroz.id, cantidad: 20, costoUnit: 2100 }] });
  // gastos de muestra: categorías, unos gastos del mes, un fijo que vence pronto y presupuesto
  const hoy = dia(ahora());
  const servicios = await guardarCategoriaGasto(db, duena, { nombre: 'Servicios (luz, agua, gas, internet)' });
  const bolsas = await guardarCategoriaGasto(db, duena, { nombre: 'Bolsas y empaques' });
  const arriendo = await guardarCategoriaGasto(db, duena, { nombre: 'Arriendo' });
  await guardarCategoriaGasto(db, duena, { nombre: 'Equipos y muebles', inversion: true });
  await registrarGasto(db, duena, { categoriaId: bolsas.id, descripcion: 'Paquete de bolsas', valor: 12000, medio: 'EFECTIVO', forma: 'CONTADO' });
  await registrarGasto(db, duena, { categoriaId: servicios.id, descripcion: 'Recibo de la luz', valor: 85000, medio: 'NEQUI', forma: 'CONTADO' });
  await registrarGasto(db, duena, { categoriaId: servicios.id, descripcion: 'Pipeta de gas', valor: 98000, medio: 'EFECTIVO', forma: 'CREDITO', vence: sumarDias(hoy, 3) });
  await guardarFijo(db, duena, { nombre: 'Arriendo del local', categoriaId: arriendo.id, valor: 600000, dia: Number(sumarDias(hoy, 2).slice(8, 10)), medio: 'TRANSFERENCIA' });
  await asignarPresupuesto(db, duena, servicios.id, hoy.slice(0, 7), 200000, true);
  await asignarPresupuesto(db, duena, bolsas.id, hoy.slice(0, 7), 15000, true);
  await guardarNegocio(db, duena, { nombre: 'Tienda La Florida', nit: '1.118.555.222-3', direccion: 'Calle 15 # 8-20', telefono: '300 123 4567',
    ciudad: 'Riohacha, La Guajira', regimen: 'No responsable de IVA', gracias: 'GRACIAS POR SU COMPRA', pie: '' });
  if (familia) {
    // ?demo=familia: el celular del hijo (modo familia), con los productos de la tienda de ejemplo
    const { unirCelularFamilia, guardarProductosFamilia } = await import('../nucleo/modoFamilia');
    await unirCelularFamilia(db, { tiendaId: 'demo', tienda: 'Tienda La Florida', clienteId: 'juan', nombre: 'Juan' });
    await guardarProductosFamilia(db, (await listarProductos(db, duena, true)).map((p) => ({ id: p.id, nombre: p.nombre, codigo: p.codigo,
      codigo_paca: p.codigoPaca ?? null, paca: p.paca ?? null, precio_venta: p.precioVenta, precio_paca: p.precioPaca ?? null, unidad: p.unidad,
      foto: p.foto, activo: 1, borrado: 0, cambiado: '2026-12-01' })));
  }
  return db;
}
