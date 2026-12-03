import { describe, expect, it } from 'vitest';
import { migrar, TABLAS } from './esquema';
import { dbEnMemoria } from './pruebas/dbPrueba';

describe('esquema local', () => {
  it('migrar crea todas las tablas', async () => {
    const db = dbEnMemoria();
    const v = await migrar(db);
    expect(v).toBeGreaterThan(0);
    const filas = await db.consultar<{ name: string }>("select name from sqlite_master where type='table'");
    const nombres = filas.map((f) => f.name);
    for (const t of TABLAS) expect(nombres).toContain(t);
  });

  it('migrar dos veces no falla y deja la misma versión', async () => {
    const db = dbEnMemoria();
    const a = await migrar(db);
    const b = await migrar(db);
    expect(b).toBe(a);
  });

  it('una transacción que falla no deja nada guardado', async () => {
    const db = dbEnMemoria();
    await migrar(db);
    await expect(db.transaccion(async (tx) => {
      await tx.ejecutar("insert into ajustes(clave, valor) values ('x', '1')");
      throw new Error('falló');
    })).rejects.toThrow('falló');
    expect(await db.consultar('select * from ajustes')).toHaveLength(0);
  });
});
