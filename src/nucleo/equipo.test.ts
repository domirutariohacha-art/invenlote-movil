import { describe, expect, it } from 'vitest';
import { dbEnMemoria } from './pruebas/dbPrueba';
import { migrar } from './esquema';
import { unirCelular, recordarSesion } from './sesion';
import { cosasSinEnviar, entroConCuenta, esPrestado, marcarConCuenta, marcarPrestado, MINUTOS_PRESTADO, prestadoVencido } from './equipo';

async function unido() {
  const db = dbEnMemoria();
  await migrar(db);
  await unirCelular(db, { tiendaId: 't-1', tienda: 'La Florida', rol: 'ADMIN' });
  return db;
}
const MIN = 60_000;

describe('equipo prestado', () => {
  it('un equipo normal no es prestado y nunca vence', async () => {
    const db = await unido();
    expect(await esPrestado(db)).toBe(false);
    expect(await prestadoVencido(db, Date.now() + 999 * 60 * MIN)).toBe(false);
  });

  it('recién marcado no vence aunque nadie haya entrado con PIN', async () => {
    const db = await unido();
    const t0 = 1_000_000_000_000;
    await marcarPrestado(db, t0);
    expect(await esPrestado(db)).toBe(true);
    expect(await prestadoVencido(db, t0 + 5 * MIN)).toBe(false);
    expect(await prestadoVencido(db, t0 + (MINUTOS_PRESTADO + 1) * MIN)).toBe(true);
  });

  it('cuenta desde la última vez que se usó', async () => {
    const db = await unido();
    const t0 = 1_000_000_000_000;
    await marcarPrestado(db, t0);
    await recordarSesion(db, 'u-1', t0 + 50 * MIN);
    expect(await prestadoVencido(db, t0 + (50 + MINUTOS_PRESTADO - 1) * MIN)).toBe(false);
    expect(await prestadoVencido(db, t0 + (50 + MINUTOS_PRESTADO + 1) * MIN)).toBe(true);
  });

  it('recuerda si entró con su cuenta (correo o Google)', async () => {
    const db = await unido();
    expect(await entroConCuenta(db)).toBe(false);
    await marcarConCuenta(db);
    expect(await entroConCuenta(db)).toBe(true);
  });

  it('cuenta lo que falta por enviar en todas las tablas', async () => {
    const db = await unido();
    expect(await cosasSinEnviar(db)).toBe(0);
    await db.ejecutar(`insert into categorias (id, nombre, creado, cambiado) values ('c1', 'Granos', 'x', 'x')`);
    expect(await cosasSinEnviar(db)).toBe(1);
    await db.ejecutar(`update categorias set pendiente = 0`);
    expect(await cosasSinEnviar(db)).toBe(0);
  });
});
