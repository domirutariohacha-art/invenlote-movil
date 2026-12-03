import { describe, expect, it } from 'vitest';
import { Catalogo } from './catalogo';
import type { Producto } from './productos';

const p = (id: string, nombre: string, codigo: string | null = null): Producto => ({
  id, nombre, codigo, categoriaId: null, unidad: 'UND', precioVenta: 1000, costo: null, stockMinimo: 0, activo: true, foto: null,
});

describe('Catalogo', () => {
  const cat = new Catalogo([p('1', 'Azúcar Manuelita 500 g', '7702001001001'), p('2', 'Arroz Diana 500 g'), p('3', 'Aceite Gourmet 1 L')]);

  it('busca sin tildes ni mayúsculas', () => {
    expect(cat.buscar('azucar').map((x) => x.id)).toEqual(['1']);
  });
  it('busca por el comienzo de cualquier palabra', () => {
    expect(cat.buscar('manu').map((x) => x.id)).toEqual(['1']);
    expect(cat.buscar('500').map((x) => x.id).sort()).toEqual(['1', '2']);
  });
  it('todas las palabras deben coincidir', () => {
    expect(cat.buscar('arroz diana').map((x) => x.id)).toEqual(['2']);
    expect(cat.buscar('arroz gourmet')).toEqual([]);
  });
  it('encuentra por código de barras', () => {
    expect(cat.porCodigo('7702001001001')?.id).toBe('1');
    expect(cat.porCodigo('000')).toBeUndefined();
  });
  it('se actualiza al cambiar o quitar un producto', () => {
    const c = new Catalogo([p('1', 'Panela')]);
    c.poner(p('1', 'Panela redonda', '123'));
    expect(c.buscar('redonda').map((x) => x.id)).toEqual(['1']);
    expect(c.buscar('panela')).toHaveLength(1);
    c.quitar('1');
    expect(c.buscar('panela')).toEqual([]);
    expect(c.porCodigo('123')).toBeUndefined();
  });
});
