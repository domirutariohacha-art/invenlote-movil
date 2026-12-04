import { describe, expect, it } from 'vitest';
import { Lector } from './lector';
import { extraerEnlaceImagen, imagenDePagina } from './enlaces';
import { tiendaPrueba } from './pruebas/tienda';
import { guardarProducto } from './productos';
import { rapidosSinCodigo } from './reportes';
import { Carrito } from './carrito';
import { cobrar } from './ventas';
import { abrirTurno } from './turnos';

describe('escaneo seguido', () => {
  it('doble confirmación: cuenta cuando lo ve igual dos veces seguidas', () => {
    const l = new Lector(800, 2, 600);
    expect(l.aceptar('770', 0)).toBe(false); // primera vez: todavía no
    expect(l.aceptar('770', 40)).toBe(true); // el siguiente cuadro lo confirma
    expect(l.aceptar('770', 80)).toBe(false); // sigue al frente: no vuelve a contar
    expect(l.aceptar('999', 100)).toBe(false); // una lectura suelta (mal leída) nunca cuenta
    expect(l.aceptar('770', 1000)).toBe(false); // se retiró 0,9 s: hay que confirmarlo otra vez
    expect(l.aceptar('770', 1030)).toBe(true);
  });

  it('el mismo código frente a la cámara cuenta una sola vez', () => {
    const l = new Lector(1200, 1);
    expect(l.aceptar('770', 0)).toBe(true);
    expect(l.aceptar('770', 100)).toBe(false);
    expect(l.aceptar('770', 1000)).toBe(false);
    expect(l.aceptar('770', 2100)).toBe(false); // siguió al frente todo el tiempo
  });

  it('cuenta otra vez cuando se retira y se pasa de nuevo; otro código cuenta de una', () => {
    const l = new Lector(1200, 1);
    expect(l.aceptar('770', 0)).toBe(true);
    expect(l.aceptar('771', 300)).toBe(true);
    expect(l.aceptar('770', 1500)).toBe(true); // se fue y volvió
  });
});

describe('enlaces de imágenes', () => {
  it('saca la imagen de un enlace de Google Imágenes', () => {
    expect(extraerEnlaceImagen('https://www.google.com/imgres?imgurl=https%3A%2F%2Ftienda.com%2Farroz.webp&imgrefurl=https%3A%2F%2Ftienda.com'))
      .toBe('https://tienda.com/arroz.webp');
  });

  it('encuentra el enlace dentro de un texto compartido y pasa http a https', () => {
    expect(extraerEnlaceImagen('Mira esto: http://x.com/a.png.')).toBe('https://x.com/a.png');
  });

  it('acepta una imagen copiada como data: y rechaza texto sin enlace', () => {
    expect(extraerEnlaceImagen('data:image/webp;base64,AAAA')).toBe('data:image/webp;base64,AAAA');
    expect(extraerEnlaceImagen('arroz diana')).toBeNull();
  });

  it('si el enlace era de la página, toma la imagen que anuncia (og:image)', () => {
    const html = '<html><head><meta property="og:image" content="/img/arroz.jpg?a=1&amp;b=2"></head></html>';
    expect(imagenDePagina(html, 'https://tienda.com/producto/1')).toBe('https://tienda.com/img/arroz.jpg?a=1&b=2');
    expect(imagenDePagina('<html></html>', 'https://x.com')).toBeNull();
  });
});

describe('botones rápidos', () => {
  it('muestra primero los productos sin código que más se venden', async () => {
    const t = await tiendaPrueba();
    const pan = await guardarProducto(t.db, t.dueno, { nombre: 'Pan', precioVenta: 500 }, 100);
    await guardarProducto(t.db, t.dueno, { nombre: 'Bolsa de hielo', precioVenta: 1000 }, 10);
    await guardarProducto(t.db, t.dueno, { nombre: 'Arroz', precioVenta: 2500, codigo: '770' }, 10);
    const turno = (await abrirTurno(t.db, t.dueno, 0)).id;
    const c = new Carrito();
    c.agregar(pan, 5);
    await cobrar(t.db, t.dueno, turno, c, [{ medio: 'EFECTIVO', valor: 2500 }]);
    const r = await rapidosSinCodigo(t.db, 8);
    expect(r.map((p) => p.nombre)).toEqual(['Pan', 'Bolsa de hielo']); // el arroz tiene código: se escanea
  });
});

describe('sesión guardada y huella', async () => {
  const { recordarSesion, sesionAbierta, olvidarSesion, usaHuella, cambiarHuella, yaSePreguntoHuella, huellaPermitida } = await import('./sesion');
  const { cambiarPin } = await import('./usuarios');
  const { cambiarActivo } = await import('./usuarios');
  it('al volver a abrir la app sigue la misma persona, hasta 12 horas sin usarla', async () => {
    const t = await tiendaPrueba();
    const hora = 3600_000;
    await recordarSesion(t.db, t.cajera.id, 0);
    expect((await sesionAbierta(t.db, 11 * hora))?.nombre).toBe('Ana');
    expect(await sesionAbierta(t.db, 13 * hora)).toBeNull();
  });

  it('«Cambiar de persona» o un usuario desactivado cierran la sesión', async () => {
    const t = await tiendaPrueba();
    await recordarSesion(t.db, t.cajera.id);
    await olvidarSesion(t.db);
    expect(await sesionAbierta(t.db)).toBeNull();
    await recordarSesion(t.db, t.cajera.id);
    await cambiarActivo(t.db, t.dueno, t.cajera.id, false);
    expect(await sesionAbierta(t.db)).toBeNull();
  });

  it('la huella se activa por persona y se recuerda si ya se preguntó', async () => {
    const t = await tiendaPrueba();
    expect(await yaSePreguntoHuella(t.db, t.cajera.id)).toBe(false);
    await cambiarHuella(t.db, t.cajera, false);
    expect([await yaSePreguntoHuella(t.db, t.cajera.id), await usaHuella(t.db, t.cajera)]).toEqual([true, false]);
    await cambiarHuella(t.db, t.cajera, true);
    expect(await usaHuella(t.db, t.cajera)).toBe(true);
    expect(await usaHuella(t.db, t.dueno)).toBe(false);
    // si le cambian el PIN, la huella deja de servir
    await cambiarPin(t.db, t.dueno, t.cajera.id, '9876');
    const { buscarUsuario } = await import('./usuarios');
    expect(await usaHuella(t.db, await buscarUsuario(t.db, t.cajera.id))).toBe(false);
    // la tendera no activa huella de la administradora en el celular de la administradora
    expect(huellaPermitida(t.cajera, 'ADMIN')).toBe(false);
    expect(huellaPermitida(t.dueno, 'ADMIN')).toBe(true);
  });
});
