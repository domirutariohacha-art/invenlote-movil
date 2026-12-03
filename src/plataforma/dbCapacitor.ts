// Base SQLite del celular (plugin @capacitor-community/sqlite). En el navegador usa jeep-sqlite.
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { crearDb, type Db } from '../nucleo/db';

export async function abrirDbCapacitor(nombre = 'invenlote'): Promise<Db> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  if (Capacitor.getPlatform() === 'web') {
    const { defineCustomElements } = await import('jeep-sqlite/loader');
    defineCustomElements(window);
    if (!document.querySelector('jeep-sqlite')) document.body.appendChild(document.createElement('jeep-sqlite'));
    await customElements.whenDefined('jeep-sqlite');
    await sqlite.initWebStore();
  }
  const existe = (await sqlite.checkConnectionsConsistency()).result && (await sqlite.isConnection(nombre, false)).result;
  const con = existe
    ? await sqlite.retrieveConnection(nombre, false)
    : await sqlite.createConnection(nombre, false, 'no-encryption', 1, false);
  await con.open();

  const guardarWeb = async () => {
    if (Capacitor.getPlatform() === 'web') await sqlite.saveToStore(nombre);
  };
  return crearDb({
    async ejecutar(sql, params = []) {
      if (params.length === 0) await con.execute(sql, false);
      else await con.run(sql, params as never[], false);
    },
    async consultar<T>(sql: string, params: unknown[] = []) {
      return ((await con.query(sql, params as never[])).values ?? []) as T[];
    },
  }, guardarWeb);
}
