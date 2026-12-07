// Lo que se deja a medias (un producto que se estaba creando o editando, una compra) queda guardado en el celular:
// si la app se cierra sin querer, al volver sale un botón flotante para seguir donde iba.
import { useSyncExternalStore } from 'react';

const PREFIJO = 'borrador_producto:';
export const CLAVE_COMPRA = 'borrador_compra';

export interface BorradorProducto { productoId: string | null; nombre: string; d: Record<string, unknown>; guardado: number }
export interface Pendiente { clave: string; tipo: 'producto' | 'compra'; titulo: string; productoId: string | null }

const oyentes = new Set<() => void>();
let version = 0;
export const avisarCambio = () => { version++; for (const o of oyentes) o(); };
const suscribir = (o: () => void) => { oyentes.add(o); return () => oyentes.delete(o); };

const clave = (productoId: string | null) => PREFIJO + (productoId ?? 'nuevo');
function leer<T>(k: string): T | null {
  try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; }
}

export function leerBorradorProducto(productoId: string | null): BorradorProducto | null {
  return leer<BorradorProducto>(clave(productoId));
}
export function guardarBorradorProducto(productoId: string | null, nombre: string, d: Record<string, unknown>) {
  try {
    localStorage.setItem(clave(productoId), JSON.stringify({ productoId, nombre, d, guardado: Date.now() }));
  } catch { /* sin espacio o sin almacenamiento: se sigue sin borrador */ }
  avisarCambio();
}
export function borrarBorradorProducto(productoId: string | null) {
  try { localStorage.removeItem(clave(productoId)); } catch { /* nada */ }
  avisarCambio();
}

/** Todo lo que quedó a medias, lo más reciente primero. */
export function pendientes(): Pendiente[] {
  const r: (Pendiente & { t: number })[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIJO)) continue;
      const b = leer<BorradorProducto>(k);
      if (b) r.push({ clave: k, tipo: 'producto', productoId: b.productoId, titulo: b.nombre.trim() || (b.productoId ? 'Producto' : 'Producto nuevo'), t: b.guardado });
    }
    const c = leer<{ lineas?: unknown[]; factura?: string }>(CLAVE_COMPRA);
    if (c && ((c.lineas?.length ?? 0) > 0 || c.factura)) {
      r.push({ clave: CLAVE_COMPRA, tipo: 'compra', productoId: null, titulo: `Compra${c.factura ? ` ${c.factura}` : ''} (${c.lineas?.length ?? 0} productos)`, t: 0 });
    }
  } catch { /* sin almacenamiento */ }
  return r.sort((a, b) => b.t - a.t);
}
export function descartar(p: Pendiente) {
  try { localStorage.removeItem(p.clave); } catch { /* nada */ }
  avisarCambio();
}
export const usarPendientes = () => { useSyncExternalStore(suscribir, () => version); return pendientes(); };

// mientras un formulario está abierto, el botón flotante no se muestra (ya se está trabajando en él)
let formularios = 0;
export function formularioAbierto(): () => void {
  formularios++;
  avisarCambio();
  return () => { formularios--; avisarCambio(); };
}
export const usarHayFormulario = () => useSyncExternalStore(suscribir, () => formularios > 0);

// el botón flotante pide abrir un producto a medias; Productos lo toma
let pedido: Pendiente | null = null;
export function pedirAbrir(p: Pendiente) { pedido = p; avisarCambio(); }
export const usarPedido = () => useSyncExternalStore(suscribir, () => pedido);
export function tomarPedido(): Pendiente | null { const p = pedido; pedido = null; return p; }
