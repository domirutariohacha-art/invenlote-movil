// Tienda de ejemplo para probar la página sin nube (solo en desarrollo, con ?demo).
import type { TiendaWeb } from './api';
import type { FichaWeb } from '../nucleo/paginaWeb';

function dibujo(color: string, letra: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="${color}"/><text x="60" y="78" font-size="56" font-family="Arial" font-weight="700" fill="#fff" text-anchor="middle">${letra}</text></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const CATS = [['granos', 'Granos', '#8A6A3B'], ['bebidas', 'Bebidas', '#C8423B'], ['aseo', 'Aseo', '#3B7BC8'], ['dulces', 'Dulces y snacks', '#D69A2D']] as const;
const PRODS: [string, string, number, string, string, boolean][] = [
  ['arroz', 'Arroz Diana 500 g', 2500, 'UND', 'granos', true], ['azucar', 'Azúcar', 3000, 'LB', 'granos', true],
  ['frijol', 'Fríjol cargamanto', 6000, 'LB', 'granos', false], ['gaseosa', 'Gaseosa Postobón 1,5 L', 4500, 'UND', 'bebidas', true],
  ['agua', 'Agua Cristal 600 ml', 1800, 'UND', 'bebidas', true], ['jabon', 'Jabón Rey', 2500, 'UND', 'aseo', true],
  ['detergente', 'Detergente Ariel 500 g', 6200, 'UND', 'aseo', true], ['chocorramo', 'Chocorramo', 2800, 'UND', 'dulces', true],
  ['bonbon', 'Bon Bon Bum', 500, 'UND', 'dulces', true],
];

export function demoTienda(): TiendaWeb {
  return {
    nombre: 'Tienda La Florida', direccion: 'Calle 5 # 8-20, barrio La Florida', ciudad: 'Uribia', logo: null,
    whatsapp: '573001234567', mensaje: 'Abierto todos los días de 6 a. m. a 9 p. m.',
    categorias: CATS.map(([id, nombre, color]) => ({ id, nombre, foto: dibujo(color, nombre[0]) })),
    productos: PRODS.map(([id, nombre, precio, unidad, categoria_id, hay]) => ({ id, nombre, precio, unidad, categoria_id, con_foto: true, hay })),
  };
}

export function demoFotos(ids: string[]): Record<string, string> {
  const r: Record<string, string> = {};
  for (const id of ids) {
    const p = PRODS.find((x) => x[0] === id);
    const c = CATS.find((x) => x[0] === p?.[4]);
    if (p && c) r[id] = dibujo(c[2], p[1][0]);
  }
  return r;
}

export function demoFicha(id: string): FichaWeb | null {
  if (id !== 'arroz') return null;
  return {
    marca: 'Diana', descripcion: 'Arroz blanco de grano largo, suelto y rendidor. Ideal para el almuerzo de todos los días.',
    caracteristicas: [{ nombre: 'Contenido', valor: '500 g' }, { nombre: 'Tipo de producto', valor: 'Arroz blanco' },
      { nombre: 'Presentación', valor: 'Bolsa' }, { nombre: 'Origen', valor: 'Colombia' }, { nombre: 'Modo de uso', valor: 'Lavar y cocinar con 2 tazas de agua por taza de arroz' }],
    fotos: [dibujo('#6B5230', 'B'), dibujo('#A88553', 'C')],
  };
}
