// La página pública de una tienda habla con la nube sin cuenta, solo con la llave pública.
// La nube solo le deja ver lo que la tienda publica (productos, precios, «agotado») y hacer pedidos.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';
import { demoFicha, demoFotos, demoTienda } from './demo';
import type { FichaWeb } from '../nucleo/paginaWeb';

export interface CategoriaWeb { id: string; nombre: string; foto: string | null }
export interface ProductoWeb { id: string; nombre: string; precio: number; unidad: string; categoria_id: string | null; con_foto: boolean; hay: boolean }
export interface TiendaWeb {
  nombre: string; direccion: string; ciudad: string; logo: string | null; whatsapp: string; mensaje: string;
  categorias: CategoriaWeb[]; productos: ProductoWeb[];
}
export interface PedidoHecho { id: string; numero: number; total: number }

const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
// La sesión del cliente (si entra con Google) queda en su teléfono, aparte de la de la app de la tienda.
let cliente: SupabaseClient | null = null;
const nube = (): SupabaseClient => (cliente ??= createClient(config.SUPABASE_URL, config.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce', storageKey: 'invenlote-cliente' },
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

/** Marca, descripción, características y fotos de más de un producto (null si la tienda no le puso). */
export const traerFicha = (slug: string, id: string) =>
  (esDemo() ? Promise.resolve(demoFicha(id)) : rpc<FichaWeb | null>('web_ficha', { p_slug: slug, p_producto: id }));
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

// ---------- El cliente entra con Google (opcional): sus pedidos quedan en su cuenta ----------

export interface ClienteWeb { nombre: string; correo: string }
export interface PedidoDeCuenta { id: string; numero: number; total: number; estado: string; creado: string; lineas: { producto_id: string; cantidad: number }[] }

let demoCliente: ClienteWeb | null = null;

/** Al abrir la página: si viene de Google con el permiso, abre la sesión y limpia la dirección. */
export async function terminarVueltaGoogle(): Promise<string | null> {
  const u = new URL(location.href);
  const codigo = u.searchParams.get('code');
  const fallo = u.searchParams.get('error_description') ?? u.searchParams.get('error');
  if (!codigo && !fallo) return null;
  for (const k of ['code', 'error', 'error_code', 'error_description', 'sb_flow_id', 'state']) u.searchParams.delete(k);
  history.replaceState(null, '', u.pathname + u.search + u.hash);
  if (fallo) return u.searchParams.get('error') === 'access_denied' ? null : `Google no dejó entrar: ${fallo}`;
  const { error } = await nube().auth.exchangeCodeForSession(codigo!);
  return error ? `No se pudo entrar con Google: ${error.message}` : null;
}

export async function clienteActual(): Promise<ClienteWeb | null> {
  if (esDemo()) return demoCliente;
  const { data } = await nube().auth.getSession();
  const u = data.session?.user;
  if (!u || u.is_anonymous || !u.email) return null;
  const m = u.user_metadata as { full_name?: string; name?: string };
  return { nombre: m.full_name ?? m.name ?? u.email.split('@')[0], correo: u.email };
}

/** La página se va a Google y vuelve aquí mismo. */
export async function entrarConGoogle(): Promise<void> {
  if (esDemo()) { demoCliente = { nombre: 'Rosa Epiayú', correo: 'rosa.epiayu@gmail.com' }; return; }
  const { error } = await nube().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
  if (error) throw new Error(error.message);
  await new Promise(() => {}); // la página se va a Google
}

export async function salirCliente(): Promise<void> {
  if (esDemo()) { demoCliente = null; return; }
  await nube().auth.signOut({ scope: 'local' });
}

/** Los pedidos que hizo con su cuenta en esta tienda (desde cualquier teléfono). */
export const misPedidosDeCuenta = (slug: string) =>
  (esDemo() ? Promise.resolve([] as PedidoDeCuenta[]) : rpc<PedidoDeCuenta[]>('web_mis_pedidos', { p_slug: slug }));
