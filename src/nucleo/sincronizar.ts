// Enviar y Actualizar: sube lo pendiente del celular y baja lo nuevo de la nube.
// Primero se sube (así lo del celular nunca se pierde) y después se baja.
import type { Db } from './db';
import { TABLAS_SYNC } from './esquema';
import { guardarAjuste, leerAjuste, tiendaId } from './ajustes';
import { ahora } from './tiempo';

export interface Remoto {
  subir(tabla: string, filas: object[]): Promise<void>;
  bajar(tabla: string, desde: number, limite: number): Promise<Record<string, unknown>[]>;
}

const LOTE = 200;

/** Cómo se le dice a cada tabla en pantalla («Enviando productos…»). */
export const NOMBRE_TABLA: Record<string, string> = {
  usuarios: 'usuarios', categorias: 'categorías', productos: 'productos', clientes: 'clientes', proveedores: 'proveedores',
  turnos: 'turnos de caja', ventas: 'ventas', venta_lineas: 'ventas', venta_pagos: 'ventas', anulaciones: 'ventas anuladas',
  abonos: 'abonos', compras: 'compras', compra_lineas: 'compras', movimientos: 'movimientos de inventario',
  gasto_categorias: 'gastos', gastos_fijos: 'gastos', presupuestos: 'gastos', gastos: 'gastos', gasto_anulaciones: 'gastos',
  pagos: 'pagos', negocio: 'datos del negocio', lotes: 'vencimientos', retiros: 'retiros y fiados',
};
const nombre = (t: string) => NOMBRE_TABLA[t] ?? t;
/** Lo que se envió, contado por cosa (las líneas de una venta no se cuentan aparte). */
const CUENTA: Record<string, string> = {
  productos: 'productos', ventas: 'ventas', compras: 'compras', clientes: 'clientes', gastos: 'gastos', abonos: 'abonos',
  categorias: 'categorías', usuarios: 'usuarios', retiros: 'retiros y fiados', pagos: 'pagos', turnos: 'turnos de caja',
};
/**
 * Al bajar se vuelve a pedir un poco hacia atrás: si dos celulares envían a la vez, una fila puede quedar
 * guardada en la nube con un número de versión menor al que ya se bajó. Bajar dos veces lo mismo no hace daño.
 */
const MARGEN = 500;
/**
 * El margen solo hace falta un rato después de que llegó algo nuevo (lo que otro celular estaba enviando en ese momento).
 * Pasado ese rato se pide solo lo nuevo: si no, cada sincronización volvería a bajar los mismos productos con su foto.
 */
export const RATO_MARGEN = 10 * 60_000;
const columnas = new Map<string, string[]>();

async function columnasDe(db: Db, tabla: string): Promise<string[]> {
  if (!columnas.has(tabla)) {
    columnas.set(tabla, (await db.consultar<{ name: string }>(`PRAGMA table_info(${tabla})`)).map((c) => c.name));
  }
  return columnas.get(tabla)!;
}

/** Cuántas filas faltan por enviar. */
export async function pendientes(db: Db): Promise<number> {
  let n = 0;
  for (const t of TABLAS_SYNC) n += (await db.consultar<{ c: number }>(`select count(*) c from ${t} where pendiente = 1`))[0].c;
  return n;
}

export async function subirTodo(db: Db, remoto: Remoto, alAvanzar?: (texto: string) => void, enviado?: Record<string, number>): Promise<number> {
  const tienda = await tiendaId(db);
  if (!tienda) throw new Error('Este celular todavía no está unido a una tienda');
  let total = 0;
  for (const t of TABLAS_SYNC) {
    // lo creado antes de tener tienda queda con la tienda actual
    await db.ejecutar(`update ${t} set tienda_id = ? where tienda_id = ''`, [tienda]);
    for (;;) {
      // los productos pueden llevar foto (unos 20 KB cada uno): se envían de a pocos
      const lote = t === 'productos' || t === 'categorias' ? 40 : t === 'negocio' ? 1 : LOTE;
      const filas = await db.consultar<Record<string, unknown>>(`select * from ${t} where pendiente = 1 limit ${lote}`);
      if (filas.length === 0) break;
      alAvanzar?.(`Enviando ${nombre(t)}…`);
      await remoto.subir(t, filas.map(({ pendiente: _p, version: _v, ...resto }) => resto));
      // solo se marca enviada si no cambió mientras se enviaba
      await db.transaccion(async (db) => {
        for (const f of filas) {
          await db.ejecutar(`update ${t} set pendiente = 0 where id = ? and cambiado = ?`, [f.id, f.cambiado]);
        }
      });
      total += filas.length;
      if (enviado && CUENTA[t]) enviado[CUENTA[t]] = (enviado[CUENTA[t]] ?? 0) + filas.length;
      if (filas.length < lote) break;
    }
  }
  return total;
}

