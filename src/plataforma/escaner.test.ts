import { describe, expect, it } from 'vitest';
import { esquinasEnPantalla } from './escaner';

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
