// «¿Olvidó su PIN?»: se comprueba en la nube que quien lo pide es administrador de esta tienda, entrando con su cuenta
// de Google (o correo y contraseña) en una sesión APARTE: la sesión de este celular con la tienda no se toca.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';
import { mensajeNube } from './nube';
import { entrarConGoogle } from './google';

export const PANTALLA_OLVIDE = 'olvide-pin';
const USUARIO_OLVIDE = 'olvide_pin_usuario';

let cliente: SupabaseClient | null = null;
/** El cliente de la comprobación: guarda su sesión aparte y se cierra apenas se comprueba. */
export const nubeVerificar = (): SupabaseClient => (cliente ??= createClient(config.SUPABASE_URL, config.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce', storageKey: 'invenlote-verificar' },
}));

const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).has('demo');

/** En el computador la página se va a Google: se anota de quién era el PIN, para seguir al volver. */
export const anotarUsuarioOlvide = (id: string | null) => {
  try { if (id) sessionStorage.setItem(USUARIO_OLVIDE, id); else sessionStorage.removeItem(USUARIO_OLVIDE); } catch { /* nada */ }
};
export const usuarioOlvide = () => { try { return sessionStorage.getItem(USUARIO_OLVIDE); } catch { return null; } };

async function comprobar(tiendaId: string): Promise<string> {
  const c = nubeVerificar();
  try {
    const { data: u } = await c.auth.getUser();
    const { data, error } = await c.rpc('mi_tienda');
    if (error) throw new Error(mensajeNube(error));
    const t = data as { tienda_id: string; rol: string } | null;
    if (!t || t.tienda_id !== tiendaId) throw new Error(`La cuenta ${u.user?.email ?? ''} no es de esta tienda. Entre con la cuenta de un administrador.`.replace('  ', ' '));
    if (t.rol !== 'ADMIN') throw new Error('Esa cuenta es de una tendera. Para poner un PIN nuevo entre con la cuenta de un administrador.');
    return u.user?.email ?? '';
  } finally {
    await c.auth.signOut({ scope: 'local' }).catch(() => {}); // la comprobación no deja ninguna sesión abierta
  }
}

/** Con Google. En el computador: la primera vez la página se va a Google; al volver, `volvio` = true. Devuelve el correo. */
export async function verificarConGoogle(tiendaId: string, volvio = false): Promise<string> {
  if (esDemo()) return 'administradora@gmail.com';
  await entrarConGoogle(nubeVerificar(), PANTALLA_OLVIDE, volvio);
  return comprobar(tiendaId);
}

/** Con el correo y la contraseña de la cuenta (los escribe la persona). Devuelve el correo. */
export async function verificarConCorreo(tiendaId: string, correo: string, clave: string): Promise<string> {
  if (esDemo()) {
    if (clave !== 'clave-demo') throw new Error('Correo o contraseña incorrectos');
    return correo.trim();
  }
  const { error } = await nubeVerificar().auth.signInWithPassword({ email: correo.trim(), password: clave });
  if (error) throw new Error(mensajeNube(error));
  return comprobar(tiendaId);
}
