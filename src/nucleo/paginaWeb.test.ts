import { describe, expect, it } from 'vitest';
import { FICHA_VACIA, celularWhatsapp, fichaVacia, limpiarFicha, direccionValida, enlacePagina, enlaceWhatsapp, sugerirDireccion, textoPedidoCliente, textoPedidoListo } from './paginaWeb';

describe('página web de la tienda', () => {
  it('sugiere la dirección desde el nombre, sin tildes ni signos', () => {
    expect(sugerirDireccion('Tienda la Florida')).toBe('tienda-la-florida');
    expect(sugerirDireccion('  Miscelánea Ñaña #2 ')).toBe('miscelanea-nana-2');
    expect(direccionValida(sugerirDireccion('Tienda la Florida'))).toBe(true);
    expect(direccionValida('ab')).toBe(false);
    expect(direccionValida('la--florida')).toBe(false);
    expect(direccionValida('La Florida')).toBe(false);
    expect(enlacePagina('la-florida')).toBe('https://domirutariohacha-art.github.io/invenlote-movil/t/la-florida');
  });

  it('el celular para WhatsApp lleva el 57', () => {
    expect(celularWhatsapp('300 123 4567')).toBe('573001234567');
    expect(celularWhatsapp('573001234567')).toBe('573001234567');
    expect(enlaceWhatsapp('3001234567', 'Hola')).toBe('https://wa.me/573001234567?text=Hola');
  });

  it('arma el mensaje del pedido y el de «ya está listo»', () => {
    const t = textoPedidoCliente({ numero: 7, cliente: 'Ana Pérez', nota: 'sin hielo', total: 9750,
      lineas: [{ nombre: 'Gaseosa', unidad: 'UND', cantidad: 2, total: 6000 }, { nombre: 'Azúcar', unidad: 'LB', cantidad: 1.5, total: 3750 }] });
    expect(t).toContain('pedido No. 7');
    expect(t).toContain('• 2 Gaseosa: $ 6.000');
    expect(t).toContain('• 1,5 lb Azúcar: $ 3.750');
    expect(t).toContain('Total: $ 9.750');
    expect(t).toContain('Nota: sin hielo');
    expect(textoPedidoListo({ numero: 7, cliente: 'Ana Pérez', total: 9750 }, 'Tienda la Florida'))
      .toBe('Hola Ana, su pedido No. 7 ya está listo para recoger en Tienda la Florida. Total: $ 9.750.');
  });

  it('la ficha del producto se guarda limpia y con límites', () => {
    const f = limpiarFicha({ marca: '  Diana ', descripcion: ' Arroz blanco. ', fotos: ['a', 'b', 'c', 'd', 'e'],
      caracteristicas: [{ nombre: ' Contenido ', valor: ' 500 g ' }, { nombre: 'Sabor', valor: '  ' }, { nombre: '', valor: 'x' }] });
    expect(f).toEqual({ marca: 'Diana', descripcion: 'Arroz blanco.', fotos: ['a', 'b', 'c', 'd'], caracteristicas: [{ nombre: 'Contenido', valor: '500 g' }] });
    expect(fichaVacia(FICHA_VACIA)).toBe(true);
    expect(fichaVacia({ ...FICHA_VACIA, caracteristicas: [{ nombre: 'Sabor', valor: '' }] })).toBe(true);
    expect(fichaVacia({ ...FICHA_VACIA, marca: 'Diana' })).toBe(false);
    expect(fichaVacia(null)).toBe(true);
  });
});
