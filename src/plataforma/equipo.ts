// Borrar todo lo de la tienda de este equipo, y enterarse si cerraron la cuenta desde otro equipo.
import { Capacitor } from '@capacitor/core';
import type { Db } from '../nucleo/db';
import { olvidarCelular } from '../nucleo/sesion';
import { nube } from './nube';

export const esComputador = () => !Capacitor.isNativePlatform();

let saliendoYo = false;

/** Deja el equipo como recién instalado: borra los datos de la tienda, cierra la cuenta aquí y vuelve a empezar. */
export async function borrarEquipo(db: Db): Promise<void> {
  saliendoYo = true;
  await olvidarCelular(db);
  await nube().auth.signOut({ scope: 'local' }).catch(() => {});
  try { localStorage.clear(); } catch { /* nada */ }
  try { sessionStorage.clear(); } catch { /* nada */ }
  location.reload();
}

/** Cierra la cuenta en todos los demás equipos (este sigue abierto). Los otros se cierran en menos de una hora. */
export async function cerrarOtrosEquipos(): Promise<void> {
  const { error } = await nube().auth.signOut({ scope: 'others' });
  if (error) throw error;
}

/** ¿Este equipo tiene abierta una cuenta con correo (no un código anónimo)? */
export async function tengoCuentaAbierta(): Promise<boolean> {
  const { data } = await nube().auth.getSession();
  return !!data.session && !data.session.user.is_anonymous;
}

/**
 * Avisa cuando la nube cerró la cuenta de este equipo (la cerraron desde otro equipo).
 * Al abrir: si ya no hay sesión guardada. Mientras se usa: cuando la sesión no se puede renovar.
 */
export function vigilarCuentaCerrada(alCerrarse: () => void): () => void {
  void nube().auth.getSession().then(({ data }) => { if (!data.session && !saliendoYo) alCerrarse(); });
  const { data } = nube().auth.onAuthStateChange((evento) => {
    if (evento === 'SIGNED_OUT' && !saliendoYo) alCerrarse();
  });
  return () => data.subscription.unsubscribe();
}
