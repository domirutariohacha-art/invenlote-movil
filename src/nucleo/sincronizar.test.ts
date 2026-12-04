import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hayNubeLocal, nuevaNube } from './pruebas/nubeLocal';
import { dbEnMemoria } from './pruebas/dbPrueba';
import { migrar } from './esquema';
import { guardarAjuste } from './ajustes';
import { crearUsuario, buscarUsuario, type Usuario } from './usuarios';
import { agregarMovimiento, buscarProducto, guardarProducto, listarProductos, stockDe } from './productos';
import { cambiarPermisos } from './usuarios';
import { Permiso } from './permisos';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abonar, guardarCliente, saldoCliente } from './clientes';
import { abrirTurno } from './turnos';
import { bajarTodo, pendientes, sincronizar, ultimaSincronizacion, type Remoto } from './sincronizar';
import type { Db } from './db';
import { guardarCategoriaGasto, listarGastos, registrarGasto } from './gastos';
import { cuentasPorPagar } from './cartera';


describe.skipIf(!hayNubeLocal())('sincronizar con la nube', () => {
  let nube: Awaited<ReturnType<typeof nuevaNube>>;
  let dbA: Db, dbT: Db; // celular de la administradora y de la tendera
  let remA: Remoto, remT: Remoto;
  let duena: Usuario;
  let n = 0;

  beforeAll(async () => { nube = await nuevaNube('invenlote_sync'); });
  afterAll(async () => { await nube.cerrar(); });

  beforeEach(async () => {
    n++;
    const ua = `00000000-0000-0000-0000-0000000a${String(n).padStart(4, '0')}`; // un celular distinto en cada prueba
    const ut = `00000000-0000-0000-0000-0000000b${String(n).padStart(4, '0')}`;
    remA = nube.remoto(ua);
    remT = nube.remoto(ut);
    // la administradora crea la tienda y su usuario
    const [{ t }] = await nube.rpc<{ t: string }>(ua, 'select public.crear_tienda($1) t', ['Tienda ' + n]);
    dbA = dbEnMemoria();
    await migrar(dbA);
    await guardarAjuste(dbA, 'tienda_id', t);
    duena = await crearUsuario(dbA, null, { nombre: 'Dueña', usuario: 'duena', rol: 'ADMIN', pin: '1111' });
    await crearUsuario(dbA, duena, { nombre: 'Ana', usuario: 'ana', rol: 'CAJERO', pin: '3333' });
    // vincula el celular de la tendera
    const [{ c }] = await nube.rpc<{ c: string }>(ua, 'select public.generar_codigo($1) c', ['CAJERO']);
    await nube.rpc(ut, 'select public.vincular_celular($1, $2)', [c, 'Celular de Ana']);
    dbT = dbEnMemoria();
    await migrar(dbT);
    await guardarAjuste(dbT, 'tienda_id', t);
    await guardarAjuste(dbT, 'celular', 'C2');
  });

  const tenderaEn = async (db: Db) => {
    const [{ id }] = await db.consultar<{ id: string }>("select id from usuarios where usuario = 'ana'");
    return buscarUsuario(db, id);
  };

  it('lo de la administradora llega al celular de la tendera', async () => {
    await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    const r = await sincronizar(dbA, remA);
    expect(r.subidas).toBeGreaterThan(0);
    expect(await pendientes(dbA)).toBe(0);
    await sincronizar(dbT, remT);
    const ana = await tenderaEn(dbT);
    const [p] = await listarProductos(dbT, ana);
    expect(p.nombre).toBe('Arroz');
    expect(p.stock).toBe(10);
    expect(await ultimaSincronizacion(dbT)).not.toBeNull();
  });

  it('el celular de la tendera no recibe el costo', async () => {
    await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    const [f] = await dbT.consultar<{ costo: number | null }>('select costo from productos');
    expect(f.costo).toBeNull();
  });

  it('subir dos veces la misma venta deja una sola', async () => {
    await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    const ana = await tenderaEn(dbT);
    const turno = await abrirTurno(dbT, ana, 0);
    const [p] = await listarProductos(dbT, ana);
    const c = new Carrito();
    c.agregar(p, 2);
    await cobrar(dbT, ana, turno.id, c, [{ medio: 'EFECTIVO', valor: 5000 }]);
    // la red se cae justo después de subir: el celular cree que no se envió
    let caer = true;
    const conCaida: Remoto = {
      subir: async (t, f) => { await remT.subir(t, f); if (caer && t === 'ventas') { caer = false; throw new Error('sin señal'); } },
      bajar: remT.bajar,
    };
    await expect(sincronizar(dbT, conCaida)).rejects.toThrow('sin señal');
    expect(await pendientes(dbT)).toBeGreaterThan(0);
    await sincronizar(dbT, remT);
    expect(await pendientes(dbT)).toBe(0);
    await sincronizar(dbA, remA);
    const ventas = await dbA.consultar('select * from ventas');
    expect(ventas).toHaveLength(1);
    expect(await stockDe(dbA, p.id)).toBe(8);
  });

  it('sin señal no se pierde nada', async () => {
    await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500 }, 10);
    const sinRed: Remoto = { subir: async () => { throw new Error('sin señal'); }, bajar: async () => { throw new Error('sin señal'); } };
    await expect(sincronizar(dbA, sinRed)).rejects.toThrow('sin señal');
    expect(await pendientes(dbA)).toBeGreaterThan(0);
    await sincronizar(dbA, remA);
    expect(await pendientes(dbA)).toBe(0);
  });

  it('stock converge con dos celulares', async () => {
    const arroz = await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    // sin internet: la tendera vende 2 y la administradora mete 5
    const ana = await tenderaEn(dbT);
    const turno = await abrirTurno(dbT, ana, 0);
    const c = new Carrito();
    c.agregar((await listarProductos(dbT, ana))[0], 2);
    await cobrar(dbT, ana, turno.id, c, [{ medio: 'EFECTIVO', valor: 5000 }]);
    await agregarMovimiento(dbA, { tipo: 'ENTRADA', productoId: arroz.id, cantidad: 5, costoUnit: 2000, usuarioId: duena.id });
    await sincronizar(dbT, remT);
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    expect(await stockDe(dbA, arroz.id)).toBe(13);
    expect(await stockDe(dbT, arroz.id)).toBe(13);
  });

  it('el cambio de precio más reciente gana', async () => {
    const p = await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500 }, 0);
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    await guardarProducto(dbA, duena, { ...p, precioVenta: 2800 });
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    const ana = await tenderaEn(dbT);
    expect((await listarProductos(dbT, ana))[0].precioVenta).toBe(2800);
  });

  it('lo pendiente en el celular no se pisa al bajar', async () => {
    const p = await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500 }, 0);
    await sincronizar(dbA, remA);
    // la administradora cambia el precio en su celular y, antes de enviar, baja lo de la nube
    await guardarProducto(dbA, duena, { ...p, precioVenta: 3000 });
    await dbA.ejecutar("update sync_estado set cursor = 0 where tabla = 'productos'");
    await bajarTodo(dbA, remA);
    expect((await listarProductos(dbA, duena))[0].precioVenta).toBe(3000);
  });

  it('una venta que la nube guardó tarde (con versión vieja) igual llega', async () => {
    const p = await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500 }, 10);
    const turno = await abrirTurno(dbA, duena, 0);
    const c = new Carrito();
    c.agregar(p);
    await cobrar(dbA, duena, turno.id, c, [{ medio: 'EFECTIVO', valor: 2500 }]);
    await sincronizar(dbA, remA);
    const [{ cursor }] = await dbA.consultar<{ cursor: number }>("select cursor from sync_estado where tabla = 'ventas'");
    expect(cursor).toBeGreaterThan(1);
    const [{ tienda_id: tienda }] = await dbA.consultar<{ tienda_id: string }>("select valor as tienda_id from ajustes where clave = 'tienda_id'");
    // otra transacción tomó su número antes pero terminó de guardar después de que la administradora bajó
    await nube.comoDueno('alter table public.ventas disable trigger poner_version');
    await nube.comoDueno(`insert into public.ventas (id, tienda_id, version, creado, cambiado, numero, turno_id, usuario_id, fecha, total)
      values (gen_random_uuid(), $1, $2, 't', 't', 'TARDE-1', gen_random_uuid(), gen_random_uuid(), '2026-12-03T10:00', 4000)`, [tienda, cursor - 1]);
    await nube.comoDueno('alter table public.ventas enable trigger poner_version');
    await sincronizar(dbA, remA);
    expect((await dbA.consultar<{ numero: string }>('select numero from ventas')).map((v) => v.numero)).toContain('TARDE-1');
  });

  it('el fiado de la tendera llega a la administradora con el saldo correcto', async () => {
    const p = await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    const rosa = await guardarCliente(dbA, duena, { nombre: 'Doña Rosa', cupo: 20000 });
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    const ana = await tenderaEn(dbT);
    const turno = await abrirTurno(dbT, ana, 0);
    const c = new Carrito();
    c.agregar((await listarProductos(dbT, ana))[0], 4);
    await cobrar(dbT, ana, turno.id, c, [{ medio: 'FIADO', valor: 10000 }], rosa.id);
    await abonar(dbT, ana, turno.id, rosa.id, 3000, 'EFECTIVO');
    await sincronizar(dbT, remT);
    await sincronizar(dbA, remA);
    expect(await saldoCliente(dbA, rosa.id)).toBe(7000);
    expect(await stockDe(dbA, p.id)).toBe(6);
  });

  it('el gasto de la tendera llega a la administradora y su deuda aparece en cuentas por pagar', async () => {
    const [{ id: anaId }] = await dbA.consultar<{ id: string }>("select id from usuarios where usuario = 'ana'");
    await cambiarPermisos(dbA, duena, anaId, [Permiso.REGISTRAR_GASTOS]);
    const cat = await guardarCategoriaGasto(dbA, duena, { nombre: 'Servicios' });
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    const ana = await tenderaEn(dbT);
    const turno = await abrirTurno(dbT, ana, 0);
    await registrarGasto(dbT, ana, { categoriaId: cat.id, descripcion: 'Bolsas', valor: 3000, medio: 'EFECTIVO', forma: 'CONTADO', turnoId: turno.id });
    await registrarGasto(dbT, ana, { categoriaId: cat.id, descripcion: 'Gas', valor: 50000, medio: 'EFECTIVO', forma: 'CREDITO' });
    await sincronizar(dbT, remT);
    await sincronizar(dbA, remA);
    expect((await listarGastos(dbA, duena, '2000-01-01', '2999-12-31')).map((g) => g.valor).sort()).toEqual([3000, 50000]);
    const hoy = new Date().toISOString().slice(0, 10);
    expect((await cuentasPorPagar(dbA, duena, hoy)).map((d) => d.saldo)).toEqual([50000]);
  });

  it('la foto de la categoría llega al celular de la tendera', async () => {
    const { guardarCategoria, listarCategorias } = await import('./productos');
    await guardarCategoria(dbA, duena, { nombre: 'Bebidas', foto: 'data:image/jpeg;base64,AAAA' });
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    expect((await listarCategorias(dbT)).map((c) => [c.nombre, c.foto])).toEqual([['Bebidas', 'data:image/jpeg;base64,AAAA']]);
  });

  it('el préstamo que la tendera le da al esposo llega a la administradora como deuda', async () => {
    const { registrarRetiro } = await import('./familia');
    const esposo = await guardarCliente(dbA, duena, { nombre: 'Esposo', familia: true });
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    const ana = await tenderaEn(dbT);
    const turno = await abrirTurno(dbT, ana, 100000);
    await registrarRetiro(dbT, ana, turno.id, esposo.id, 40000, 'PRESTAMO', 'Gasolina');
    await sincronizar(dbT, remT);
    await sincronizar(dbA, remA);
    expect(await saldoCliente(dbA, esposo.id)).toBe(40000);
  });

  it('el costo nuevo de la administradora no se pierde si la tendera editó el producto después', async () => {
    const p = await guardarProducto(dbA, duena, { nombre: 'Arroz', precioVenta: 2500, costo: 2000 }, 10);
    const [{ id: anaId }] = await dbA.consultar<{ id: string }>("select id from usuarios where usuario = 'ana'");
    await cambiarPermisos(dbA, duena, anaId, [Permiso.EDITAR_PRODUCTOS]);
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    // la administradora cambia el costo (sin enviar todavía)
    await guardarProducto(dbA, duena, { ...(await buscarProducto(dbA, duena, p.id)), costo: 2300 });
    await new Promise((r) => setTimeout(r, 5));
    // después la tendera cambia el precio y envía primero
    const ana = await tenderaEn(dbT);
    await guardarProducto(dbT, ana, { ...(await buscarProducto(dbT, ana, p.id)), precioVenta: 2700 });
    await sincronizar(dbT, remT);
    await sincronizar(dbA, remA);
    const final = await buscarProducto(dbA, duena, p.id);
    expect(final.precioVenta).toBe(2700);
    expect(final.costo).toBe(2300);
  });

  it('el cupo nuevo de la administradora no se pierde si la tendera editó el cliente después', async () => {
    const rosa = await guardarCliente(dbA, duena, { nombre: 'Doña Rosa', cupo: 10000 });
    await sincronizar(dbA, remA);
    await sincronizar(dbT, remT);
    await guardarCliente(dbA, duena, { ...rosa, cupo: 30000 });
    await new Promise((r) => setTimeout(r, 5));
    const ana = await tenderaEn(dbT);
    await guardarCliente(dbT, ana, { ...rosa, celular: '3001112233' });
    await sincronizar(dbT, remT);
    await sincronizar(dbA, remA);
    const [c] = await dbA.consultar<{ cupo: number; celular: string }>('select cupo, celular from clientes where id = ?', [rosa.id]);
    expect(c).toEqual({ cupo: 30000, celular: '3001112233' });
  });
});
