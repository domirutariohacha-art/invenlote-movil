// Quitar el fondo de la foto de un producto: el cálculo con los píxeles (sin depender del celular, para poder probarlo).
//
// La herramienta de Google (ML Kit, por el complemento @capacitor-mlkit/subject-segmentation 8.2.2) no devuelve el
// producto recortado: devuelve la misma foto con el producto pintado encima de magenta a media transparencia y el fondo
// sin tocar. Por eso la máscara sale de comparar la foto que se le dio (en PNG, sin pérdida) con la que devuelve:
// donde cambió, hay producto. Si se actualiza ese complemento hay que revisar que siga igual.

export interface Caja { x: number; y: number; ancho: number; alto: number }

/** 1 donde hay producto, 0 donde hay fondo. `antes` y `despues` son RGBA del mismo tamaño. */
export function mascaraPorDiferencia(antes: Uint8ClampedArray, despues: Uint8ClampedArray, ancho: number, alto: number): Uint8Array {
  const m = new Uint8Array(ancho * alto);
  for (let i = 0, p = 0; p < m.length; p++, i += 4) {
    const d = Math.abs(antes[i] - despues[i]) + Math.abs(antes[i + 1] - despues[i + 1]) + Math.abs(antes[i + 2] - despues[i + 2]);
    m[p] = d > 6 ? 1 : 0;
  }
  return limpiar(m, ancho, alto);
}

/** Quita puntos sueltos (menos de 3 vecinos con producto) y tapa huequitos (más de 5 vecinos con producto). */
function limpiar(m: Uint8Array, ancho: number, alto: number): Uint8Array {
  const r = new Uint8Array(m.length);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < ancho && yy < alto) n += m[yy * ancho + xx];
      }
      const p = y * ancho + x;
      r[p] = m[p] ? (n >= 3 ? 1 : 0) : (n > 5 ? 1 : 0);
    }
  }
  return r;
}

/** Bordes suaves: cada punto es el promedio de su vecindad (0 a 1), para que el recorte no se vea serruchado. */
export function suavizar(m: Uint8Array, ancho: number, alto: number, radio = 1): Float32Array {
  const a = new Float32Array(m.length);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      let s = 0, n = 0;
      for (let dy = -radio; dy <= radio; dy++) for (let dx = -radio; dx <= radio; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < ancho && yy < alto) { s += m[yy * ancho + xx]; n++; }
      }
      a[y * ancho + x] = s / n;
    }
  }
  return a;
}

/** El rectángulo que encierra el producto, o null si casi no hay producto (menos del 1 % de la foto). */
export function cajaDelObjeto(m: Uint8Array, ancho: number, alto: number): Caja | null {
  let x0 = ancho, y0 = alto, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    if (!m[y * ancho + x]) continue;
    n++;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (n < m.length * 0.01) return null;
  return { x: x0, y: y0, ancho: x1 - x0 + 1, alto: y1 - y0 + 1 };
}

/** El cuadrado donde va el producto centrado, con aire alrededor (`aire` = fracción del lado). Puede salirse de la foto. */
export function cuadradoCentrado(c: Caja, aire = 0.1): Caja {
  const lado = Math.ceil(Math.max(c.ancho, c.alto) / (1 - 2 * aire));
  return { x: Math.round(c.x + c.ancho / 2 - lado / 2), y: Math.round(c.y + c.alto / 2 - lado / 2), ancho: lado, alto: lado };
}

/** El producto sobre blanco: cada píxel = alfa · color + (1 − alfa) · blanco. Devuelve RGBA nuevo. */
export function sobreBlanco(rgba: Uint8ClampedArray, alfa: Float32Array): Uint8ClampedArray {
  const r = new Uint8ClampedArray(rgba.length);
  for (let i = 0, p = 0; p < alfa.length; p++, i += 4) {
    const a = alfa[p];
    r[i] = Math.round(rgba[i] * a + 255 * (1 - a));
    r[i + 1] = Math.round(rgba[i + 1] * a + 255 * (1 - a));
    r[i + 2] = Math.round(rgba[i + 2] * a + 255 * (1 - a));
    r[i + 3] = 255;
  }
  return r;
}

/**
 * Cuánto esperar antes de volver a intentar descargar la herramienta después de `fallos` intentos fallidos:
 * 1 min, 5 min, 15 min, 30 min y después cada hora. Así se reintenta sola sin gastar batería ni datos.
 */
export function esperaReintento(fallos: number): number {
  const minutos = [1, 5, 15, 30][fallos - 1] ?? 60;
  return minutos * 60_000;
}
