// La sesión del proveedor (el dueño del sistema) es APARTE de la de la tienda: su teléfono puede estar unido a una
// tienda (por ejemplo, para ayudar con las fotos) y además abrir el panel con su correo, sin que se estorben.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';
import { mensajeNube } from './nube';
import type { ResumenSistema } from '../nucleo/proveedor';
import type { MensajeSoporte } from '../nucleo/soporte';
import { demoEnviar, demoLeer, demoLista, demoSinLeer } from './soporteDemo';

let cliente: SupabaseClient | null = null;
function nubeProveedor(): SupabaseClient {
  cliente ??= createClient(config.SUPABASE_URL, config.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'invenlote-proveedor' },
  });
  return cliente;
}

// ---- tienda de ejemplo (solo en desarrollo, para probar la pantalla sin nube) ----
const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
const demo = {
  correo: null as string | null,
  r: {
    usado: 372 * 1_048_576, limite_mb: 500, max_tiendas: 8, tiendas: [
      { id: 't1', nombre: 'Tienda La Florida', creado: '2026-11-01', suspendida: false, motivo: null, tope_mb: 40, correo: 'florida@tienda.co',
        celulares: 2, bytes: 18.6 * 1_048_576, ultimo_uso: new Date().toISOString() },
      { id: 't2', nombre: 'Tienda Doña Carmen', creado: '2026-12-01', suspendida: true, motivo: 'falta el pago de diciembre', tope_mb: 40,
        correo: 'carmen@tienda.co', celulares: 1, bytes: 2.1 * 1_048_576, ultimo_uso: '2026-11-20T10:00:00-05:00' },
    ],
  },
};
const demoReinicios: SolicitudReinicio[] = [{ id: 'r1', tienda_id: 't1', tienda: 'Tienda La Florida', pedido: new Date().toISOString(),
  pedido_por: 'Nelly', ventas: 128, movimientos: 455, productos: 194 }];
function rpcDemo(nombre: string, args: Record<string, unknown>): unknown {
  if (nombre === 'es_proveedor') return true;
  if (nombre === 'proveedor_reinicios') return structuredClone(demoReinicios);
  if (nombre === 'proveedor_reiniciar' || nombre === 'proveedor_rechazar_reinicio') {
    const i = demoReinicios.findIndex((x) => x.id === args.p_pedido);
    if (i < 0) throw new Error('Esa solicitud ya no está pendiente');
    demoReinicios.splice(i, 1);
    return nombre === 'proveedor_reiniciar' ? { ventas: 128, movimientos: 455 } : null;
  }
  if (nombre === 'proveedor_soporte_lista') return demoLista();
  if (nombre === 'proveedor_soporte_mensajes') return demoLeer(true, (args.p_desde as string) ?? null);
  if (nombre === 'proveedor_soporte_responder') return demoEnviar(true, 'Soporte InvenLote', String(args.p_texto ?? ''), (args.p_foto as string) ?? null, null);
  if (nombre === 'proveedor_soporte_sin_leer') return demoSinLeer(true);
  if (nombre === 'proveedor_resumen') return structuredClone(demo.r);
  const t = demo.r.tiendas.find((x) => x.id === args.p_tienda);
  if (nombre === 'proveedor_suspender' && t) { t.suspendida = !!args.p_suspender; t.motivo = args.p_suspender ? String(args.p_motivo ?? '') || null : null; }
  if (nombre === 'proveedor_tope' && t) t.tope_mb = Number(args.p_mb);
  if (nombre === 'proveedor_max_tiendas') demo.r.max_tiendas = Number(args.p_max);
  if (nombre === 'proveedor_catalogo_desde_tienda') return 194;
  if (nombre === 'proveedor_catalogo_total') return 194;
  return null;
}

async function rpc<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  if (esDemo()) return rpcDemo(nombre, args) as T;
  const { data, error } = await nubeProveedor().rpc(nombre, args);
  if (error) throw new Error(mensajeNube(error));
  return data as T;
}

/** El correo con que entró el proveedor en este teléfono (null si no ha entrado). */
export async function correoProveedor(): Promise<string | null> {
  if (esDemo()) return demo.correo;
  const { data } = await nubeProveedor().auth.getSession();
  return data.session?.user.email ?? null;
}

/** Entrar con el correo y la contraseña del proveedor (los escribe él). */
export async function entrarProveedor(correo: string, clave: string): Promise<void> {
  if (esDemo()) { demo.correo = correo.trim(); return; }
  const { error } = await nubeProveedor().auth.signInWithPassword({ email: correo.trim(), password: clave });
  if (error) throw new Error(mensajeNube(error));
}

/**
 * Crear la cuenta del proveedor. Crear la cuenta no lo hace proveedor: eso se marca una sola vez en Supabase.
 * Devuelve 'confirmar' si Supabase mandó un correo para confirmar.
 */
export async function crearCuentaProveedor(correo: string, clave: string): Promise<'lista' | 'confirmar'> {
  const r = await nubeProveedor().auth.signUp({ email: correo.trim(), password: clave });
  if (r.error) throw new Error(mensajeNube(r.error));
  return r.data.session ? 'lista' : 'confirmar';
}

/** Entrar al panel con la cuenta de Google del teléfono. */
export async function entrarProveedorConGoogle(): Promise<void> {
  if (esDemo()) { demo.correo = 'proveedor@gmail.com'; return; }
  const { entrarConGoogle } = await import('./google');
  await entrarConGoogle(nubeProveedor());
}

export async function salirProveedor(): Promise<void> {
  if (esDemo()) { demo.correo = null; return; }
  await nubeProveedor().auth.signOut();
}

