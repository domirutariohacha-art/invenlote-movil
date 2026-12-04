// Mi negocio: los datos que salen en el comprobante (como Configuración › Mi negocio de DomiRuta).
import type { Db } from './db';
import { ahora } from './tiempo';
import { exigirCelularAdmin, tiendaId } from './ajustes';
import type { Usuario } from './usuarios';

export const REGIMENES = ['No aplica', 'No responsable de IVA', 'Responsable de IVA', 'Régimen simple de tributación'];

export interface Negocio {
  nombre: string;
  nit: string;
  direccion: string;
  telefono: string;
  ciudad: string;
  regimen: string;
  gracias: string;
  pie: string;
  /** Logo como imagen (data:image/...) o null. */
  logo: string | null;
}

const VACIO: Omit<Negocio, 'nombre'> = { nit: '', direccion: '', telefono: '', ciudad: '', regimen: 'No aplica', gracias: 'GRACIAS POR SU COMPRA', pie: '', logo: null };

/** Los datos guardados; si no hay, el nombre de la tienda y lo de siempre. */
export async function leerNegocio(db: Db, nombreTienda: string): Promise<Negocio> {
  const [f] = await db.consultar<Negocio>('select nombre, nit, direccion, telefono, ciudad, regimen, gracias, pie, logo from negocio where borrado = 0 limit 1');
  return f ? { ...f, logo: f.logo || null } : { nombre: nombreTienda, ...VACIO };
}

export async function guardarNegocio(db: Db, quien: Usuario, d: Partial<Negocio> & { nombre: string }): Promise<void> {
  if (quien.rol !== 'ADMIN') throw new Error('Solo un administrador puede cambiar los datos del negocio');
  await exigirCelularAdmin(db);
  const nombre = d.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre del negocio');
  if (d.logo && d.logo.length > 250_000) throw new Error('El logo pesa mucho; escoja una imagen más sencilla');
  const v = { ...VACIO, ...d };
  const limpio = (s: string | undefined) => (s ?? '').trim();
  const datos = [nombre, limpio(v.nit), limpio(v.direccion), limpio(v.telefono), limpio(v.ciudad), v.regimen || 'No aplica',
    limpio(v.gracias), limpio(v.pie), v.logo || null];
  const id = await tiendaId(db);
  const t = ahora();
  const [ya] = await db.consultar('select 1 from negocio where id = ?', [id]);
  if (ya) {
    await db.ejecutar(`update negocio set nombre = ?, nit = ?, direccion = ?, telefono = ?, ciudad = ?, regimen = ?, gracias = ?, pie = ?, logo = ?,
      cambiado = ?, pendiente = 1, borrado = 0 where id = ?`, [...datos, t, id]);
  } else {
    await db.ejecutar(`insert into negocio (id, tienda_id, creado, cambiado, nombre, nit, direccion, telefono, ciudad, regimen, gracias, pie, logo)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, id, t, t, ...datos]);
  }
}
