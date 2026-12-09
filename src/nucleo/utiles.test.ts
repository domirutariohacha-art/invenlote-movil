import { describe, expect, it } from 'vitest';
import { leerPesos, pesos } from './pesos';
import { granelPorCantidad, granelPorValor, leerCantidad, convertirPeso } from './granel';
import { nuevoId } from './ids';
import { hashPin, revisarPin } from './pin';

describe('pesos', () => {
  it('escribe con puntos de mil', () => {
    expect(pesos(12500)).toBe('$ 12.500');
    expect(pesos(0)).toBe('$ 0');
    expect(pesos(-1000)).toBe('-$ 1.000');
  });
  it('lee lo que escribe la gente', () => {
    expect(leerPesos('$ 12.500')).toBe(12500);
    expect(leerPesos('2.000')).toBe(2000);
    expect(leerPesos('')).toBe(0);
  });
});

describe('granel', () => {
  it('granel por valor cobra exacto', () => {
    expect(granelPorValor(2000, 3000)).toEqual({ cantidad: 0.667, total: 2000 });
  });
  it('granel por cantidad redondea al peso', () => {
    expect(granelPorCantidad(1.5, 3000).total).toBe(4500);
    expect(granelPorCantidad(0.333, 3000).total).toBe(999);
  });
  it('no deja valores en cero', () => {
    expect(() => granelPorValor(0, 3000)).toThrow('Escriba un valor mayor que cero');
  });
});

describe('ids', () => {
  it('son UUID v4 distintos', () => {
    const a = nuevoId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(nuevoId()).not.toBe(a);
  });
});

describe('PIN', () => {
  it('reconoce el PIN correcto y rechaza otro', async () => {
    const h = await hashPin('1234');
    expect(h.startsWith('pbkdf2$100000$')).toBe(true);
    expect(await revisarPin('1234', h)).toBe(true);
    expect(await revisarPin('1235', h)).toBe(false);
  });
  it('pide de 4 a 6 números', async () => {
    await expect(hashPin('12')).rejects.toThrow('El PIN debe tener 4 a 6 números');
    await expect(hashPin('12a4')).rejects.toThrow('El PIN debe tener 4 a 6 números');
  });
});

describe('cantidades a granel', () => {
  it('entiende decimales y fracciones', () => {
    expect(leerCantidad('1,5')).toBe(1.5);
    expect(leerCantidad('0.25')).toBe(0.25);
    expect(leerCantidad('1/2')).toBe(0.5);
    expect(leerCantidad('1 1/2')).toBe(1.5);
    expect(leerCantidad('½')).toBe(0.5);
    expect(leerCantidad('2¼')).toBe(2.25);
    expect(leerCantidad('3/4')).toBe(0.75);
    expect(leerCantidad('media')).toBeNaN();
    expect(leerCantidad('1/0')).toBeNaN();
    expect(leerCantidad('')).toBeNaN();
  });
  it('un kilo son dos libras (libra de 500 g)', () => {
    expect(convertirPeso(2.5, 'KG', 'LB')).toBe(5);
    expect(convertirPeso(3, 'LB', 'KG')).toBe(1.5);
    expect(convertirPeso(4, 'LB', 'LB')).toBe(4);
  });
});

describe('campo de plata', () => {
  it('muestra la plata con puntos y queda vacío si se borra todo o no hay nada', async () => {
    const { verPesos } = await import('./pesos');
    expect(verPesos('2000')).toBe('$ 2.000');
    expect(verPesos('$ ')).toBe('');
    expect(verPesos(undefined)).toBe('');
    expect(verPesos(null)).toBe('');
  });
});
