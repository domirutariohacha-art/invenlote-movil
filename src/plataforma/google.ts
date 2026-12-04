// «Entrar con Google»: Android muestra las cuentas de Google del celular, la persona escoge la suya y listo.
// La app nunca ve ni guarda una contraseña: Google confirma quién es y Supabase abre la sesión con ese aviso.
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';

export const hayGoogle = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

let iniciado: Promise<void> | null = null;
const iniciar = () => (iniciado ??= SocialLogin.initialize({
  google: { webClientId: config.GOOGLE_WEB_CLIENT_ID, skipAuthOnlyAuthorizationAfterSignIn: true },
}).catch((e) => { iniciado = null; throw e; }));

/** Un número al azar para esta entrada (así nadie puede reusar el aviso de Google). */
function azar(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function sha256(t: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export class GoogleCancelado extends Error { constructor() { super('Se canceló la entrada con Google'); } }

/** Entra con Google en ese cliente de Supabase (el de la tienda o el del proveedor). Devuelve el correo. */
export async function entrarConGoogle(cliente: SupabaseClient): Promise<string> {
  if (!hayGoogle()) throw new Error('Entrar con Google solo funciona en el celular');
  await iniciar();
  const nonce = azar();
  let idToken: string | null = null;
  try {
    const r = await SocialLogin.login({ provider: 'google', options: { nonce: await sha256(nonce) } });
    idToken = (r.result as { idToken?: string | null }).idToken ?? null;
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (/cancel/i.test(m)) throw new GoogleCancelado();
    if (/no credential|no account/i.test(m)) throw new Error('Este celular no tiene una cuenta de Google. Agréguela en Ajustes › Cuentas, o entre con correo.');
    throw new Error(`Google no dejó entrar: ${m}`);
  }
  if (!idToken) throw new Error('Google no devolvió la identificación. Intente otra vez.');
  const { data, error } = await cliente.auth.signInWithIdToken({ provider: 'google', token: idToken, nonce });
  if (error) throw new Error(error.message);
  return data.user?.email ?? '';
}
