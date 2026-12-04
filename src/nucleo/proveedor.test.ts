import { describe, expect, it } from 'vitest';
import { MB, avisosSistema, diasSinUso, nivel, porcentaje, tamano, topesRepartidos, type ResumenSistema } from './proveedor';

const AHORA = Date.parse('2026-12-04T12:00:00Z');
const tienda = (o: Partial<ResumenSistema['tiendas'][number]>) => ({ id: 'x', nombre: 'La Florida', creado: '', suspendida: false, motivo: null,
  tope_mb: 40, correo: 'a@b.co', celulares: 2, bytes: 5 * MB, ultimo_uso: '2026-12-04T10:00:00-05:00', ...o });

describe('panel del proveedor', () => {
  it('tamaños y niveles', () => {
    expect(tamano(512_000)).toBe('500 KB');
    expect(tamano(12.4 * MB)).toBe('12 MB');
    expect(tamano(3.25 * MB)).toBe('3,3 MB');
    expect(porcentaje(350 * MB, 500 * MB)).toBe(70);
    expect([nivel(10), nivel(70), nivel(85)]).toEqual(['bien', 'aviso', 'peligro']);
    expect(diasSinUso('2026-11-20T12:00:00Z', AHORA)).toBe(14);
    expect(diasSinUso(null, AHORA)).toBeNull();
  });

  it('avisa la base al 70 % y al 85 %, el tope de cada tienda y las que dejaron de usar la app', () => {
    const r: ResumenSistema = { usado: 100 * MB, limite_mb: 500, max_tiendas: 8, tiendas: [tienda({})] };
    expect(avisosSistema(r, AHORA)).toEqual([]);
    expect(avisosSistema({ ...r, usado: 360 * MB }, AHORA)[0]).toMatch(/^La base va en 72 %/);
    expect(avisosSistema({ ...r, usado: 450 * MB }, AHORA)[0]).toMatch(/archivar lo viejo/);
    expect(avisosSistema({ ...r, tiendas: [tienda({ bytes: 36 * MB })] }, AHORA)).toEqual(['La Florida va en 90 % de su tope (36 MB de 40 MB).']);
    expect(avisosSistema({ ...r, tiendas: [tienda({ ultimo_uso: '2026-11-01T10:00:00Z' })] }, AHORA)).toEqual(['La Florida no usa la app hace 33 días.']);
    expect(avisosSistema({ ...r, tiendas: [tienda({ ultimo_uso: '2026-11-01T10:00:00Z', suspendida: true })] }, AHORA)).toEqual([]);
    expect(avisosSistema({ ...r, max_tiendas: 1 }, AHORA)[0]).toMatch(/es el máximo/);
  });

  it('cuánto suman los topes', () => {
    const r: ResumenSistema = { usado: 0, limite_mb: 500, max_tiendas: 8, tiendas: [tienda({ tope_mb: 40 }), tienda({ id: 'y', tope_mb: 60 })] };
    expect(topesRepartidos(r)).toEqual({ suma: 100, libre: 400 });
  });
});
