// Lo que comparten todas las pantallas: la base, la tienda, quién está usando la app y el catálogo.
import { createContext, useContext } from 'react';
import type { Db } from '../nucleo/db';
import type { Usuario } from '../nucleo/usuarios';
import type { Catalogo } from '../nucleo/catalogo';
import type { DatosTienda } from '../nucleo/sesion';

export interface Ctx {
  db: Db;
  tienda: DatosTienda;
  usuario: Usuario;
  catalogo: Catalogo;
  /** Vuelve a leer productos (después de guardar o sincronizar). */
  recargarCatalogo: () => Promise<void>;
  salir: () => void;
  /** Sale y deja este equipo como nuevo (para un computador prestado). */
  borrarEquipo: () => void;
  /** Abre el menú lateral (como la barra azul de DomiRuta). */
  abrirMenu: () => void;
  /** Lleva a otra parte de la app. */
  irA: (r: Ruta) => void;
  /** Abre «Nuevo producto» con un código ya escrito (lo que se escaneó y no existe). */
  nuevoProductoConCodigo: (codigo: string) => void;
  /** Pone un aviso corto abajo de la pantalla. */
  avisar: (texto: string, tipo?: 'bien' | 'error') => void;
  /** Cómo vende la tienda en este celular (vender con el celular o contar cada cierto tiempo). */
  modo?: 'VENTA' | 'CONTEO';
  cambiarModo?: (m: 'VENTA' | 'CONTEO') => void;
}

/** Las partes de la app (las mismas de DomiRuta, sin domicilios). */
export type Ruta = 'vender' | 'productos' | 'categorias' | 'kardex' | 'faltantes' | 'valor' | 'compra' | 'compras' | 'proveedores'
  | 'clientes' | 'porPagar' | 'flujo' | 'gastos' | 'gastosFijos' | 'gastoCategorias' | 'presupuesto' | 'turno' | 'ventas' | 'reportes' | 'usuarios' | 'celulares' | 'pagina' | 'reiniciar' | 'nube' | 'negocio' | 'exportar' | 'importar' | 'vencer' | 'finanzas' | 'calculadora' | 'proveedor' | 'soporte' | 'costos' | 'cierreDia' | 'conteo' | 'semana' | 'modo' | 'precios' | 'catalogo';

export const Contexto = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(Contexto);
  if (!c) throw new Error('Falta el contexto de la app');
  return c;
}

/** Texto de un error para mostrarlo. */
export const textoError = (e: unknown) => (e instanceof Error ? e.message : String(e));
