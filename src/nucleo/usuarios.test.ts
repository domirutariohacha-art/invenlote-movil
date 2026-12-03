import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from './db';
import { migrar } from './esquema';
import { dbEnMemoria } from './pruebas/dbPrueba';
import { Permiso, puede, textoPermiso } from './permisos';
import { cambiarActivo, cambiarPermisos, cambiarPin, crearUsuario, entrar, idDueno, type Usuario } from './usuarios';

let db: Db;
let dueno: Usuario, admin2: Usuario, cajera: Usuario;

beforeEach(async () => {
  db = dbEnMemoria();
  await migrar(db);
  dueno = await crearUsuario(db, null, { nombre: 'Temistocle', usuario: 'temis', rol: 'ADMIN', pin: '1111' });
  admin2 = await crearUsuario(db, dueno, { nombre: 'Luis', usuario: 'luis', rol: 'ADMIN', pin: '2222' });
  cajera = await crearUsuario(db, dueno, { nombre: 'Ana', usuario: 'ana', rol: 'CAJERO', pin: '3333' });
});

describe('permisos', () => {
  it('el administrador puede todo y el cajero solo lo que se le da', async () => {
    expect(puede(dueno, Permiso.VER_COSTOS)).toBe(true);
    expect(puede(cajera, Permiso.VER_INVENTARIO)).toBe(true);
    expect(puede(cajera, Permiso.VER_COSTOS)).toBe(false);
    expect(puede(cajera, Permiso.ADMIN_USUARIOS)).toBe(false);
    const c = await cambiarPermisos(db, dueno, cajera.id, [Permiso.VER_COSTOS, Permiso.ADMIN_USUARIOS]);
    expect(puede(c, Permiso.VER_COSTOS)).toBe(true);
    expect(puede(c, Permiso.ADMIN_USUARIOS)).toBe(false);
  });
  it('las casillas dicen lo mismo que en DomiRuta', () => {
    expect(textoPermiso(Permiso.VER_COSTOS)).toBe('Ver costos y ganancias');
    expect(textoPermiso(Permiso.ADMIN_USUARIOS)).toBeNull();
  });
});

describe('el dueño', () => {
  it('es el primer administrador', async () => {
    expect(await idDueno(db)).toBe(dueno.id);
  });
  it('otro administrador no lo puede desactivar ni cambiarle el PIN', async () => {
    await expect(cambiarActivo(db, admin2, dueno.id, false)).rejects.toThrow('Es la cuenta del dueño: solo él la puede cambiar');
    await expect(cambiarPin(db, admin2, dueno.id, '9999')).rejects.toThrow('Es la cuenta del dueño');
  });
  it('nadie se desactiva a sí mismo', async () => {
    await expect(cambiarActivo(db, dueno, dueno.id, false)).rejects.toThrow('No puede desactivar su propio usuario');
  });
  it('un administrador maneja cajeros, pero solo el dueño maneja administradores', async () => {
    await cambiarActivo(db, admin2, cajera.id, false);
    const otro = await crearUsuario(db, dueno, { nombre: 'Rosa', usuario: 'rosa', rol: 'ADMIN', pin: '4444' });
    await expect(cambiarActivo(db, admin2, otro.id, false)).rejects.toThrow(
      'Solo el dueño puede cambiar la contraseña o desactivar a otro administrador');
    await cambiarActivo(db, dueno, otro.id, false);
  });
  it('un cajero no cambia otras cuentas pero sí su propio PIN', async () => {
    await expect(cambiarPin(db, cajera, admin2.id, '5555')).rejects.toThrow('Solo un administrador puede cambiar otras cuentas');
    await cambiarPin(db, cajera, cajera.id, '5555');
    expect((await entrar(db, 'ana', '5555')).id).toBe(cajera.id);
  });
  it('solo un administrador crea usuarios', async () => {
    await expect(crearUsuario(db, cajera, { nombre: 'X', usuario: 'x', rol: 'CAJERO', pin: '1234' }))
      .rejects.toThrow('No tiene permiso para manejar usuarios');
  });
  it('no deja usuarios repetidos', async () => {
    await expect(crearUsuario(db, dueno, { nombre: 'Ana 2', usuario: 'ANA', rol: 'CAJERO', pin: '1234' }))
      .rejects.toThrow('Ya existe el usuario «ana»');
  });
});

describe('entrar', () => {
  it('con PIN correcto entra y con PIN malo no', async () => {
    expect((await entrar(db, 'ana', '3333')).nombre).toBe('Ana');
    await expect(entrar(db, 'ana', '0000')).rejects.toThrow('Usuario o PIN incorrecto');
  });
  it('un usuario inactivo no entra', async () => {
    await cambiarActivo(db, dueno, cajera.id, false);
    await expect(entrar(db, 'ana', '3333')).rejects.toThrow('Usuario o PIN incorrecto');
  });
  it('cambiar algo deja el usuario pendiente de enviar', async () => {
    await db.ejecutar('update usuarios set pendiente = 0');
    await cambiarPermisos(db, dueno, cajera.id, [Permiso.VER_CARTERA]);
    const [f] = await db.consultar<{ pendiente: number }>('select pendiente from usuarios where id = ?', [cajera.id]);
    expect(f.pendiente).toBe(1);
  });
});
