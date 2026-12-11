import type { Db } from '../nucleo/db';
import type { Usuario } from '../nucleo/usuarios';
import { sincronizar } from '../nucleo/sincronizar';
import { esCelularDeTendera } from '../nucleo/ajustes';
import { alertasNuevas } from '../nucleo/alertas';
import { nube, remotoSupabase } from '../plataforma/nube';
import { notificar } from '../plataforma/notificaciones';
import { bajarCatalogo } from '../plataforma/catalogoComun';
import { atenderPedidosFamilia, revisarSolicitudesFamilia } from '../plataforma/modoFamilia';
import { revisarPedidosWeb } from '../plataforma/paginaWeb';
import { revisarReinicio } from '../plataforma/reinicio';

/**
 * Envía y recibe con la nube. Falla con un mensaje claro si no hay sesión o internet.
 * En el celular de la administradora, después avisa con una notificación lo que se acabó con las ventas de la tendera.
 */
let fila: Promise<unknown> = Promise.resolve();
/** Una sola sincronización a la vez: si ya hay una (la automática o el botón), esta espera su turno. */
export function sincronizarAhora(db: Db, alAvanzar?: (t: string) => void, quien?: Usuario) {
  const r = fila.then(() => sincronizarYa(db, alAvanzar, quien), () => sincronizarYa(db, alAvanzar, quien));
  fila = r.catch(() => {});
  return r;
}

async function sincronizarYa(db: Db, alAvanzar?: (t: string) => void, quien?: Usuario) {
  const { data } = await nube().auth.getSession();
  if (!data.session) throw new Error('Este celular perdió la sesión con la nube. Vuelva a vincularlo.');
  // si la tienda empezó de cero, primero se borra la copia vieja (para no volver a subirla)
  const reiniciada = await revisarReinicio(db);
  const r = await sincronizar(db, remotoSupabase, alAvanzar);
  if (reiniciada) { setTimeout(() => location.reload(), 300); return r; } // se vuelve a abrir, sin nada viejo en pantalla
  void bajarCatalogo(db); // el catálogo común baja aparte, sin hacer esperar a nadie
  if (quien) void atenderPedidosFamilia(db, quien); // lo que registró la familia entra a la caja abierta
  if (quien) void revisarSolicitudesFamilia(quien); // alguien de la familia pide entrar
  void revisarPedidosWeb(); // pedidos de la página web
  if (quien && !(await esCelularDeTendera(db))) {
    try { await notificar((await alertasNuevas(db, quien)).map((a) => a.texto)); } catch { /* el aviso no frena la sincronización */ }
  }
  return r;
}
