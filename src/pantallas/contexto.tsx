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
  /** Pone un aviso corto abajo de la pantalla. */
  avisar: (texto: string, tipo?: 'bien' | 'error') => void;
}

export const Contexto = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(Contexto);
  if (!c) throw new Error('Falta el contexto de la app');
  return c;
}

/** Texto de un error para mostrarlo. */
export const textoError = (e: unknown) => (e instanceof Error ? e.message : String(e));
