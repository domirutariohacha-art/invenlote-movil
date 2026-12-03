// Estado del celular: si ya pertenece a una tienda y con qué rol.
import type { Db } from './db';
import { TABLAS } from './esquema';
import { guardarAjuste, leerAjuste } from './ajustes';
import { crearUsuario, validarDatosUsuario, type Usuario } from './usuarios';
import type { Rol } from './permisos';

export type EstadoCelular = 'NUEVO' | 'VINCULADO';

export interface DatosTienda {
  tiendaId: string;
  tienda: string;
  /** Rol del celular en la nube (el de la administradora o el de una tendera). */
  rol: Rol;
}

export async function estadoCelular(db: Db): Promise<EstadoCelular> {
  return (await leerAjuste(db, 'tienda_id')) ? 'VINCULADO' : 'NUEVO';
}

export async function datosTienda(db: Db): Promise<DatosTienda | null> {
  const tiendaId = await leerAjuste(db, 'tienda_id');
  if (!tiendaId) return null;
  return { tiendaId, tienda: (await leerAjuste(db, 'tienda')) ?? '', rol: ((await leerAjuste(db, 'rol_celular')) ?? 'CAJERO') as Rol };
}

/** Prefijo corto y al azar para los números de venta de este celular (ej. "K7Q2-15"). */
function prefijo(): string {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => letras[b % letras.length]).join('');
}

export async function unirCelular(db: Db, d: DatosTienda): Promise<void> {
  await guardarAjuste(db, 'tienda_id', d.tiendaId);
  await guardarAjuste(db, 'tienda', d.tienda);
  await guardarAjuste(db, 'rol_celular', d.rol);
  if (!(await leerAjuste(db, 'celular'))) await guardarAjuste(db, 'celular', prefijo());
}

/** La administradora acaba de crear la tienda en la nube: se une el celular y se crea ella como dueña. */
export async function crearTiendaLocal(db: Db, t: { tiendaId: string; tienda: string },
  dueno: { nombre: string; usuario: string; pin: string }): Promise<Usuario> {
  validarDueno(dueno);
  // las dos cosas juntas: si falla crear el usuario, el celular sigue nuevo y se puede intentar otra vez
  return db.transaccion(async (db) => {
    await unirCelular(db, { ...t, rol: 'ADMIN' });
    return crearUsuario(db, null, { ...dueno, rol: 'ADMIN' });
  });
}

/** Revisa los datos de la dueña ANTES de crear la tienda en la nube. */
export function validarDueno(d: { nombre: string; usuario: string; pin: string }): void {
  validarDatosUsuario(d, 'su nombre');
}

/** Deja el celular como recién instalado (al desvincularlo o para empezar de nuevo). */
export async function olvidarCelular(db: Db): Promise<void> {
  await db.transaccion(async (db) => {
    for (const t of TABLAS) await db.ejecutar(`delete from ${t}`);
  });
}
