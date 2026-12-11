import { describe, expect, it } from 'vitest';
import { cambiar, cuantos, guardarEnHistorial, limpiar, repetir, terminado, total, verCantidad, type PedidoGuardado } from './pedido';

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

describe('mis pedidos', () => {
  const p = (id: string, numero: number): PedidoGuardado => ({ id, numero, total: 1000, fecha: '2026-12-11', estado: 'NUEVO', lineas: { arroz: 1 } });
  it('guarda los últimos 10, el nuevo de primero y sin repetir', () => {
    let l: PedidoGuardado[] = [];
    for (let i = 1; i <= 12; i++) l = guardarEnHistorial(l, p(`x${i}`, i));
    expect(l).toHaveLength(10);
    expect(l[0].numero).toBe(12);
    expect(guardarEnHistorial(l, { ...p('x12', 12), estado: 'LISTO' })).toHaveLength(10);
  });

  it('pedir lo mismo otra vez suma y deja por fuera lo agotado', () => {
    const r = repetir({ arroz: 1 }, { arroz: 2, azucar: 1.5, frijol: 1 }, (id) => id !== 'frijol');
    expect(r.pedido).toEqual({ arroz: 3, azucar: 1.5 });
    expect(r.faltan).toBe(1);
    expect(terminado('ENTREGADO')).toBe(true);
    expect(terminado('LISTO')).toBe(false);
  });
});
