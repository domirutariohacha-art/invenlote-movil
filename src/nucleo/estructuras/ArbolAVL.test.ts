import { describe, expect, it } from 'vitest';
import { ArbolAVL } from './ArbolAVL';

describe('ArbolAVL', () => {
  it('se mantiene balanceado al insertar en orden', () => {
    const a = new ArbolAVL<number>();
    for (let i = 1; i <= 1000; i++) a.insertar(String(i).padStart(4, '0'), i);
    expect(a.tamano()).toBe(1000);
    expect(a.altura()).toBeLessThanOrEqual(11);
  });

  it.each([
    ['simple derecha', ['c', 'b', 'a']],
    ['simple izquierda', ['a', 'b', 'c']],
    ['doble izquierda-derecha', ['c', 'a', 'b']],
    ['doble derecha-izquierda', ['a', 'c', 'b']],
  ])('rotación %s deja la raíz en b', (_n, claves) => {
    const a = new ArbolAVL<string>();
    for (const c of claves) a.insertar(c, c);
    expect(a.raizClave()).toBe('b');
    expect(a.altura()).toBe(2);
  });

  it('busca, guarda repetidos y elimina', () => {
    const a = new ArbolAVL<number>();
    a.insertar('arroz', 1);
    a.insertar('arroz', 2);
    expect(a.buscar('arroz')).toBe(1);
    expect(a.todos('arroz')).toEqual([1, 2]);
    expect(a.eliminar('arroz')).toBe(true);
    expect(a.buscar('arroz')).toBeUndefined();
    expect(a.eliminar('nada')).toBe(false);
  });

  it('busca por prefijo en orden alfabético', () => {
    const a = new ArbolAVL<string>();
    for (const c of ['arveja', 'arroz', 'azucar', 'aceite', 'arepa']) a.insertar(c, c);
    expect(a.conPrefijo('ar')).toEqual(['arepa', 'arroz', 'arveja']);
    expect(a.conPrefijo('ar', 2)).toEqual(['arepa', 'arroz']);
    expect(a.enOrden()).toEqual(['aceite', 'arepa', 'arroz', 'arveja', 'azucar']);
  });
});
