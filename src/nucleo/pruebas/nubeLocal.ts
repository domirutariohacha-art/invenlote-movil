// "Nube" de prueba: el esquema real de Supabase en un PostgreSQL local (solo pruebas).
// Si no hay PostgreSQL (por ejemplo en GitHub Actions), las pruebas que lo usan se saltan.
import { execSync } from 'node:child_process';
import pg from 'pg';
import type { Remoto } from '../sincronizar';

const HOST = process.env.PGHOST_PRUEBA ?? '/tmp/pg';
const PORT = Number(process.env.PGPORT_PRUEBA ?? 5433);

export function hayNubeLocal(): boolean {
  try {
    execSync(`psql -h ${HOST} -p ${PORT} -U postgres -d postgres -c "select 1"`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Crea una base nueva con el esquema y devuelve cómo conectarse como cada celular. */
export async function nuevaNube(nombre: string) {
  const psql = `psql -h ${HOST} -p ${PORT} -U postgres -v ON_ERROR_STOP=1 -q`;
  execSync(`${psql} -d postgres -c "drop database if exists ${nombre}" -c "create database ${nombre}"`, { stdio: 'ignore' });
  execSync(`${psql} -d ${nombre} -f supabase/pruebas/simular_supabase.sql -f supabase/001_esquema.sql -f supabase/002_fase2.sql -f supabase/003_tanda3.sql -f supabase/004_tanda3b.sql -f supabase/005_categorias_lotes.sql -f supabase/006_pacas.sql -f supabase/007_panel_proveedor.sql -f supabase/008_soporte.sql`, { stdio: 'ignore' });
  const cliente = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: nombre });
  await cliente.connect();
  // las pruebas crean muchas tiendas de mentira en la misma base
  await cliente.query('update public.ajustes_sistema set max_tiendas = 1000');

  /** Llama una función de la nube como si fuera el celular "uid". */
  async function rpc<T = unknown>(uid: string, sql: string, params: unknown[]): Promise<T[]> {
    await cliente.query('begin');
    try {
      await cliente.query(`insert into auth.users values ($1) on conflict do nothing`, [uid]);
      await cliente.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
      await cliente.query('set local role authenticated');
      const r = await cliente.query(sql, params);
      await cliente.query('commit');
      return r.rows as T[];
    } catch (e) {
      await cliente.query('rollback');
      throw e;
    }
  }

  function remoto(uid: string): Remoto & { rpc: typeof rpc } {
    return {
      rpc,
      async subir(tabla, filas) {
        await rpc(uid, 'select public.subir($1, $2::jsonb)', [tabla, JSON.stringify(filas)]);
      },
      async bajar(tabla, desde, limite) {
        const r = await rpc<{ f: Record<string, unknown> }>(uid, 'select f from public.bajar($1, $2, $3) f', [tabla, desde, limite]);
        return r.map((x) => x.f);
      },
    };
  }

  /** SQL como dueño de la base (para simular cosas raras, como una venta que termina de guardarse tarde). */
  const comoDueno = (sql: string, params: unknown[] = []) => cliente.query(sql, params);

  return { remoto, rpc, comoDueno, cerrar: () => cliente.end() };
}
