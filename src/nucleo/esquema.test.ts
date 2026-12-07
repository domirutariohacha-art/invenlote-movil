import { describe, expect, it } from 'vitest';
import { migrar, TABLAS, TABLAS_SYNC } from './esquema';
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

describe('migración a la fase 2', () => {
  it('conserva los datos de la v1 y agrega las tablas nuevas', async () => {
    const db = dbEnMemoria();
    await migrar(db, 1);
    await db.ejecutar("insert into categorias (id, creado, cambiado, nombre) values ('c1', 't', 't', 'Granos')");
    const v = await migrar(db);
    expect(v).toBe(10);
    expect(await db.consultar('select nombre from categorias')).toEqual([{ nombre: 'Granos' }]);
    for (const t of ['clientes', 'abonos', 'proveedores', 'compras', 'compra_lineas']) {
      expect(TABLAS_SYNC).toContain(t);
      expect(await db.consultar(`select * from ${t}`)).toEqual([]);
    }
    const cols = (await db.consultar<{ name: string }>('PRAGMA table_info(ventas)')).map((c) => c.name);
    expect(cols).toContain('cliente_id');
  });
});

describe('migración a la tanda 3', () => {
  it('agrega gastos, fijos, presupuestos y pagos', async () => {
    const db = dbEnMemoria();
    expect(await migrar(db)).toBe(10);
    for (const t of ['gasto_categorias', 'gastos', 'gasto_anulaciones', 'gastos_fijos', 'presupuestos', 'pagos']) {
      expect(TABLAS_SYNC).toContain(t);
      expect(await db.consultar(`select * from ${t}`)).toEqual([]);
    }
  });
});
