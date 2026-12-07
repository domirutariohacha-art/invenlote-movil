// Catálogo común de InvenLote: por código de barras trae nombre, foto, categoría y paca (nunca precios ni cantidades).
// La tienda se lleva una copia: si lo cambia en su tienda, no toca el catálogo. Sin internet simplemente no encuentra nada.
import { nube } from './nube';
import { normalizar } from '../nucleo/catalogo';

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

export async function buscarEnCatalogo(codigo: string): Promise<DelCatalogo | null> {
  const c = codigo.replace(/\s+/g, '');
  if (c.length < 8) return null;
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

/** La categoría de la tienda que se llama igual (sin tildes ni mayúsculas), si existe. */
export function categoriaParecida(nombre: string | null, cats: { id: string; nombre: string }[]): string {
  if (!nombre) return '';
  const n = normalizar(nombre);
  return cats.find((c) => normalizar(c.nombre) === n)?.id ?? '';
}
