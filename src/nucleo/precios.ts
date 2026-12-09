// Cuentas de precios: costo por unidad (también desde la paca), ganancia y precio con un porcentaje.
// El porcentaje es de ganancia sobre el precio de venta: si se vende a $ 3.500 y costó $ 2.600, se gana el 26 %.

/** Lo que salió cada unidad: «24 kilos costaron $ 85.000» → $ 3.542 el kilo. */
export function costoPorUnidad(total: number, cantidad: number): number {
  if (!(cantidad > 0)) return 0;
  return Math.round(total / cantidad);
}

export interface Ganancia {
  /** Pesos que deja cada unidad (negativo = se pierde). */
  pesos: number;
  /** % sobre el precio de venta (margen). */
  sobreVenta: number;
  /** % sobre el costo (lo que «se le monta»). */
  sobreCosto: number;
}

export function ganancia(precioVenta: number, costo: number): Ganancia | null {
  if (!(precioVenta > 0) || !(costo > 0)) return null;
  const pesos = Math.round(precioVenta - costo);
  return { pesos, sobreVenta: Math.round((pesos / precioVenta) * 100), sobreCosto: Math.round((pesos / costo) * 100) };
}

/** Precio fácil de cobrar: de $ 50 en $ 50 por debajo de $ 2.000, y de $ 100 en $ 100 desde ahí (siempre hacia arriba). */
export function redondearPrecio(p: number): number {
  const paso = p < 2000 ? 50 : 100;
  return Math.ceil(Math.round(p) / paso) * paso;
}

/** Precio de venta para ganar ese % sobre la venta, redondeado. Ej.: costo $ 2.600 y 25 % → $ 3.500. */
export function precioConPorcentaje(costo: number, porcentaje: number): number {
  if (!(costo > 0) || !(porcentaje >= 0) || porcentaje >= 95) return 0;
  return redondearPrecio(costo / (1 - porcentaje / 100));
}

/** «21 latas» → «3 pacas y 3 sueltas». */
export function enPacas(cantidad: number, paca: number | null | undefined): string | null {
  if (!paca || paca <= 1 || cantidad < paca) return null;
  const pacas = Math.floor(cantidad / paca);
  const sueltas = Math.round((cantidad - pacas * paca) * 1000) / 1000;
  return `${pacas} paca${pacas === 1 ? '' : 's'}${sueltas > 0 ? ` y ${String(sueltas).replace('.', ',')} suelta${sueltas === 1 ? '' : 's'}` : ''}`;
}

/** Qué tan bien deja un producto: para el color en la lista. */
export function nivelGanancia(g: Ganancia | null): 'sin-costo' | 'pierde' | 'poco' | 'bien' {
  if (!g) return 'sin-costo';
  if (g.pesos < 0) return 'pierde';
  if (g.sobreVenta < 10) return 'poco';
  return 'bien';
}

/** Por qué revisar el precio de un producto (null si está bien). $100 o menos casi siempre es un precio de relleno. */
export type MotivoPrecio = 'relleno' | 'pierde' | 'poco';
export function revisarPrecio(precioVenta: number, costo: number | null | undefined): MotivoPrecio | null {
  if (!(precioVenta > 100)) return 'relleno';
  if (costo != null && costo > 0) {
    const n = nivelGanancia(ganancia(precioVenta, costo));
    if (n === 'pierde') return 'pierde';
    if (n === 'poco') return 'poco';
  }
  return null;
}