export async function bajarTodo(db: Db, remoto: Remoto, alAvanzar?: (texto: string) => void, ahoraMs = Date.now()): Promise<number> {
  let total = 0;
  for (const t of TABLAS_SYNC) {
    const cols = await columnasDe(db, t);
    const [estado] = await db.consultar<{ cursor: number }>('select cursor from sync_estado where tabla = ?', [t]);
    let cursor = estado?.cursor ?? 0;
    const movido = Number(await leerAjuste(db, `sync_movido:${t}`)) || 0;
    let desde = ahoraMs - movido < RATO_MARGEN ? Math.max(0, cursor - MARGEN) : cursor;
    const cursorAntes = cursor;
    for (;;) {
      const filas = await remoto.bajar(t, desde, LOTE);
      if (filas.length === 0) break;
      alAvanzar?.(`Recibiendo ${nombre(t)}…`);
      await db.transaccion(async (db) => {
        for (const f of filas) {
          const [local] = await db.consultar<{ pendiente: number }>(`select pendiente from ${t} where id = ?`, [f.id]);
          if (local?.pendiente === 1) continue; // lo del celular todavía no se ha enviado: no se pisa
          const usar = cols.filter((c) => c !== 'pendiente');
          const valores = usar.map((c) => f[c] ?? null); // lo que no llega (el costo para la tendera) queda vacío
          await db.ejecutar(
            `insert or replace into ${t} (${usar.join(', ')}, pendiente) values (${usar.map(() => '?').join(', ')}, 0)`, valores);
        }
        desde = Math.max(...filas.map((f) => Number(f.version)));
        cursor = Math.max(cursor, desde);
        await db.ejecutar('insert into sync_estado (tabla, cursor) values (?, ?) on conflict(tabla) do update set cursor = excluded.cursor',
          [t, cursor]);
      });
      total += filas.length;
      if (filas.length < LOTE) break;
    }
    if (cursor > cursorAntes) await guardarAjuste(db, `sync_movido:${t}`, String(ahoraMs));
  }
  return total;
}

export async function sincronizar(db: Db, remoto: Remoto, alAvanzar?: (texto: string) => void):
  Promise<{ subidas: number; bajadas: number; enviado: Record<string, number> }> {
  const enviado: Record<string, number> = {};
  const subidas = await subirTodo(db, remoto, alAvanzar ? (x) => alAvanzar(`Paso 1 de 2 · ${x}`) : undefined, enviado);
  alAvanzar?.('Paso 2 de 2 · Recibiendo lo de los otros celulares…');
  const bajadas = await bajarTodo(db, remoto, alAvanzar ? (x) => alAvanzar(`Paso 2 de 2 · ${x}`) : undefined);
  await guardarAjuste(db, 'ultima_sincronizacion', ahora());
  return { subidas, bajadas, enviado };
}

export async function ultimaSincronizacion(db: Db): Promise<string | null> {
  return leerAjuste(db, 'ultima_sincronizacion');
}

/** Ventas que llevan rato en el celular sin llegar a la nube (si se pierde el celular, se pierden). null si no hay de qué avisar. */
export async function ventasSinEnviar(db: Db, ahoraMs = Date.now(), horas = 6): Promise<{ n: number; desde: string } | null> {
  const [f] = await db.consultar<{ n: number; desde: string | null }>(
    'select count(*) n, min(creado) desde from ventas where pendiente = 1 and borrado = 0');
  if (!f?.n || !f.desde) return null;
  return ahoraMs - Date.parse(f.desde) >= horas * 3600_000 ? { n: f.n, desde: f.desde } : null;
}
