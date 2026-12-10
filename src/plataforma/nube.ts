// Conexión con Supabase (proyecto tienda-pos). La sesión de cada celular queda guardada en el celular.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';
import type { Remoto } from '../nucleo/sincronizar';

let cliente: SupabaseClient | null = null;

export function nube(): SupabaseClient {
  cliente ??= createClient(config.SUPABASE_URL, config.SUPABASE_KEY, {
    // pkce: en el computador, al volver de Google llega un código que se cambia por la sesión (google.ts)
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
  });
  return cliente;
}

/** Traduce los errores de la nube a algo que la persona entienda. */
export function mensajeNube(e: unknown): string {
  const m = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/TIENDA_SUSPENDIDA:/.test(m)) return m.replace(/^.*TIENDA_SUSPENDIDA:\s*/, '');
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'No hay internet. Lo vendido queda guardado en el celular.';
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos';
  if (/Email not confirmed/i.test(m)) return 'Falta confirmar el correo: abra el mensaje que le llegó';
  if (/Anonymous sign-ins are disabled/i.test(m)) return 'La tienda todavía no permite vincular celulares (falta activarlo en Supabase)';
  return m;
}

async function rpc<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await nube().rpc(nombre, args);
  if (error) throw new Error(mensajeNube(error));
  return data as T;
}

export const remotoSupabase: Remoto = {
  async subir(tabla, filas) {
    await rpc('subir', { p_tabla: tabla, p_filas: filas });
  },
  async bajar(tabla, desde, limite) {
    return rpc<Record<string, unknown>[]>('bajar', { p_tabla: tabla, p_desde: desde, p_limite: limite });
  },
};

export const nubeTienda = {
  crearTienda: (nombre: string) => rpc<string>('crear_tienda', { p_nombre: nombre }),
  generarCodigo: (rol: 'ADMIN' | 'CAJERO') => rpc<string>('generar_codigo', { p_rol: rol }),
  async vincular(codigo: string, nombreCelular: string) {
    const r = await rpc<{ ok: boolean; error?: string; tienda_id: string; rol: 'ADMIN' | 'CAJERO' | 'FAMILIA'; tienda: string; cliente_id?: string; cliente?: string }>(
      'vincular_celular', { p_codigo: codigo, p_nombre_celular: nombreCelular });
    if (!r.ok) throw new Error(r.error ?? 'No se pudo vincular');
    return r;
  },
  miTienda: () => rpc<{ tienda_id: string; rol: 'ADMIN' | 'CAJERO'; tienda: string } | null>('mi_tienda', {}),
  /** Su tienda: la que ya tiene, o la que le dio acceso por su correo (sin código). */
  async tiendaDeMiCuenta() {
    const t = await nubeTienda.miTienda();
    if (t) return t;
    return rpc<{ tienda_id: string; rol: 'ADMIN' | 'CAJERO'; tienda: string } | null>('entrar_por_correo', {}).catch(() => null);
  },
  accesosCorreo: () => rpc<{ correo: string; rol: 'ADMIN' | 'CAJERO'; nombre: string; ya_entro: boolean }[]>('accesos_correo_lista', {}),
  agregarAcceso: (correo: string, rol: 'ADMIN' | 'CAJERO', nombre: string) => rpc<void>('agregar_acceso_correo', { p_correo: correo, p_rol: rol, p_nombre: nombre }),
  quitarAcceso: (correo: string) => rpc<void>('quitar_acceso_correo', { p_correo: correo }),
  misCelulares: () => rpc<{ uid: string; rol: string; activo: boolean; nombre_celular: string; creado: string }[]>('mis_celulares', {}),
  desvincular: (uid: string) => rpc<void>('desvincular', { p_uid: uid }),
};
