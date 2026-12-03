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
