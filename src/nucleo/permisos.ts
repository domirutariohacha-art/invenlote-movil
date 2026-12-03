// Roles y permisos iguales a DomiRuta (rutas.modelo.Rol y rutas.logica.Permiso).
export type Rol = 'ADMIN' | 'CAJERO';

export enum Permiso {
  VER_INVENTARIO = 'VER_INVENTARIO',
  EDITAR_PRODUCTOS = 'EDITAR_PRODUCTOS',
  REGISTRAR_COMPRAS = 'REGISTRAR_COMPRAS',
  REGISTRAR_GASTOS = 'REGISTRAR_GASTOS',
  VER_CARTERA = 'VER_CARTERA',
  VER_COSTOS = 'VER_COSTOS',
  ADMIN_USUARIOS = 'ADMIN_USUARIOS',
}

/** Lo que dice la casilla en Usuarios; null si no se le puede dar a un cajero. */
const TEXTOS: Record<Permiso, string | null> = {
  [Permiso.VER_INVENTARIO]: null, // todos lo tienen
  [Permiso.EDITAR_PRODUCTOS]: 'Editar productos, precios y categorías',
  [Permiso.REGISTRAR_COMPRAS]: 'Registrar compras a proveedores (ve los costos)',
  [Permiso.REGISTRAR_GASTOS]: 'Registrar y ver gastos de la tienda',
  [Permiso.VER_CARTERA]: 'Cuentas por cobrar y por pagar, y flujo de efectivo',
  [Permiso.VER_COSTOS]: 'Ver costos y ganancias',
  [Permiso.ADMIN_USUARIOS]: null, // solo el administrador
};

export function textoPermiso(p: Permiso): string | null {
  return TEXTOS[p];
}

/** Permisos que se le pueden dar a un cajero, en el orden de las casillas. */
export const PERMISOS_QUE_SE_DAN = (Object.keys(TEXTOS) as Permiso[]).filter((p) => TEXTOS[p] !== null);

export interface ConPermisos {
  rol: Rol;
  permisos: Permiso[];
}

export function puede(u: ConPermisos, p: Permiso): boolean {
  if (u.rol === 'ADMIN') return true;
  if (p === Permiso.VER_INVENTARIO) return true;
  if (p === Permiso.ADMIN_USUARIOS) return false;
  return u.permisos.includes(p);
}

export function exigir(u: ConPermisos, p: Permiso, mensaje: string): void {
  if (!puede(u, p)) throw new Error(mensaje);
}
