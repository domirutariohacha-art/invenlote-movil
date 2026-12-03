// Solo para probar en el navegador (npm run dev, ?demo): una tienda de ejemplo en memoria, sin nube.
import initSqlJs from 'sql.js';
import wasm from 'sql.js/dist/sql-wasm.wasm?url';
import { crearDb, type Db } from '../nucleo/db';
import { migrar } from '../nucleo/esquema';
import { crearTiendaLocal } from '../nucleo/sesion';
import { crearUsuario } from '../nucleo/usuarios';
import { guardarProducto } from '../nucleo/productos';
import { guardarCliente } from '../nucleo/clientes';
import { guardarProveedor } from '../nucleo/compras';

export async function abrirDbDemo(vacia: boolean): Promise<Db> {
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
    ['Leche Alpina 1 L', 4200, 3500, 4, 'UND'], ['Aceite Gourmet 1 L', 12500, 10200, 6, 'UND'],
    ['Panela redonda', 2000, 1500, 15, 'UND'], ['Huevo', 600, 450, 60, 'UND'], ['Frijol cargamanto', 6000, 4800, 12, 'LB'],
    ['Gaseosa Postobón 1,5 L', 4500, 3600, 3, 'UND'], ['Pan tajado Bimbo', 5800, 4700, 8, 'UND'],
  ];
  for (const [nombre, precioVenta, costo, stock, unidad, codigo] of productos) {
    await guardarProducto(db, duena, { nombre, precioVenta, costo, unidad, codigo, stockMinimo: 5 }, stock);
  }
  await guardarCliente(db, duena, { nombre: 'Doña Rosa', celular: '3001234567', cupo: 30000 });
  await guardarCliente(db, duena, { nombre: 'Andrés el de la esquina', cupo: 0 });
  await guardarProveedor(db, duena, { nombre: 'Distribuidora La Costa', plazoDias: 15 });
  return db;
}
