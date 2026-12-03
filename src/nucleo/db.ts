// Lo mínimo que el núcleo necesita de una base SQLite. En el celular la da el plugin de Capacitor
// y en las pruebas better-sqlite3; así toda la lógica se prueba sin celular.
export interface Db {
  ejecutar(sql: string, params?: unknown[]): Promise<void>;
  consultar<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /**
   * Todo lo que pase dentro de f se guarda junto o no se guarda nada.
   * Dentro de f se usa SOLO el `db` que recibe f: lo demás espera a que la transacción termine.
   */
  transaccion<T>(f: (db: Db) => Promise<T>): Promise<T>;
}

export interface DbCruda {
  ejecutar(sql: string, params?: unknown[]): Promise<void>;
  consultar<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

/**
 * Pone en fila todo lo que se hace con la base: mientras hay una transacción abierta (por ejemplo,
 * una sincronización), una venta espera su turno en vez de meterse dentro de ella.
 */
export function crearDb(cruda: DbCruda, alGuardar?: () => Promise<void>): Db {
  let fila: Promise<unknown> = Promise.resolve();
  const enFila = <T>(f: () => Promise<T>): Promise<T> => {
    const r = fila.then(f, f);
    fila = r.catch(() => undefined);
    return r;
  };
  // la vista que se usa dentro de una transacción (sin fila; una transacción dentro de otra se une a ella)
  const dentro: Db = {
    ejecutar: (s, p) => cruda.ejecutar(s, p),
    consultar: (s, p) => cruda.consultar(s, p),
    transaccion: (f) => f(dentro),
  };
  return {
    ejecutar: (s, p) => enFila(async () => { await cruda.ejecutar(s, p); await alGuardar?.(); }),
    consultar: (s, p) => enFila(() => cruda.consultar(s, p)),
    transaccion: (f) => enFila(async () => {
      await cruda.ejecutar('BEGIN');
      try {
        const r = await f(dentro);
        await cruda.ejecutar('COMMIT');
        await alGuardar?.();
        return r;
      } catch (e) {
        await cruda.ejecutar('ROLLBACK');
        throw e;
      }
    }),
  };
}
