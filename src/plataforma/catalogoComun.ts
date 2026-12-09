// Catálogo común de InvenLote: por código de barras trae nombre, foto, categoría y paca (nunca precios ni cantidades).
// La tienda se lleva una copia: si lo cambia en su tienda, no toca el catálogo. Sin internet simplemente no encuentra nada.
import { nube } from './nube';
import { normalizar } from '../nucleo/catalogo';
import type { Db } from '../nucleo/db';
import { buscarEnCatalogoLocal, cuantosEnCatalogoLocal, cursorCatalogo, guardarEnCatalogoLocal, listarCatalogoLocal, type FilaCatalogo } from '../nucleo/catalogoLocal';

export interface DelCatalogo {
  codigo: string;
  nombre: string;
  foto: string | null;
  categoria: string | null;
  unidad: string | null;
  paca: number | null;
  codigo_paca: string | null;
  /** El código buscado era el del paquete. */
  es_paca: boolean;
}

const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).has('demo');

/** Busca primero en la copia del celular (al instante, sin señal); si no está, le pregunta a la nube. */
export async function buscarEnCatalogo(codigo: string, db?: Db): Promise<DelCatalogo | null> {
  const c = codigo.replace(/\s+/g, '');
  if (c.length < 8) return null;
  if (db) {
    try { const l = await buscarEnCatalogoLocal(db, c); if (l) return l; } catch { /* sin la tabla todavía: sigue con la nube */ }
  }
  if (esDemo()) {
    if (c === '7709999000011' || c === '7709999000028') {
      return { codigo: '7709999000011', nombre: 'Galletas Festival Chocolate', foto: null, categoria: 'Dulces y snacks', unidad: 'UND', paca: 12,
        codigo_paca: '7709999000028', es_paca: c === '7709999000028' };
    }
    return null;
  }
  try {
    const r = await Promise.race([
      nube().rpc('catalogo_buscar', { p_codigo: c }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('tarde')), 6000)),
    ]);
    if (r.error || !r.data) return null;
    return r.data as DelCatalogo;
  } catch { return null; }
}

export type EnCatalogo = Omit<DelCatalogo, 'es_paca'>;

const DEMO: EnCatalogo[] = [
  { codigo: '7702032120345', nombre: 'Café Sello Rojo 250 g', foto: null, categoria: 'Granos', unidad: 'UND', paca: null, codigo_paca: null },
  { codigo: '7709999000011', nombre: 'Galletas Festival Chocolate', foto: null, categoria: 'Dulces y snacks', unidad: 'UND', paca: 12, codigo_paca: '7709999000028' },
  { codigo: '7702127108029', nombre: 'Azúcar Riopaila Suprema 1 Kg', foto: null, categoria: 'Granos', unidad: 'UND', paca: 25, codigo_paca: null },
  { codigo: '7702511000014', nombre: 'Arroz Diana 500 g', foto: null, categoria: 'Granos', unidad: 'UND', paca: null, codigo_paca: null },
];

/** La lista del catálogo común, con buscador, de a 30 (por las fotos). Sin internet devuelve null. */
export async function listarCatalogo(texto: string, desde = 0, db?: Db): Promise<EnCatalogo[] | null> {
  if (db) {
    try { if (await cuantosEnCatalogoLocal(db)) return await listarCatalogoLocal(db, texto, desde, 30); } catch { /* sigue con la nube */ }
  }
  if (esDemo()) {
    const t = normalizar(texto.trim());
    return DEMO.filter((k) => !t || normalizar(k.nombre).includes(t) || k.codigo.startsWith(t)).slice(desde, desde + 30);
  }
  try {
    const r = await Promise.race([
      nube().rpc('catalogo_listar', { p_texto: texto.trim(), p_desde: desde, p_cuantos: 30 }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('tarde')), 12000)),
    ]);
    if (r.error) return null;
    return (r.data ?? []) as EnCatalogo[];
  } catch { return null; }
}

/** La categoría de la tienda que se llama igual (sin tildes ni mayúsculas), si existe. */
export function categoriaParecida(nombre: string | null, cats: { id: string; nombre: string }[]): string {
  if (!nombre) return '';
  const n = normalizar(nombre);
  return cats.find((c) => normalizar(c.nombre) === n)?.id ?? '';
}

let bajando: Promise<number> | null = null;
/**
 * Baja al celular lo nuevo o cambiado del catálogo (la primera vez, todo), de a 100. Nunca falla hacia afuera:
 * sin internet simplemente lo intenta en la próxima sincronización. Devuelve cuántos productos llegaron.
 */
export function bajarCatalogo(db: Db): Promise<number> {
  if (bajando) return bajando;
  bajando = (async () => {
    let n = 0;
    try {
      if (esDemo()) {
        if (!(await cuantosEnCatalogoLocal(db))) await guardarEnCatalogoLocal(db, DEMO.map((k) => ({ ...k, actualizado: '2026-12-01T00:00:00+00:00' })));
        return 0;
      }
      for (let vuelta = 0; vuelta < 100; vuelta++) {
        const { desde, codigo } = await cursorCatalogo(db);
        const r = await Promise.race([
          nube().rpc('catalogo_cambios', { p_desde: desde, p_codigo: codigo, p_cuantos: 100 }),
          new Promise<never>((_, no) => setTimeout(() => no(new Error('tarde')), 20000)),
        ]);
        if (r.error) break;
        const filas = (r.data ?? []) as FilaCatalogo[];
        await guardarEnCatalogoLocal(db, filas);
        n += filas.length;
        if (filas.length < 100) break;
      }
    } catch { /* sin internet o tarde: en la próxima */ }
    return n;
  })().finally(() => { bajando = null; });
  return bajando;
}
