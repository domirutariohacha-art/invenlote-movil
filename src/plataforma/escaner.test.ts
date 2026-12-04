import { describe, expect, it } from 'vitest';
import { esquinasEnPantalla, recuadroDe } from './escaner';

describe('esquinas del código en la pantalla', () => {
  it('pasa los píxeles del celular a píxeles de la página', () => {
    expect(esquinasEnPantalla([[300, 600], [900, 600], [900, 780], [300, 780]], 3))
      .toEqual([[100, 200], [300, 200], [300, 260], [100, 260]]);
  });
  it('sin las cuatro esquinas no hay recuadro', () => {
    expect(esquinasEnPantalla(undefined, 2)).toBeNull();
    expect(esquinasEnPantalla([[1, 2], [3, 4]], 2)).toBeNull();
    expect(esquinasEnPantalla([[1, 2], [3, 4], [5, 6], [7, 8]], 0)).toBeNull();
  });
});

describe('recuadro que encierra el código', () => {
  it('acostado: sin giro', () => {
    expect(recuadroDe([[100, 200], [300, 200], [300, 260], [100, 260]])).toEqual({ x: 200, y: 230, ancho: 200, alto: 60, giro: 0 });
  });
  it('parado (girado 90°): queda alto y delgado, sin dar la vuelta', () => {
    const r = recuadroDe([[230, 100], [230, 300], [170, 300], [170, 100]]);
    expect(r).toMatchObject({ x: 200, y: 200, ancho: 60, alto: 200 });
    expect(Math.abs(r.giro)).toBeLessThanOrEqual(45);
  });
  it('de cabeza da el mismo recuadro', () => {
    expect(recuadroDe([[300, 260], [100, 260], [100, 200], [300, 200]])).toMatchObject({ x: 200, y: 230, ancho: 200, alto: 60 });
  });
  it('inclinado 30°', () => {
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    const r = recuadroDe([[0, 0], [100 * c, 100 * s], [100 * c - 40 * s, 100 * s + 40 * c], [-40 * s, 40 * c]]);
    expect(r.giro).toBe(30);
    expect(r.ancho).toBeCloseTo(100);
    expect(r.alto).toBeCloseTo(40);
  });
});
