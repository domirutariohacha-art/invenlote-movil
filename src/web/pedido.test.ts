import { describe, expect, it } from 'vitest';
import { cambiar, cuantos, limpiar, total, verCantidad } from './pedido';

describe('pedido de la página', () => {
  it('por unidad de 1 en 1 y por peso de media en media', () => {
    let p = cambiar({}, 'arroz', 'UND', 1);
    p = cambiar(p, 'arroz', 'UND', 1);
    p = cambiar(p, 'azucar', 'LB', 1);
    p = cambiar(p, 'azucar', 'LB', 1);
    p = cambiar(p, 'azucar', 'LB', 1);
    expect(p).toEqual({ arroz: 2, azucar: 1.5 });
    expect(cuantos(p)).toBe(2);
    expect(verCantidad(1.5, 'LB')).toBe('1,5 lb');
    expect(verCantidad(2, 'UND')).toBe('2');
  });

  it('bajar a cero lo quita', () => {
    expect(cambiar({ arroz: 1 }, 'arroz', 'UND', -1)).toEqual({});
  });

  it('suma con los precios de la tienda y limpia lo que ya no está', () => {
    const precios: Record<string, number> = { arroz: 2500, azucar: 3000 };
    expect(total({ arroz: 2, azucar: 1.5 }, (id) => precios[id])).toBe(9500);
    expect(limpiar({ arroz: 2, viejo: 1 }, (id) => id in precios)).toEqual({ arroz: 2 });
  });
});
