import { describe, expect, it } from 'vitest';
import { dbEnMemoria } from './pruebas/dbPrueba';
import { migrar } from './esquema';

describe('transacciones', () => {
  it('lo que hace otra tarea mientras hay una transacción abierta no se pierde si la transacción falla', async () => {
    const db = dbEnMemoria();
    await migrar(db);
    let soltar!: () => void;
    const espera = new Promise<void>((r) => (soltar = r));
    const tx = db.transaccion(async (t) => {
      await t.ejecutar("insert into ajustes (clave, valor) values ('a', '1')");
      await espera;
      throw new Error('falló la sincronización');
    });
    const otra = db.ejecutar("insert into ajustes (clave, valor) values ('venta', 'guardada')");
    soltar();
    await expect(tx).rejects.toThrow('falló la sincronización');
    await otra;
    expect((await db.consultar<{ clave: string }>('select clave from ajustes')).map((f) => f.clave)).toEqual(['venta']);
  });
});