export const esProveedor = () => rpc<boolean>('es_proveedor');
export const resumenSistema = () => rpc<ResumenSistema>('proveedor_resumen');
export const suspenderTienda = (tienda: string, suspender: boolean, motivo?: string) =>
  rpc<void>('proveedor_suspender', { p_tienda: tienda, p_suspender: suspender, p_motivo: motivo ?? null });
export const ponerTope = (tienda: string, mb: number) => rpc<void>('proveedor_tope', { p_tienda: tienda, p_mb: mb });
export const ponerMaxTiendas = (n: number) => rpc<void>('proveedor_max_tiendas', { p_max: n });
/** Copia al catálogo común los productos (nombre, foto, categoría y paquete; sin precios) de una tienda. Devuelve cuántos. */
export const copiarAlCatalogo = (tienda: string) => rpc<number>('proveedor_catalogo_desde_tienda', { p_tienda: tienda });
export const totalCatalogo = () => rpc<number>('proveedor_catalogo_total');

// ---------- empezar de cero (la dueña lo pide, el proveedor lo hace) ----------
export interface SolicitudReinicio { id: string; tienda_id: string; tienda: string; pedido: string; pedido_por: string; ventas: number; movimientos: number; productos: number }
export const reiniciosPendientes = () => rpc<SolicitudReinicio[]>('proveedor_reinicios');
/** Borra lo de la práctica de esa tienda (queda una copia en la nube). Devuelve cuánto se borró de cada cosa. */
export const reiniciarTienda = (pedido: string) => rpc<Record<string, number>>('proveedor_reiniciar', { p_pedido: pedido });
export const rechazarReinicio = (pedido: string, motivo: string) => rpc<void>('proveedor_rechazar_reinicio', { p_pedido: pedido, p_motivo: motivo });

// ---------- soporte (lado del proveedor) ----------
export interface ConversacionSoporte { tienda_id: string; tienda: string; sin_leer: number; ultimo: string | null; ultimo_texto: string | null }
export const conversacionesSoporte = () => rpc<ConversacionSoporte[]>('proveedor_soporte_lista');
export const mensajesSoporte = (tienda: string, desde: string | null) => rpc<MensajeSoporte[]>('proveedor_soporte_mensajes', { p_tienda: tienda, p_desde: desde });
export const responderSoporte = (tienda: string, texto: string, foto: string | null) =>
  rpc<MensajeSoporte>('proveedor_soporte_responder', { p_tienda: tienda, p_texto: texto, p_foto: foto });
export const soporteSinLeerProveedor = () => rpc<number>('proveedor_soporte_sin_leer');

/**
 * En el teléfono del proveedor (si entró al panel): revisa cada 6 horas el espacio y avisa con una notificación
 * al llegar al 70 % y al 85 % (una vez por nivel al día), para nunca pasarse del plan gratis.
 */
export function vigilarUsoProveedor(avisar: (textos: string[], titulo?: string) => Promise<void>): () => void {
  let vivo = true;
  const revisar = async () => {
    try {
      if (!vivo || !(await correoProveedor()) || !(await esProveedor())) return;
      await revisarSoporteProveedor(avisar);
      const { avisosSistema, nivel, porcentaje, MB } = await import('../nucleo/proveedor');
      const r = await resumenSistema();
      const n = nivel(porcentaje(r.usado, r.limite_mb * MB));
      const clave = `aviso_nube:${new Date().toISOString().slice(0, 10)}:${n}`;
      if (n === 'bien') return;
      try { if (localStorage.getItem(clave)) return; localStorage.setItem(clave, '1'); } catch { /* sin almacenamiento */ }
      await avisar(avisosSistema(r, Date.now()).slice(0, 3), 'InvenLote: espacio en la nube');
    } catch { /* sin internet o sin panel: se revisa otro rato */ }
  };
  const primera = window.setTimeout(() => void revisar(), 30_000);
  const reloj = window.setInterval(() => void revisar(), 6 * 3600_000);
  // los mensajes de soporte se revisan más seguido (cada 3 minutos, con la app abierta)
  const soporte = window.setInterval(() => { void (async () => {
    try { if (vivo && (await correoProveedor()) && (await esProveedor())) { await revisarSoporteProveedor(avisar); await revisarReiniciosProveedor(avisar); } } catch { /* otro rato */ }
  })(); }, 3 * 60_000);
  return () => { vivo = false; window.clearTimeout(primera); window.clearInterval(reloj); window.clearInterval(soporte); };
}

let avisadosProveedor = 0;
/** Notifica al proveedor cuando hay mensajes de soporte nuevos (una vez por cada cantidad nueva). */
async function revisarSoporteProveedor(avisar: (textos: string[], titulo?: string) => Promise<void>) {
  const n = await soporteSinLeerProveedor();
  if (n > avisadosProveedor) await avisar([n === 1 ? 'Una tienda le escribió.' : `Tiene ${n} mensajes de tiendas sin leer.`], 'InvenLote: mensaje de soporte');
  avisadosProveedor = n;
}

let reiniciosAvisados = 0;
/** Notifica al proveedor cuando una tienda pide empezar de cero. */
async function revisarReiniciosProveedor(avisar: (textos: string[], titulo?: string) => Promise<void>) {
  const l = await reiniciosPendientes().catch(() => [] as SolicitudReinicio[]);
  if (l.length > reiniciosAvisados) await avisar(l.map((x) => `${x.tienda} pide empezar de cero.`), 'InvenLote: empezar de cero');
  reiniciosAvisados = l.length;
}
