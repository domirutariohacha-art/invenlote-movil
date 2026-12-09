// Productos a granel (libra, kilo): se venden por cantidad o por valor ("2.000 de azúcar").

export interface Granel {
  cantidad: number;
  total: number;
}

function revisar(n: number, que: string) {
  if (!(n > 0)) throw new Error(`Escriba ${que} mayor que cero`);
}

/** Por valor: se cobra exactamente lo que pidió el cliente; la cantidad sale con 3 decimales. */
export function granelPorValor(valor: number, precioUnidad: number): Granel {
  revisar(valor, 'un valor');
  revisar(precioUnidad, 'un precio');
  return { cantidad: Math.round((valor / precioUnidad) * 1000) / 1000, total: Math.round(valor) };
}

/** Por cantidad: el total se redondea al peso. */
export function granelPorCantidad(cantidad: number, precioUnidad: number): Granel {
  revisar(cantidad, 'una cantidad');
  revisar(precioUnidad, 'un precio');
  return { cantidad, total: Math.round(cantidad * precioUnidad) };
}

const FRACCION: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 };

/** Lo que se escribe como cantidad: "1,5", "1/2", "1 1/2", "½" o "1½". Devuelve NaN si no se entiende. */
export function leerCantidad(texto: string): number {
  let t = texto.trim().replace(/\s+/g, ' ');
  if (!t) return NaN;
  let extra = 0;
  const f = t.at(-1)!;
  if (FRACCION[f] != null) { extra = FRACCION[f]; t = t.slice(0, -1).trim(); if (!t) return extra; }
  const m = t.match(/^(?:(\d+) )?(\d+)\/(\d+)$/);
  if (m) {
    const d = Number(m[3]);
    if (!d) return NaN;
    return Math.round(((m[1] ? Number(m[1]) : 0) + Number(m[2]) / d + extra) * 1000) / 1000;
  }
  if (!/^\d*[.,]?\d+$|^\d+[.,]?$/.test(t)) return NaN;
  return Math.round((Number(t.replace(',', '.')) + extra) * 1000) / 1000;
}

/** En Colombia la libra es de 500 gramos: un kilo son 2 libras. */
export const LIBRAS_POR_KILO = 2;

/** Cuánto es una cantidad de la otra medida (kilos a libras o libras a kilos) en la medida del producto. */
export function convertirPeso(cantidad: number, de: 'LB' | 'KG', a: 'LB' | 'KG'): number {
  if (de === a) return cantidad;
  return de === 'KG' ? cantidad * LIBRAS_POR_KILO : cantidad / LIBRAS_POR_KILO;
}
