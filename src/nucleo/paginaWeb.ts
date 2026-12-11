// La página web de la tienda: cálculos que no dependen de la nube (se usan en la app y en la página pública).

export const DIRECCION_WEB = 'https://domirutariohacha-art.github.io/invenlote-movil/t/';

export type EstadoPedidoWeb = 'NUEVO' | 'VISTO' | 'LISTO' | 'ENTREGADO' | 'CANCELADO';
export interface LineaPedidoWeb { producto_id: string; nombre: string; unidad: string; cantidad: number; precio: number; total: number }
export interface PedidoWeb {
  id: string; numero: number; cliente: string; celular: string; nota: string;
  lineas: LineaPedidoWeb[]; total: number; estado: EstadoPedidoWeb; creado: string;
}

/** «Tienda La Florida» → «tienda-la-florida» (sin tildes, para la dirección de la página). */
export function sugerirDireccion(nombre: string): string {
  return nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
}

export function direccionValida(s: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length >= 3 && s.length <= 40;
}

export const enlacePagina = (slug: string) => DIRECCION_WEB + slug;

/** Celular para WhatsApp: solo números, y con el 57 si es un celular colombiano de 10 dígitos. */
export function celularWhatsapp(c: string): string {
  const d = c.replace(/\D/g, '');
  return d.length === 10 ? `57${d}` : d;
}

const cantTexto = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const UNI: Record<string, string> = { UND: '', LB: ' lb', KG: ' kg' };
const plata = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;

/** Lo que el cliente le manda a la tienda por WhatsApp después de pedir en la página. */
export function textoPedidoCliente(p: { numero: number; cliente: string; nota: string; lineas: { nombre: string; unidad: string; cantidad: number; total: number }[]; total: number }): string {
  return [
    `Hola, hice el pedido No. ${p.numero} en la página para recoger en la tienda.`,
    ...p.lineas.map((l) => `• ${cantTexto(l.cantidad)}${UNI[l.unidad] ?? ''} ${l.nombre}: ${plata(l.total)}`),
    `Total: ${plata(p.total)}`,
    p.nota ? `Nota: ${p.nota}` : '',
    `A nombre de ${p.cliente}.`,
  ].filter(Boolean).join('\n');
}

/** Lo que la tienda le manda al cliente cuando el pedido está listo. */
export function textoPedidoListo(p: { numero: number; cliente: string; total: number }, tienda: string): string {
  return `Hola ${p.cliente.split(' ')[0]}, su pedido No. ${p.numero} ya está listo para recoger en ${tienda}. Total: ${plata(p.total)}.`;
}

export const enlaceWhatsapp = (celular: string, texto: string) => `https://wa.me/${celularWhatsapp(celular)}?text=${encodeURIComponent(texto)}`;

export const ESTADO_PEDIDO: Record<EstadoPedidoWeb, string> = {
  NUEVO: 'Recibido', VISTO: 'La tienda lo está alistando', LISTO: 'Listo para recoger', ENTREGADO: 'Entregado', CANCELADO: 'Cancelado',
};

// ---------- La ficha del producto en la página (marca, descripción, características y fotos de más) ----------
export interface Caracteristica { nombre: string; valor: string }
export interface FichaWeb { marca: string; descripcion: string; caracteristicas: Caracteristica[]; fotos: string[] }
export const FICHA_VACIA: FichaWeb = { marca: '', descripcion: '', caracteristicas: [], fotos: [] };
export const MAX_CARACTERISTICAS = 12;
export const MAX_FOTOS_FICHA = 4;
/** Ideas para que la dueña no tenga que pensar qué escribir. */
export const CARACTERISTICAS_SUGERIDAS = ['Contenido', 'Presentación', 'Sabor', 'Tipo de producto', 'Modo de uso', 'Ingredientes'];

/** Como queda guardada: sin espacios de más, sin características a medias y con los límites del servidor. */
export function limpiarFicha(f: FichaWeb): FichaWeb {
  return {
    marca: f.marca.trim().slice(0, 60),
    descripcion: f.descripcion.trim().slice(0, 800),
    caracteristicas: f.caracteristicas
      .map((c) => ({ nombre: c.nombre.trim().slice(0, 40), valor: c.valor.trim().slice(0, 120) }))
      .filter((c) => c.nombre && c.valor).slice(0, MAX_CARACTERISTICAS),
    fotos: f.fotos.slice(0, MAX_FOTOS_FICHA),
  };
}

export const fichaVacia = (f: FichaWeb | null | undefined) =>
  !f || (!f.marca.trim() && !f.descripcion.trim() && !f.caracteristicas.some((c) => c.nombre.trim() && c.valor.trim()) && f.fotos.length === 0);
