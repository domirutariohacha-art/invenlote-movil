// «Entrar con Google»: Android muestra las cuentas de Google del celular, la persona escoge la suya y listo.
// La app nunca ve ni guarda una contraseña: Google confirma quién es y Supabase abre la sesión con ese aviso.
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';

const enAndroid = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
const enComputador = () => !Capacitor.isNativePlatform();
/** En el celular (Android) y en el computador (la página web). */
export const hayGoogle = () => enAndroid() || enComputador();
/** Crear la tienda con Google solo en el celular: en el computador la página se va a Google y se perdería el formulario. */
export const hayGoogleAlCrear = enAndroid;

// ---------- En el computador: la página va a Google y vuelve. Se anota a qué pantalla volver. ----------
const VUELTA = 'google_vuelta';
const ERROR = 'google_error';
const leer = (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const anotar = (k: string, v: string | null) => {
  try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* nada */ }
};

/** La pantalla que estaba entrando con Google antes de irse a Google (o null). No la borra. */
export const vueltaPendiente = () => leer(VUELTA);

/** Si esta pantalla venía de Google, lo devuelve true una sola vez (y lo borra). */
export function tomarVueltaGoogle(pantalla: string): boolean {
  if (leer(VUELTA) !== pantalla) return false;
  anotar(VUELTA, null);
  return true;
}

/** Al abrir la página: si viene de Google con el permiso, abre la sesión y limpia la dirección. */
export async function terminarVueltaGoogle(cliente: SupabaseClient): Promise<void> {
  if (!enComputador()) return;
  const url = new URL(location.href);
  const codigo = url.searchParams.get('code');
  const fallo = url.searchParams.get('error') === 'access_denied' ? 'access_denied'
    : url.searchParams.get('error_description') ?? url.searchParams.get('error');
  if (!codigo && !fallo) return;
  for (const k of ['code', 'error', 'error_code', 'error_description', 'sb_flow_id', 'state']) url.searchParams.delete(k);
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  if (fallo) return anotar(ERROR, fallo);
  const { error } = await cliente.auth.exchangeCodeForSession(codigo!);
  if (error) anotar(ERROR, error.message);
}

const direccionDeVuelta = () => location.origin + location.pathname;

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

/**
 * Entra con Google en ese cliente de Supabase (el de la tienda o el del proveedor). Devuelve el correo.
 * En el computador la página se va a Google: `pantalla` es a dónde volver, y `volvio` es true cuando ya regresó.
 */
export async function entrarConGoogle(cliente: SupabaseClient, pantalla = '', volvio = false): Promise<string> {
  if (!hayGoogle()) throw new Error('Entrar con Google no funciona en este equipo');
  if (enComputador()) return googleEnComputador(cliente, pantalla, volvio);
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

async function googleEnComputador(cliente: SupabaseClient, pantalla: string, volvio: boolean): Promise<string> {
  if (volvio) {
    const fallo = leer(ERROR);
    anotar(ERROR, null);
    if (fallo) throw new Error(/access_denied|denied/i.test(fallo) ? 'Se canceló la entrada con Google' : `Google no dejó entrar: ${fallo}`);
    const { data } = await cliente.auth.getUser();
    const conGoogle = data.user?.identities?.some((i) => i.provider === 'google');
    if (!data.user || !conGoogle) throw new Error('No se pudo entrar con Google. Intente otra vez.');
    return data.user.email ?? '';
  }
  anotar(VUELTA, pantalla);
  anotar(ERROR, null);
  const { error } = await cliente.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: direccionDeVuelta() } });
  if (error) { anotar(VUELTA, null); throw new Error(error.message); }
  return new Promise<string>(() => {}); // la página se va a Google
}
