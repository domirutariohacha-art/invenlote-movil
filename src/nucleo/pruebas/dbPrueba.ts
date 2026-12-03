// Base en memoria para las pruebas (no se usa en la app).
import Database from 'better-sqlite3';
import { crearDb, type Db } from '../db';

export function dbEnMemoria(): Db {
  const sqlite = new Database(':memory:');
  return crearDb({
    async ejecutar(sql, params = []) {
      if (params.length === 0) sqlite.exec(sql);
      else sqlite.prepare(sql).run(...(params as never[]));
    },
    async consultar<T>(sql: string, params: unknown[] = []) {
      return sqlite.prepare(sql).all(...(params as never[])) as T[];
    },
  });
}
