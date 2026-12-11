// El pedido que arma el cliente en la página (se guarda en su teléfono mientras compra).

/** Por unidad se pide de 1 en 1; por peso (lb, kg), de media en media. */
export const paso = (unidad: string) => (unidad === 'UND' ? 1 : 0.5);

export type Pedido = Record<string, number>; // producto → cantidad

export function cambiar(p: Pedido, id: string, unidad: string, cuanto: 1 | -1): Pedido {
  const n = Math.round(((p[id] ?? 0) + cuanto * paso(unidad)) * 2) / 2;
  const nuevo = { ...p };
  if (n <= 0) delete nuevo[id];
  else nuevo[id] = Math.min(n, 999);
  return nuevo;
}

export function total(p: Pedido, precio: (id: string) => number | undefined): number {
  return Object.entries(p).reduce((s, [id, c]) => s + Math.round(c * (precio(id) ?? 0)), 0);
}

export const cuantos = (p: Pedido) => Object.keys(p).length;

/** Quita lo que ya no está en la página o ya no hay (por ejemplo, si el pedido se armó ayer). */
export function limpiar(p: Pedido, existe: (id: string) => boolean): Pedido {
  return Object.fromEntries(Object.entries(p).filter(([id, c]) => existe(id) && c > 0));
}

export const verCantidad = (n: number, unidad: string) =>
  `${String(n).replace('.', ',')}${unidad === 'UND' ? '' : ` ${unidad.toLowerCase()}`}`;
