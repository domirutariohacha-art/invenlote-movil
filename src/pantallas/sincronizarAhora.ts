import type { Db } from '../nucleo/db';
import { sincronizar } from '../nucleo/sincronizar';
import { nube, remotoSupabase } from '../plataforma/nube';

/** Envía y recibe con la nube. Falla con un mensaje claro si no hay sesión o internet. */
export async function sincronizarAhora(db: Db, alAvanzar?: (t: string) => void) {
  const { data } = await nube().auth.getSession();
  if (!data.session) throw new Error('Este celular perdió la sesión con la nube. Vuelva a vincularlo.');
  return sincronizar(db, remotoSupabase, alAvanzar);
}
