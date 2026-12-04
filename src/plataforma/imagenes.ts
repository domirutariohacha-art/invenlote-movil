// La foto del producto desde la galería, la cámara o lo que se copió (imagen o enlace).
// Todo termina en un JPEG pequeño guardado dentro del producto: se sube una vez y lo ven los dos celulares.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { Clipboard } from '@capacitor/clipboard';
import { extraerEnlaceImagen, imagenDePagina } from '../nucleo/enlaces';
import { prepararDesdeArchivo, prepararImagen, type Imagen } from './fotos';
export type { Imagen } from './fotos';

const nativo = () => Capacitor.isNativePlatform();
const cancelado = (e: unknown) => /cancel|canceled|cancelled|no image|no se escog/i.test(String((e as Error)?.message ?? e));

/** Galería de fotos de Android (no «Archivos»). null si la persona no escogió nada. */
export async function desdeGaleria(): Promise<Imagen | null> {
  if (!nativo()) return elegirArchivoWeb();
  try {
    const { results } = await Camera.chooseFromGallery({ limit: 1, quality: 85, targetWidth: 900, targetHeight: 900 });
    const r = results[0];
    return r?.webPath ? prepararImagen(r.webPath) : null;
  } catch (e) {
    if (cancelado(e)) return null;
    throw e;
  }
}

/** Tomar la foto con la cámara. */
export async function desdeCamara(): Promise<Imagen | null> {
  if (!nativo()) return elegirArchivoWeb('environment');
  try {
    const r = await Camera.takePhoto({ quality: 85, targetWidth: 900, targetHeight: 900, correctOrientation: true });
    return r.webPath ? prepararImagen(r.webPath) : null;
  } catch (e) {
    if (cancelado(e)) return null;
    throw e;
  }
}

function elegirArchivoWeb(captura?: string): Promise<Imagen | null> {
  return new Promise((ok, mal) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (captura) input.setAttribute('capture', captura);
    input.onchange = () => { const f = input.files?.[0]; if (!f) ok(null); else prepararDesdeArchivo(f).then(ok, mal); };
    input.oncancel = () => ok(null);
    input.click();
  });
}

/** Lo que haya en el portapapeles: una imagen copiada o un enlace. null si no hay nada que sirva. */
export async function desdePortapapeles(): Promise<Imagen | null> {
  if (nativo()) {
    const { value } = await Clipboard.read();
    if (!value) return null;
    // «Copiar imagen» en Chrome deja una dirección content:// que la app puede abrir
    if (/^content:\/\//i.test(value.trim())) return prepararImagen(Capacitor.convertFileSrc(value.trim()));
    return desdeTexto(value);
  }
  try {
    for (const item of await navigator.clipboard.read()) {
      const tipo = item.types.find((t) => t.startsWith('image/'));
      if (tipo) return prepararDesdeArchivo(await item.getType(tipo));
    }
  } catch { /* sin permiso: se intenta como texto */ }
  return desdeTexto(await navigator.clipboard.readText().catch(() => ''));
}

/** Lo que se pegó en el recuadro (imagen o texto con el enlace). */
export async function desdePegado(datos: DataTransfer): Promise<Imagen | null> {
  const archivo = [...datos.files].find((f) => f.type.startsWith('image/'))
    ?? [...datos.items].find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
  if (archivo) return prepararDesdeArchivo(archivo);
  const html = datos.getData('text/html');
  const src = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
  return desdeTexto(src ?? datos.getData('text/plain'));
}

/** Un enlace (o texto que lo trae): se baja la imagen, se convierte y se guarda. */
export async function desdeTexto(texto: string): Promise<Imagen | null> {
  const url = extraerEnlaceImagen(texto);
  if (!url) {
    if (texto.trim()) throw new Error('Lo copiado no es una imagen ni un enlace. En el navegador deje presionada la imagen y toque «Copiar imagen» o «Copiar dirección de la imagen».');
    return null;
  }
  if (url.startsWith('data:')) return prepararImagen(url);
  return prepararDesdeArchivo(await bajar(url));
}

async function bajar(url: string, intento = 0): Promise<Blob> {
  let tipo = '';
  let blob: Blob;
  if (nativo()) {
    // desde el celular se baja como lo haría el navegador (sin el bloqueo entre sitios de la vista web)
    const r = await CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 15000, readTimeout: 20000,
      headers: { Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36' } });
    if (r.status >= 400) throw new Error(`El sitio no dejó bajar la imagen (error ${r.status}). Pruebe «Copiar imagen» en vez del enlace.`);
    tipo = (Object.entries(r.headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '').toLowerCase();
    if (typeof r.data === 'string') {
      if (tipo.includes('text/html')) blob = new Blob([atobSeguro(r.data)], { type: 'text/html' });
      else blob = new Blob([base64ABytes(r.data) as BlobPart], { type: tipo || 'image/jpeg' });
    } else blob = r.data as Blob;
  } else {
    let r: Response;
    try { r = await fetch(url, { mode: 'cors' }); } catch { throw new Error('El sitio no dejó bajar la imagen desde aquí. Pruebe «Copiar imagen» y pegue.'); }
    if (!r.ok) throw new Error(`El sitio no dejó bajar la imagen (error ${r.status}).`);
    tipo = (r.headers.get('content-type') ?? '').toLowerCase();
    blob = await r.blob();
  }
  // era el enlace de la página y no de la imagen: se busca la imagen que la página anuncia
  if (tipo.includes('text/html') || blob.type.includes('text/html')) {
    const otra = intento === 0 ? imagenDePagina(await blob.text(), url) : null;
    if (!otra) throw new Error('Ese enlace es de una página, no de una imagen. Deje presionada la imagen y toque «Copiar dirección de la imagen».');
    return bajar(otra, 1);
  }
  return blob;
}

function base64ABytes(b64: string): Uint8Array {
  const s = atob(b64.replace(/^data:[^,]+,/, '').replace(/\s/g, ''));
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}
function atobSeguro(s: string): string {
  try { return new TextDecoder().decode(base64ABytes(s)); } catch { return s; }
}
