// Datos del equipo: si es prestado (al salir o al pasar un rato sin usarlo se borra todo) y cómo entró.
import type { Db } from './db';
import { guardarAjuste, leerAjuste } from './ajustes';
import { TABLAS_SYNC } from './esquema';

/** En un equipo prestado, si pasa este tiempo sin usarlo, al abrirlo otra vez se borra todo. */
export const MINUTOS_PRESTADO = 60;

export async function marcarPrestado(db: Db, ahora = Date.now()): Promise<void> {
  await guardarAjuste(db, 'prestado', String(ahora));
}

export async function esPrestado(db: Db): Promise<boolean> {
  return !!(await leerAjuste(db, 'prestado'));
}

/** true si el equipo es prestado y lleva más de MINUTOS_PRESTADO sin usarse. */
export async function prestadoVencido(db: Db, ahora = Date.now()): Promise<boolean> {
  const marca = Number(await leerAjuste(db, 'prestado'));
  if (!marca) return false;
  let ultimo = marca;
  try {
    const s = JSON.parse((await leerAjuste(db, 'sesion')) || '{}') as { ultimo?: number };
    if (typeof s.ultimo === 'number' && s.ultimo > ultimo) ultimo = s.ultimo;
  } catch { /* sin sesión guardada */ }
  return ahora - ultimo > MINUTOS_PRESTADO * 60_000;
}

/** Entró con su cuenta (correo o Google): si cierran esa cuenta desde otro equipo, este se entera. */
export async function marcarConCuenta(db: Db): Promise<void> {
  await guardarAjuste(db, 'con_cuenta', '1');
}

export async function entroConCuenta(db: Db): Promise<boolean> {
  return (await leerAjuste(db, 'con_cuenta')) === '1';
}

/** Cuántas filas faltan por enviar a la nube (ventas, abonos, productos…). */
export async function cosasSinEnviar(db: Db): Promise<number> {
  let n = 0;
  for (const t of TABLAS_SYNC) {
    const [f] = await db.consultar<{ n: number }>(`select count(*) n from ${t} where pendiente = 1`);
    n += Number(f?.n ?? 0);
  }
  return n;
}
