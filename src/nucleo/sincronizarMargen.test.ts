import { describe, expect, it } from 'vitest';
import { tiendaPrueba } from './pruebas/tienda';
import { guardarCategoria } from './productos';
import { bajarTodo, RATO_MARGEN, type Remoto } from './sincronizar';

describe('al bajar no se repite lo mismo cada vez', () => {
  it('el margen hacia atrás solo se usa un rato después de que llegó algo nuevo', async () => {
    const otro = await tiendaPrueba();
    await guardarCategoria(otro.db, otro.dueno, { nombre: 'Granos' });
    const filas = (await otro.db.consultar<Record<string, unknown>>('select * from categorias')).map((f, i) => ({ ...f, version: 1000 + i }));
    const pedidos: number[] = [];
    const remoto: Remoto = {
      async subir() {},
      async bajar(tabla, desde) {
        if (tabla !== 'categorias') return [];
        pedidos.push(desde);
        return filas.filter((f) => Number(f.version) > desde);
      },
    };
    const t = await tiendaPrueba();
    const t0 = Date.now();
    expect(await bajarTodo(t.db, remoto, undefined, t0)).toBe(1);
    expect(await bajarTodo(t.db, remoto, undefined, t0 + 60_000)).toBe(1); // al ratico: se vuelve a mirar hacia atrás
    expect(await bajarTodo(t.db, remoto, undefined, t0 + RATO_MARGEN + 1)).toBe(0); // después: solo lo nuevo
    expect(pedidos.at(-1)).toBe(1000);
    expect((await t.db.consultar('select nombre from categorias')).length).toBe(1);
  });
});
