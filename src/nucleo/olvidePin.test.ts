import { beforeEach, describe, expect, it } from 'vitest';
import { tiendaPrueba, type TiendaPrueba } from './pruebas/tienda';
import { cambiarActivo, entrar, restablecerPin } from './usuarios';
import { guardarAjuste } from './ajustes';

let t: TiendaPrueba;
beforeEach(async () => { t = await tiendaPrueba(); });

describe('¿Olvidó su PIN?', () => {
  it('pone un PIN nuevo sin el viejo y queda para enviar a la nube', async () => {
    await restablecerPin(t.db, t.dueno.id, '4321', '4321');
    expect((await entrar(t.db, t.dueno.usuario, '4321')).id).toBe(t.dueno.id);
    const [f] = await t.db.consultar<{ pendiente: number }>('select pendiente from usuarios where id = ?', [t.dueno.id]);
    expect(f.pendiente).toBe(1);
  });

  it('pide el PIN dos veces y con 4 a 6 números', async () => {
    await expect(restablecerPin(t.db, t.cajera.id, '1234', '1235')).rejects.toThrow('no son iguales');
    await expect(restablecerPin(t.db, t.cajera.id, '12', '12')).rejects.toThrow('4 a 6');
  });

  it('en el celular de la tendera solo con un cajero; no con un usuario desactivado', async () => {
    await cambiarActivo(t.db, t.dueno, t.cajera.id, false);
    await expect(restablecerPin(t.db, t.cajera.id, '5555', '5555')).rejects.toThrow('no está activo');
    await cambiarActivo(t.db, t.dueno, t.cajera.id, true);
    await guardarAjuste(t.db, 'rol_celular', 'CAJERO');
    await expect(restablecerPin(t.db, t.dueno.id, '5555', '5555')).rejects.toThrow('celular de la administradora');
    await restablecerPin(t.db, t.cajera.id, '5555', '5555');
    expect((await entrar(t.db, t.cajera.usuario, '5555')).id).toBe(t.cajera.id);
  });
});
