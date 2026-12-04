// Soporte desde la tienda: escribirle al proveedor y leer sus respuestas (con la sesión de la tienda).
import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { nube, mensajeNube } from './nube';
import type { MensajeSoporte } from '../nucleo/soporte';
import { demoEnviar, demoLeer, demoSinLeer, esDemo } from './soporteDemo';

async function rpc<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await nube().rpc(nombre, args);
  if (error) throw new Error(mensajeNube(error));
  return data as T;
}

export async function enviarSoporte(autor: string, texto: string, foto: string | null, datos: Record<string, unknown>): Promise<MensajeSoporte> {
  if (esDemo()) return demoEnviar(false, autor, texto, foto, datos);
  return rpc('soporte_enviar', { p_autor: autor, p_texto: texto, p_foto: foto, p_datos: datos });
}
export async function leerSoporte(desde: string | null): Promise<MensajeSoporte[]> {
  if (esDemo()) return demoLeer(false, desde);
  return rpc('soporte_mios', { p_desde: desde });
}
export async function soporteSinLeer(): Promise<number> {
  if (esDemo()) return demoSinLeer(false);
  return rpc('soporte_sin_leer');
}

// ---------- la foto de la falla ----------

const LADO = 1280; // se ve bien la falla en la pantalla del proveedor
const MAXIMO = 430_000; // caracteres (lo que acepta la nube); unos 300 KB

function cargar(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo abrir la foto')); i.src = src; });
}

/** La foto achicada a JPEG, sin pasarse de lo que acepta la nube. */
export async function achicarParaSoporte(src: string): Promise<string> {
  const img = await cargar(src);
  let lado = LADO;
  for (let intento = 0; intento < 6; intento++) {
    const k = Math.min(1, lado / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.72 - intento * 0.06);
    if (url.length <= MAXIMO) return url;
    lado = Math.round(lado * 0.8);
  }
  throw new Error('La foto es muy grande. Pruebe con otra.');
}

const cancelado = (e: unknown) => /cancel|no image|no se escog/i.test(String((e as Error)?.message ?? e));

/** Tomar la foto o escogerla de la galería (también capturas de pantalla). null si cancela. */
export async function fotoParaSoporte(desde: 'camara' | 'galeria'): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return new Promise((ok, mal) => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = 'image/*';
      if (desde === 'camara') i.setAttribute('capture', 'environment');
      i.onchange = () => {
        const f = i.files?.[0];
        if (!f) return ok(null);
        const u = URL.createObjectURL(f);
        achicarParaSoporte(u).then(ok, mal).finally(() => URL.revokeObjectURL(u));
      };
      i.oncancel = () => ok(null);
      i.click();
    });
  }
  try {
    const r = desde === 'camara'
      ? await Camera.takePhoto({ quality: 85, targetWidth: LADO, targetHeight: LADO, correctOrientation: true })
      : (await Camera.chooseFromGallery({ limit: 1, quality: 85, targetWidth: LADO, targetHeight: LADO })).results[0];
    return r?.webPath ? achicarParaSoporte(r.webPath) : null;
  } catch (e) {
    if (cancelado(e)) return null;
    throw e;
  }
}

// ---------- respuestas sin leer (para el menú y la notificación) ----------
let sinLeer = 0;
const oyentes = new Set<() => void>();
export function ponerSinLeer(n: number) { if (n !== sinLeer) { sinLeer = n; for (const o of oyentes) o(); } }
export const usarSinLeerSoporte = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => sinLeer);

/**
 * Revisa cada 3 minutos (con la app abierta) si el proveedor respondió; la primera vez que llega algo nuevo,
 * avisa con una notificación. Devuelve cómo detenerlo.
 */
export function vigilarRespuestasSoporte(avisar: (textos: string[], titulo?: string) => Promise<void>): () => void {
  let vivo = true;
  let avisados = 0;
  const revisar = async () => {
    try {
      if (!vivo || navigator.onLine === false) return;
      const n = await soporteSinLeer();
      ponerSinLeer(n);
      if (n > avisados) await avisar([n === 1 ? 'El soporte de InvenLote le respondió.' : `Tiene ${n} respuestas del soporte de InvenLote.`], 'InvenLote: respuesta de soporte');
      avisados = n;
    } catch { /* sin internet: otro rato */ }
  };
  const primera = window.setTimeout(() => void revisar(), 20_000);
  const reloj = window.setInterval(() => void revisar(), 3 * 60_000);
  return () => { vivo = false; window.clearTimeout(primera); window.clearInterval(reloj); };
}
