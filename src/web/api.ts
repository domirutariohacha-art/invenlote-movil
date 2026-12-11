// La página pública de una tienda habla con la nube sin cuenta, solo con la llave pública.
// La nube solo le deja ver lo que la tienda publica (productos, precios, «agotado») y hacer pedidos.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';
import { demoFotos, demoTienda } from './demo';

export interface CategoriaWeb { id: string; nombre: string; foto: string | null }
export interface ProductoWeb { id: string; nombre: string; precio: number; unidad: string; categoria_id: string | null; con_foto: boolean; hay: boolean }
export interface TiendaWeb {
  nombre: string; direccion: string; ciudad: string; logo: string | null; whatsapp: string; mensaje: string;
  categorias: CategoriaWeb[]; productos: ProductoWeb[];
}
export interface PedidoHecho { id: string; numero: number; total: number }

const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
let cliente: SupabaseClient | null = null;
const nube = (): SupabaseClient => (cliente ??= createClient(config.SUPABASE_URL, config.SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'invenlote-pagina' },
}));

async function rpc<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await nube().rpc(nombre, args);
  if (error) {
    if (/Failed to fetch|NetworkError|network/i.test(error.message)) throw new Error('No hay internet. Revise la conexión e intente otra vez.');
    throw new Error(error.message);
  }
  return data as T;
}

/** La dirección corta de la tienda: …/t/la-florida (o ?t=la-florida). */
export function slugDeLaDireccion(): string {
  const m = location.pathname.match(/\/t\/([a-z0-9-]+)/i);
  return (m?.[1] ?? new URLSearchParams(location.search).get('t') ?? (esDemo() ? 'demo' : '')).toLowerCase();
}

export const traerTienda = (slug: string) => (esDemo() ? Promise.resolve(demoTienda()) : rpc<TiendaWeb | null>('web_tienda', { p_slug: slug }));

export const traerFotos = (slug: string, ids: string[]) =>
  (esDemo() ? Promise.resolve(demoFotos(ids)) : rpc<Record<string, string>>('web_fotos', { p_slug: slug, p_ids: ids }));

let demoN = 6;
const demoEstados: Record<string, string> = {};
export function pedir(slug: string, p: { id: string; cliente: string; celular: string; nota: string; lineas: { producto_id: string; cantidad: number }[] }) {
  if (esDemo()) {
    const t = demoTienda();
    const total = p.lineas.reduce((s, l) => s + Math.round(l.cantidad * (t.productos.find((x) => x.id === l.producto_id)?.precio ?? 0)), 0);
    demoEstados[p.id] = 'NUEVO';
    return Promise.resolve({ id: p.id, numero: ++demoN, total });
  }
  return rpc<PedidoHecho>('web_pedir', { p_slug: slug, p_id: p.id, p_cliente: p.cliente, p_celular: p.celular, p_nota: p.nota, p_lineas: p.lineas });
}

export const verPedido = (slug: string, id: string) =>
  (esDemo() ? Promise.resolve({ numero: demoN, estado: demoEstados[id] ?? 'NUEVO', total: 0 })
    : rpc<{ numero: number; estado: string; total: number } | null>('web_ver_pedido', { p_slug: slug, p_id: id }));
