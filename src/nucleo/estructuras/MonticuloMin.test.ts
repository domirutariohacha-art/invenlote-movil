import { describe, expect, it } from 'vitest';
import { MonticuloMin } from './MonticuloMin';

describe('MonticuloMin', () => {
  it('saca siempre el menor', () => {
    const m = new MonticuloMin<number>((a, b) => a - b);
    for (const x of [5, 3, 9, 1, 7, 1, 8]) m.insertar(x);
    const r: number[] = [];
    while (!m.vacio()) r.push(m.sacar()!);
    expect(r).toEqual([1, 1, 3, 5, 7, 8, 9]);
  });
  it('mira el menor sin sacarlo y cuenta', () => {
    const m = new MonticuloMin<{ dia: string }>((a, b) => a.dia.localeCompare(b.dia));
    m.insertar({ dia: '2026-12-20' });
    m.insertar({ dia: '2026-12-05' });
    expect(m.verMenor()?.dia).toBe('2026-12-05');
    expect(m.tamano()).toBe(2);
    expect(new MonticuloMin<number>((a, b) => a - b).sacar()).toBeUndefined();
  });
  it('ordena muchos', () => {
    const xs = Array.from({ length: 500 }, (_, i) => (i * 7919) % 1000);
    expect(MonticuloMin.ordenar(xs, (a, b) => a - b)).toEqual([...xs].sort((a, b) => a - b));
  });
});
