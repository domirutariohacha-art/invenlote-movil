import { describe, expect, it } from 'vitest';
import { migrar, TABLAS_SYNC } from './esquema';
import { dbEnMemoria } from './pruebas/dbPrueba';
import { buscarEnCatalogoLocal, cuantosEnCatalogoLocal, cursorCatalogo, guardarEnCatalogoLocal, listarCatalogoLocal } from './catalogoLocal';

const fila = (codigo: string, nombre: string, actualizado: string, extra = {}) =>
  ({ codigo, nombre, foto: null, categoria: 'Granos', unidad: 'UND', paca: null, codigo_paca: null, actualizado, ...extra });

describe('catálogo común en el celular', () => {
  it('guarda, busca por código o paquete, lista sin tildes y sabe hasta dónde bajó', async () => {
    const db = dbEnMemoria();
    await migrar(db);
    expect(TABLAS_SYNC).not.toContain('catalogo_comun'); // solo se baja, nunca se sube
    expect(await cursorCatalogo(db)).toEqual({ desde: null, codigo: '' });
    await guardarEnCatalogoLocal(db, [
      fila('7702032120345', 'Café Sello Rojo 250 g', '2026-12-08T10:00:00+00:00', { foto: 'data:cafe' }),
      fila('7702127108029', 'Azúcar Riopaila 1 Kg', '2026-12-08T11:00:00+00:00', { paca: 25, codigo_paca: '17702127108026' }),
    ]);
    expect(await cuantosEnCatalogoLocal(db)).toBe(2);
    expect((await buscarEnCatalogoLocal(db, '7702 0321 20345'))?.foto).toBe('data:cafe');
    const paca = await buscarEnCatalogoLocal(db, '17702127108026');
    expect([paca?.nombre, paca?.es_paca]).toEqual(['Azúcar Riopaila 1 Kg', true]);
    expect(await buscarEnCatalogoLocal(db, '123')).toBeNull();
    expect((await listarCatalogoLocal(db, 'azucar')).map((k) => k.codigo)).toEqual(['7702127108029']);
    expect((await listarCatalogoLocal(db, 'granos')).length).toBe(2);
    expect((await listarCatalogoLocal(db, '', 1, 1)).length).toBe(1);
    expect(await cursorCatalogo(db)).toEqual({ desde: '2026-12-08T11:00:00+00:00', codigo: '7702127108029' });
    // un cambio en la nube (le pusieron foto) llega y reemplaza
    await guardarEnCatalogoLocal(db, [fila('7702127108029', 'Azúcar Riopaila 1 Kg', '2026-12-09T08:00:00+00:00', { foto: 'data:azucar' })]);
    expect((await buscarEnCatalogoLocal(db, '7702127108029'))?.foto).toBe('data:azucar');
    expect(await cuantosEnCatalogoLocal(db)).toBe(2);
  });
});
