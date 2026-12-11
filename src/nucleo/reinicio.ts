// Empezar de cero: cuando la tienda estuvo practicando, el proveedor borra en la nube lo de la práctica (a pedido de la
// dueña). Cada celular, al sincronizar, se entera y borra su copia vieja; los productos y usuarios se quedan.
import type { Db } from './db';
import { guardarAjuste, leerAjuste } from './ajustes';
import { ahora } from './tiempo';

/** Lo que se borra (igual que en la nube, 025_empezar_de_cero.sql). */
export const TABLAS_PRACTICA = ['venta_pagos', 'venta_lineas', 'anulaciones', 'ventas', 'turnos', 'compra_lineas', 'compras',
  'movimientos', 'abonos', 'retiros', 'clientes', 'gasto_anulaciones', 'gastos', 'pagos', 'lotes'] as const;

export type EstadoSolicitud = 'PEDIDO' | 'HECHO' | 'RECHAZADO' | 'CANCELADO';
export interface EstadoReinicio {
  /** Cuántas veces ha empezado de cero la tienda. */
  reinicio: number;
  /** Cuándo fue la última vez (de la nube). */
  fecha: string | null;
  solicitud: { estado: EstadoSolicitud; pedido: string; resuelto: string | null; motivo: string | null } | null;
}

/**
 * Si la tienda empezó de cero desde la última vez que este celular se enteró, borra su copia vieja.
 * Lo que este celular hizo DESPUÉS de empezar de cero y no ha enviado se queda (es de verdad).
 * Devuelve null si no había nada que hacer, o cuántas cosas de antes sin enviar se borraron.
 */
export async function aplicarReinicio(db: Db, estado: Pick<EstadoReinicio, 'reinicio' | 'fecha'>): Promise<{ sinEnviar: number } | null> {
  const local = Number(await leerAjuste(db, 'reinicio')) || 0;
  if (!(estado.reinicio > local)) return null;
  const corte = estado.fecha ? ahora(new Date(estado.fecha)) : null;
  let sinEnviar = 0;
  await db.transaccion(async (db) => {
    for (const t of TABLAS_PRACTICA) {
      if (corte) {
        sinEnviar += (await db.consultar<{ n: number }>(`select count(*) n from ${t} where pendiente = 1 and creado < ?`, [corte]))[0].n;
        // lo ya enviado se borra y se vuelve a bajar (en la nube solo queda lo de después)
        await db.ejecutar(`delete from ${t} where pendiente = 0 or creado < ?`, [corte]);
      } else {
        await db.ejecutar(`delete from ${t}`);
      }
      await db.ejecutar('delete from sync_estado where tabla = ?', [t]);
      await db.ejecutar('delete from ajustes where clave = ?', [`sync_movido:${t}`]);
    }
    await db.ejecutar('delete from en_espera');
    await guardarAjuste(db, 'reinicio', String(estado.reinicio));
  });
  return { sinEnviar };
}

/** El nombre escrito para confirmar: sin importar mayúsculas, tildes ni espacios de más. */
export function mismoNombre(a: string, b: string): boolean {
  const n = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  return n(a) !== '' && n(a) === n(b);
}
