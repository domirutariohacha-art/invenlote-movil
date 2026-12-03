import { describe, expect, it } from 'vitest';
import { dbEnMemoria } from './pruebas/dbPrueba';
import { migrar } from './esquema';
import { crearTiendaLocal, datosTienda, estadoCelular, olvidarCelular, unirCelular, validarDueno } from './sesion';
import { listarUsuarios } from './usuarios';
import { leerAjuste } from './ajustes';

async function nuevo() {
  const db = dbEnMemoria();
  await migrar(db);
  return db;
}

describe('sesión del celular', () => {
  it('un celular recién instalado está NUEVO', async () => {
    expect(await estadoCelular(await nuevo())).toBe('NUEVO');
  });

  it('crear la tienda deja a la dueña y el celular VINCULADO como administradora', async () => {
    const db = await nuevo();
    const u = await crearTiendaLocal(db, { tiendaId: 't-1', tienda: 'Tienda La Florida' },
      { nombre: 'Temistocle', usuario: 'temis', pin: '1234' });
    expect(u.rol).toBe('ADMIN');
    expect(await estadoCelular(db)).toBe('VINCULADO');
    expect(await datosTienda(db)).toEqual({ tiendaId: 't-1', tienda: 'Tienda La Florida', rol: 'ADMIN' });
    expect((await listarUsuarios(db))[0].usuario).toBe('temis');
  });

  it('unir un celular de tendera no crea usuarios (llegan de la nube)', async () => {
    const db = await nuevo();
    await unirCelular(db, { tiendaId: 't-1', tienda: 'Tienda La Florida', rol: 'CAJERO' });
    expect(await estadoCelular(db)).toBe('VINCULADO');
    expect(await listarUsuarios(db)).toEqual([]);
    expect((await datosTienda(db))?.rol).toBe('CAJERO');
  });

  it('cada celular tiene su propio prefijo para los números de venta', async () => {
    const a = await nuevo();
    const b = await nuevo();
    await unirCelular(a, { tiendaId: 't', tienda: 'x', rol: 'CAJERO' });
    await unirCelular(b, { tiendaId: 't', tienda: 'x', rol: 'CAJERO' });
    const ca = await leerAjuste(a, 'celular');
    expect(ca).toMatch(/^[A-Z0-9]{4}$/);
    expect(ca).not.toBe(await leerAjuste(b, 'celular'));
  });

  it('olvidar el celular borra todo lo local', async () => {
    const db = await nuevo();
    await crearTiendaLocal(db, { tiendaId: 't-1', tienda: 'X' }, { nombre: 'A', usuario: 'aaa', pin: '1234' });
    await olvidarCelular(db);
    expect(await estadoCelular(db)).toBe('NUEVO');
    expect(await listarUsuarios(db)).toEqual([]);
  });
});

describe('crear la tienda sin quedar por fuera', () => {
  it('si el usuario no sirve, el celular sigue NUEVO para intentar de nuevo', async () => {
    const db = await nuevo();
    await expect(crearTiendaLocal(db, { tiendaId: 't-1', tienda: 'X' }, { nombre: 'Ana María', usuario: 'Ana María', pin: '1234' }))
      .rejects.toThrow('El usuario debe tener de 3 a 20 letras o números, sin espacios');
    expect(await estadoCelular(db)).toBe('NUEVO');
  });
  it('validarDueno avisa antes de ir a la nube', () => {
    expect(() => validarDueno({ nombre: 'A', usuario: 'a b', pin: '1234' })).toThrow('sin espacios');
    expect(() => validarDueno({ nombre: 'A', usuario: 'abc', pin: '12' })).toThrow('El PIN debe tener 4 a 6 números');
    expect(() => validarDueno({ nombre: ' ', usuario: 'abc', pin: '1234' })).toThrow('Escriba su nombre');
  });
});
