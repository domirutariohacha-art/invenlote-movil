// Empezar de cero desde la app: la dueña lo pide; cada celular se entera al sincronizar y borra su copia vieja.
import type { Db } from '../nucleo/db';
import { aplicarReinicio, type EstadoReinicio } from '../nucleo/reinicio';
import { nube, mensajeNube } from './nube';
import { notificar } from './notificaciones';

async function rpc<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await nube().rpc(nombre, args);
  if (error) throw new Error(mensajeNube(error));
  return data as T;
}

// En pruebas (?demo) no hay nube
const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).get('demo') === '';
let demo: EstadoReinicio = { reinicio: 0, fecha: null, solicitud: null };

export const estadoReinicio = () => (esDemo() ? Promise.resolve(structuredClone(demo)) : rpc<EstadoReinicio>('reinicio_estado'));

export async function pedirReinicio(nombre: string): Promise<void> {
  if (esDemo()) {
    if (demo.solicitud?.estado === 'PEDIDO') throw new Error('Ya lo pidió. Espere a que el proveedor lo haga.');
    demo = { ...demo, solicitud: { estado: 'PEDIDO', pedido: new Date().toISOString(), resuelto: null, motivo: null } };
    return;
  }
  await rpc('reinicio_pedir', { p_nombre: nombre });
}

export async function cancelarReinicio(): Promise<void> {
  if (esDemo()) { if (demo.solicitud) demo = { ...demo, solicitud: { ...demo.solicitud, estado: 'CANCELADO', resuelto: new Date().toISOString() } }; return; }
  await rpc('reinicio_cancelar');
}

export const AVISO_AL_ABRIR = 'invenlote_aviso_al_abrir';

/**
 * Antes de sincronizar: si la tienda empezó de cero, borra la copia vieja de este celular (así no la vuelve a subir).
 * Devuelve true si se borró algo (la app se vuelve a abrir al terminar, para que no quede nada viejo en pantalla).
 */
export async function revisarReinicio(db: Db): Promise<boolean> {
  let e: EstadoReinicio;
  try { e = await estadoReinicio(); } catch { return false; } // sin internet, o la nube todavía sin esta parte
  const r = await aplicarReinicio(db, e);
  if (!r) return false;
  const texto = r.sinEnviar > 0
    ? `La tienda empezó de cero. Se borraron ${r.sinEnviar} cosas de antes que este celular no había enviado.`
    : 'La tienda empezó de cero: ventas, caja, compras, gastos y fiados en blanco. Los productos se quedaron, con existencias en 0.';
  try { localStorage.setItem(AVISO_AL_ABRIR, texto); } catch { /* sin almacenamiento */ }
  try { await notificar([texto], 'InvenLote: la tienda empezó de cero'); } catch { /* el aviso no frena nada */ }
  return true;
}
