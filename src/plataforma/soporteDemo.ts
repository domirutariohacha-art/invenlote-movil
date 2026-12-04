// Solo en desarrollo (tienda de ejemplo): la conversación de soporte en memoria, para probar las pantallas sin nube.
import type { MensajeSoporte } from '../nucleo/soporte';

export const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
const lista: MensajeSoporte[] = [
  { id: 'd1', de_proveedor: true, autor: 'Soporte InvenLote', texto: '¡Hola! Aquí me puede escribir si algo falla. También puede mandar fotos.',
    foto: null, foto_vence: null, tenia_foto: false, creado: new Date(Date.now() - 86_400_000).toISOString(), leido: null },
];
let n = 0;
export const demoTienda = { id: 't1', nombre: 'Tienda La Florida' };
export function demoEnviar(deProveedor: boolean, autor: string, texto: string, foto: string | null, datos: Record<string, unknown> | null): MensajeSoporte {
  const m: MensajeSoporte = { id: `d${++n}-${Date.now()}`, de_proveedor: deProveedor, autor, texto, foto,
    foto_vence: foto ? new Date(Date.now() + 86_400_000).toISOString() : null, tenia_foto: !!foto, datos, creado: new Date().toISOString(), leido: null };
  lista.push(m);
  return m;
}
export function demoLeer(soyProveedor: boolean, desde: string | null): MensajeSoporte[] {
  const r = lista.filter((m) => !desde || Date.parse(m.creado) > Date.parse(desde)).map((m) => ({ ...m }));
  for (const m of lista) if (m.de_proveedor !== soyProveedor && !m.leido) m.leido = new Date().toISOString();
  return r;
}
export const demoSinLeer = (soyProveedor: boolean) => lista.filter((m) => m.de_proveedor !== soyProveedor && !m.leido).length;
export const demoLista = () => [{ tienda_id: demoTienda.id, tienda: demoTienda.nombre, sin_leer: demoSinLeer(true),
  ultimo: lista.at(-1)?.creado ?? null, ultimo_texto: lista.at(-1)?.texto || '📷 Foto' }];
