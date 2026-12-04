import { describe, expect, it } from 'vitest';
import { cajaDelObjeto, cuadradoCentrado, mascaraPorDiferencia, sobreBlanco, suavizar } from './fondo';

/** Foto de prueba: fondo gris (120) y un «producto» rojo en el rectángulo dado. */
function foto(ancho: number, alto: number, caja: { x: number; y: number; a: number; b: number }) {
  const px = new Uint8ClampedArray(ancho * alto * 4);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const i = (y * ancho + x) * 4;
    const dentro = x >= caja.x && x < caja.x + caja.a && y >= caja.y && y < caja.y + caja.b;
    px.set(dentro ? [200, 30, 30, 255] : [120, 120, 120, 255], i);
  }
  return px;
}
/** Lo que devuelve la herramienta de Google: el producto pintado de magenta a media transparencia. */
function marcada(px: Uint8ClampedArray, ancho: number, caja: { x: number; y: number; a: number; b: number }) {
  const r = new Uint8ClampedArray(px);
  for (let y = caja.y; y < caja.y + caja.b; y++) for (let x = caja.x; x < caja.x + caja.a; x++) {
    const i = (y * ancho + x) * 4;
    r[i] = Math.round((px[i] + 255) / 2); r[i + 1] = Math.round(px[i + 1] / 2); r[i + 2] = Math.round((px[i + 2] + 255) / 2);
  }
  return r;
}

describe('quitar el fondo', () => {
  const W = 40, H = 30, prod = { x: 10, y: 5, a: 12, b: 20 };
  const antes = foto(W, H, prod);
  const despues = marcada(antes, W, prod);

  it('la máscara sale de lo que cambió; un punto suelto no cuenta', () => {
    const ruido = new Uint8ClampedArray(despues); ruido.set([0, 0, 0, 255], (2 * W + 35) * 4); // un píxel suelto en el fondo
    const m = mascaraPorDiferencia(antes, ruido, W, H);
    expect(m[(10 * W + 15)]).toBe(1);
    expect(m[(2 * W + 35)]).toBe(0);
    expect(cajaDelObjeto(m, W, H)).toEqual({ x: 10, y: 5, ancho: 12, alto: 20 });
  });

  it('sin producto (o casi nada) no hay recorte', () => {
    expect(cajaDelObjeto(mascaraPorDiferencia(antes, antes, W, H), W, H)).toBeNull();
  });

  it('el producto queda centrado en un cuadrado con aire', () => {
    expect(cuadradoCentrado({ x: 10, y: 5, ancho: 12, alto: 20 }, 0.1)).toEqual({ x: 4, y: 3, ancho: 25, alto: 25 });
  });

  it('el fondo queda blanco y el producto con su color', () => {
    const m = mascaraPorDiferencia(antes, despues, W, H);
    const blanco = sobreBlanco(antes, suavizar(m, W, H));
    expect([...blanco.slice(0, 4)]).toEqual([255, 255, 255, 255]); // esquina: fondo
    const i = (15 * W + 16) * 4; // centro del producto
    expect([...blanco.slice(i, i + 4)]).toEqual([200, 30, 30, 255]);
  });
});

describe('la herramienta se reintenta sola', () => {
  it('cada vez espera más: 1, 5, 15, 30 minutos y luego cada hora', async () => {
    const { esperaReintento } = await import('./fondo');
    expect([1, 2, 3, 4, 5, 9].map((n) => esperaReintento(n) / 60_000)).toEqual([1, 5, 15, 30, 60, 60]);
  });
});
