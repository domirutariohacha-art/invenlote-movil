// La copia del catálogo común que vive en el celular: al escanear sale el nombre y la foto aunque no haya señal.
// Solo se baja de la nube (nunca se sube) y nunca tiene precios ni cantidades.
import type { Db } from './db';
import { normalizar } from './catalogo';

export interface FilaCatalogo {
  codigo: string; nombre: string; foto: string | null; categoria: string | null; unidad: string | null;
  paca: number | null; codigo_paca: string | null; actualizado: string;
}

/** Hasta dónde se ha bajado: el último (fecha, código) recibido. */
export async function cursorCatalogo(db: Db): Promise<{ desde: string | null; codigo: string }> {
  const [f] = await db.consultar<{ actualizado: string; codigo: string }>(
    'select actualizado, codigo from catalogo_comun order by actualizado desc, codigo desc limit 1');
  return f ? { desde: f.actualizado, codigo: f.codigo } : { desde: null, codigo: '' };
}

/** Guarda un pedazo que llegó de la nube (nuevo o cambiado). */
export async function guardarEnCatalogoLocal(db: Db, filas: FilaCatalogo[]): Promise<void> {
  if (!filas.length) return;
  await db.transaccion(async (db) => {
    for (const f of filas) {
      await db.ejecutar(`insert into catalogo_comun (codigo, nombre, foto, categoria, unidad, paca, codigo_paca, actualizado, buscar)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
        on conflict (codigo) do update set nombre = excluded.nombre, foto = excluded.foto, categoria = excluded.categoria, unidad = excluded.unidad,
          paca = excluded.paca, codigo_paca = excluded.codigo_paca, actualizado = excluded.actualizado, buscar = excluded.buscar`,
        [f.codigo, f.nombre, f.foto, f.categoria, f.unidad, f.paca, f.codigo_paca, f.actualizado, normalizar(`${f.nombre} ${f.categoria ?? ''}`)]);
    }
  });
}

/** Por el código de la unidad o el del paquete. */
export async function buscarEnCatalogoLocal(db: Db, codigo: string): Promise<(Omit<FilaCatalogo, 'actualizado'> & { es_paca: boolean }) | null> {
  const c = codigo.replace(/\s+/g, '');
  if (c.length < 8) return null;
  const [f] = await db.consultar<FilaCatalogo>(
    'select codigo, nombre, foto, categoria, unidad, paca, codigo_paca from catalogo_comun where codigo = ? or codigo_paca = ? limit 1', [c, c]);
  return f ? { ...f, es_paca: f.codigo !== c } : null;
}

/** La lista con buscador (nombre, categoría o el comienzo del código), de a `cuantos`. */
export async function listarCatalogoLocal(db: Db, texto: string, desde = 0, cuantos = 30): Promise<Omit<FilaCatalogo, 'actualizado'>[]> {
  const t = normalizar(texto.trim());
  return db.consultar(
    `select codigo, nombre, foto, categoria, unidad, paca, codigo_paca from catalogo_comun
     where ? = '' or buscar like ? or codigo like ? order by nombre limit ? offset ?`,
    [t, `%${t}%`, `${t}%`, cuantos, desde]);
}

export async function cuantosEnCatalogoLocal(db: Db): Promise<number> {
  const [f] = await db.consultar<{ n: number }>('select count(*) n from catalogo_comun');
  return f?.n ?? 0;
}
