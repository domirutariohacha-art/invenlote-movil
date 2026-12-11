// La página web desde la app: la configuración (la dueña) y los pedidos que llegan (la caja).
import { useSyncExternalStore } from 'react';
import { nube, mensajeNube } from './nube';
import { notificar } from './notificaciones';
import { limpiarFicha, type EstadoPedidoWeb, type FichaWeb, type PedidoWeb } from '../nucleo/paginaWeb';

export interface PaginaWeb { slug: string; activa: boolean; whatsapp: string; mensaje: string; ocultos: string[] }

async function rpc<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await nube().rpc(nombre, args);
  if (error) throw new Error(mensajeNube(error));
  return data as T;
}

// En pruebas (?demo) no hay nube: una página y un pedido de ejemplo
const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).get('demo') === '';
let demoPagina: PaginaWeb | null = null;
let demoPedidos: PedidoWeb[] = [{
  id: 'demo-web-1', numero: 3, cliente: 'Rosa Epiayú', celular: '573001112233', nota: 'Paso a las 5', estado: 'NUEVO',
  creado: new Date().toISOString(), total: 15000,
  lineas: [{ producto_id: 'arroz', nombre: 'Arroz Diana 500 g', unidad: 'UND', cantidad: 2, precio: 2500, total: 5000 },
    { producto_id: 'aceite', nombre: 'Aceite Gourmet 1 L', unidad: 'UND', cantidad: 1, precio: 10000, total: 10000 }],
}];

export const miPagina = () => (esDemo() ? Promise.resolve(demoPagina) : rpc<PaginaWeb | null>('web_mi_pagina'));

export async function guardarPagina(p: Omit<PaginaWeb, 'ocultos'>): Promise<void> {
  if (esDemo()) { demoPagina = { ...p, ocultos: demoPagina?.ocultos ?? [] }; return; }
  await rpc('web_guardar', { p_activa: p.activa, p_slug: p.slug, p_whatsapp: p.whatsapp, p_mensaje: p.mensaje });
}

export async function ocultarEnWeb(productoId: string, oculto: boolean): Promise<void> {
  if (esDemo()) {
    if (!demoPagina) throw new Error('Primero guarde la página web');
    demoPagina.ocultos = oculto ? [...demoPagina.ocultos, productoId] : demoPagina.ocultos.filter((x) => x !== productoId);
    return;
  }
  await rpc('web_ocultar', { p_producto: productoId, p_oculto: oculto });
}

// ---------- La ficha de cada producto en la página ----------
const demoFichas = new Map<string, FichaWeb>();
export const fichaWeb = (productoId: string) =>
  (esDemo() ? Promise.resolve(demoFichas.get(productoId) ?? null) : rpc<FichaWeb | null>('web_ficha_mia', { p_producto: productoId }));

export async function guardarFichaWeb(productoId: string, ficha: FichaWeb): Promise<void> {
  const f = limpiarFicha(ficha);
  if (esDemo()) { demoFichas.set(productoId, f); return; }
  await rpc('web_guardar_ficha', { p_producto: productoId, p_marca: f.marca, p_descripcion: f.descripcion, p_caracteristicas: f.caracteristicas, p_fotos: f.fotos });
}

// ---------- Pedidos que llegan de la página ----------
let pedidos: PedidoWeb[] = [];
const oyentes = new Set<() => void>();
const poner = (l: PedidoWeb[]) => { pedidos = l; for (const o of oyentes) o(); };
export const usarPedidosWeb = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => pedidos);

const AVISADOS = 'pedidos_web_avisados';
/** Trae los pedidos (cada vez que sincroniza) y avisa en el celular los nuevos, una sola vez. */
export async function revisarPedidosWeb(): Promise<void> {
  try {
    const l = esDemo() ? demoPedidos : await rpc<PedidoWeb[]>('web_pedidos');
    poner(l.filter((p) => p.estado === 'NUEVO' || p.estado === 'VISTO' || p.estado === 'LISTO'));
    let avisados: string[] = [];
    try { avisados = JSON.parse(localStorage.getItem(AVISADOS) ?? '[]'); } catch { /* nada */ }
    const nuevos = l.filter((p) => p.estado === 'NUEVO' && !avisados.includes(p.id));
    if (nuevos.length) {
      await notificar(nuevos.map((p) => `Pedido No. ${p.numero} de ${p.cliente}`), nuevos.length === 1 ? 'Pedido de la página web' : `${nuevos.length} pedidos de la página web`);
      try { localStorage.setItem(AVISADOS, JSON.stringify([...avisados, ...nuevos.map((p) => p.id)].slice(-100))); } catch { /* nada */ }
    }
  } catch { /* sin internet o sin la página: se intenta en la próxima sincronización */ }
}

export async function cambiarEstadoPedido(id: string, estado: EstadoPedidoWeb): Promise<void> {
  if (esDemo()) demoPedidos = demoPedidos.map((p) => (p.id === id ? { ...p, estado } : p));
  else await rpc('web_pedido_estado', { p_id: id, p_estado: estado });
  await revisarPedidosWeb();
}
