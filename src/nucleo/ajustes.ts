// Datos sueltos del celular (tienda, número de celular, carrito actual...).
import type { Db } from './db';

export async function leerAjuste(db: Db, clave: string): Promise<string | null> {
  const [f] = await db.consultar<{ valor: string }>('select valor from ajustes where clave = ?', [clave]);
  return f?.valor ?? null;
}

export async function guardarAjuste(db: Db, clave: string, valor: string): Promise<void> {
  await db.ejecutar('insert into ajustes (clave, valor) values (?, ?) on conflict(clave) do update set valor = excluded.valor',
    [clave, valor]);
}

/** La tienda a la que pertenece este celular ('' mientras no se haya creado o vinculado). */
export async function tiendaId(db: Db): Promise<string> {
  return (await leerAjuste(db, 'tienda_id')) ?? '';
}

/** true si este celular está vinculado como el de una tendera (no el de la administradora). */
export async function esCelularDeTendera(db: Db): Promise<boolean> {
  return (await leerAjuste(db, 'rol_celular')) === 'CAJERO';
}

/**
 * Lo que solo puede hacer la administradora se hace en SU celular: la nube no acepta esos cambios
 * desde el celular de una tendera, así que aquí se frena antes para que no se pierdan.
 */
export async function exigirCelularAdmin(db: Db): Promise<void> {
  if (await esCelularDeTendera(db)) throw new Error('Esto solo se puede hacer en el celular de la administradora');
}
