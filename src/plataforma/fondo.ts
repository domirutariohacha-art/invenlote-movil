// Quitar el fondo de la foto del producto y dejarlo sobre blanco, dentro del celular (sin internet).
// Usa la herramienta de Google (ML Kit). Esa herramienta se descarga una sola vez: la app la baja sola en segundo plano
// apenas entra alguien que puede editar productos, para que cuando se tome la primera foto ya esté lista.
import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { GoogleSubjectSegmentationModuleInstallState as Estado, SubjectSegmentation } from '@capacitor-mlkit/subject-segmentation';
import { cajaDelObjeto, cuadradoCentrado, esperaReintento, mascaraPorDiferencia, sobreBlanco, suavizar } from '../nucleo/fondo';

const LADO_TRABAJO = 720; // la foto se analiza a este tamaño (suficiente y rápido)
const LADO_FINAL = 320; // como todas las fotos de productos

const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
/** ¿Este celular puede quitar fondos? (Android; en la tienda de ejemplo se simula para las pruebas.) */
// Apagado por ahora en el celular: en algunos teléfonos la herramienta cierra la app al recibir la foto.
const FONDO_EN_CELULAR = false;
export const puedeQuitarFondo = () => (FONDO_EN_CELULAR && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') || esDemo();

// ---------- la herramienta de Google: se descarga sola, una vez ----------

export type EstadoHerramienta = { cual: 'no-se' | 'lista' | 'bajando' | 'falta' | 'fallo'; avance?: number };
let estado: EstadoHerramienta = { cual: esDemo() ? 'lista' : 'no-se' };
const oyentes = new Set<() => void>();
const poner = (e: EstadoHerramienta) => { estado = e; for (const o of oyentes) o(); };
export const usarEstadoHerramienta = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => estado);

/**
 * ¿Ya está la herramienta en el celular? El complemento 8.2.2 tiene un error: desde JavaScript la función se llama
 * `isGoogleSubjectSegmentationModuleAvailable`, pero en Android se llama `isSubjectSegmentationScannerModuleAvailable`.
 * Se prueba con las dos.
 */
async function herramientaDisponible(): Promise<boolean> {
  try {
    return (await SubjectSegmentation.isGoogleSubjectSegmentationModuleAvailable()).available;
  } catch {
    const nativo = SubjectSegmentation as unknown as { isSubjectSegmentationScannerModuleAvailable: () => Promise<{ available: boolean }> };
    return (await nativo.isSubjectSegmentationScannerModuleAvailable()).available;
  }
}
/** Por qué falló la última vez (para poder revisarlo). */
export let detalleFallo = '';
const textoDe = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

let preparando: Promise<boolean> | null = null;
/**
 * Deja lista la herramienta: si no está, la descarga (Google Play la baja en segundo plano). Devuelve si quedó lista.
 * Se puede llamar muchas veces: solo hay una descarga a la vez.
 */
export function prepararHerramienta(otraVez = false): Promise<boolean> {
  if (!puedeQuitarFondo()) return Promise.resolve(false);
  if (otraVez && estado.cual === 'fallo') poner({ cual: 'no-se' });
  if (estado.cual === 'lista') return Promise.resolve(true);
  preparando ??= (async () => {
    try {
      if (await herramientaDisponible()) { poner({ cual: 'lista' }); return true; }
      poner({ cual: 'bajando', avance: 0 });
      const listo = await new Promise<boolean>((ok) => {
        const fin = (si: boolean) => { void oyente.then((h) => h.remove()); window.clearTimeout(reloj); ok(si); };
        const oyente = SubjectSegmentation.addListener('googleSubjectSegmentationModuleInstallProgress', (ev) => {
          if (ev.state === Estado.COMPLETED) fin(true);
          else if (ev.state === Estado.FAILED || ev.state === Estado.CANCELED) { detalleFallo = `estado ${ev.state}`; fin(false); }
          else poner({ cual: 'bajando', avance: Math.round(ev.progress ?? 0) });
        });
        const reloj = window.setTimeout(() => fin(false), 5 * 60_000); // sin respuesta en 5 min: se intenta otro día
        SubjectSegmentation.installGoogleSubjectSegmentationModule().catch((e) => {
          // si dice que ya está instalada, está lista
          if (/already installed/i.test(textoDe(e))) fin(true);
          else { detalleFallo = textoDe(e); fin(false); }
        });
      });
      // a veces el aviso de «terminó» no llega: se pregunta otra vez
      const ya = listo || (await herramientaDisponible());
      poner({ cual: ya ? 'lista' : 'fallo' });
      return ya;
    } catch (e) {
      detalleFallo = textoDe(e);
      poner({ cual: 'fallo' });
      return false;
    } finally {
      preparando = null;
    }
  })();
  return preparando;
}

/**
 * Deja la herramienta descargándose sola, sin que nadie tenga que hacer nada: el primer intento a los pocos segundos
 * y, si falla, otra vez a 1, 5, 15 y 30 minutos y luego cada hora. También apenas vuelve el internet o se vuelve
 * a la app. Para cuando ya quedó lista. Devuelve cómo detenerlo.
 */
export function vigilarHerramienta(primeraEspera = 15_000): () => void {
  if (!puedeQuitarFondo()) return () => {};
  let fallos = 0;
  let reloj: number | undefined;
  let vivo = true;
  const intentar = async () => {
    window.clearTimeout(reloj);
    if (!vivo || estado.cual === 'lista') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return; // se intenta cuando vuelva el internet
    const listo = await prepararHerramienta(true);
    if (!vivo || listo) return;
    fallos++;
    reloj = window.setTimeout(() => void intentar(), esperaReintento(fallos));
  };
  const conInternet = () => void intentar();
  const alVolver = () => { if (document.visibilityState === 'visible' && estado.cual === 'fallo') void intentar(); };
  reloj = window.setTimeout(() => void intentar(), primeraEspera);
  window.addEventListener('online', conInternet);
  document.addEventListener('visibilitychange', alVolver);
  return () => {
    vivo = false;
    window.clearTimeout(reloj);
    window.removeEventListener('online', conInternet);
    document.removeEventListener('visibilitychange', alVolver);
  };
}

// ---------- quitar el fondo ----------

function cargar(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error('No se pudo abrir la foto'));
    i.src = src;
  });
}
const lienzo = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d', { willReadFrequently: true })! };
};

/** La foto con el producto marcado, como la devuelve la herramienta de Google. */
async function marcarProducto(png: string, ancho: number, alto: number): Promise<Uint8ClampedArray> {
  if (esDemo()) {
    // tienda de ejemplo: se «encuentra» el producto en el centro, para probar las pantallas
    const { g } = lienzo(ancho, alto);
    g.drawImage(await cargar(png), 0, 0);
    g.fillStyle = 'rgba(255,0,255,.5)';
    g.fillRect(ancho * 0.3, alto * 0.2, ancho * 0.4, alto * 0.6);
    return g.getImageData(0, 0, ancho, alto).data;
  }
  // se le da en PNG (sin pérdida) para que lo que no es producto vuelva idéntico
  const nombre = `fondo-${Date.now()}.png`;
  await Filesystem.writeFile({ path: nombre, data: png.split(',')[1], directory: Directory.Cache });
  const { uri } = await Filesystem.getUri({ path: nombre, directory: Directory.Cache });
  try {
    const r = await SubjectSegmentation.processImage({ path: uri, confidence: 0.6 });
    const ruta = r.path.startsWith('file:') ? r.path : `file://${r.path}`;
    const { g } = lienzo(ancho, alto);
    g.drawImage(await cargar(Capacitor.convertFileSrc(ruta)), 0, 0, ancho, alto);
    void Filesystem.deleteFile({ path: r.path }).catch(() => {});
    return g.getImageData(0, 0, ancho, alto).data;
  } finally {
    void Filesystem.deleteFile({ path: nombre, directory: Directory.Cache }).catch(() => {});
  }
}

/**
 * El producto sin fondo, centrado sobre blanco, como JPEG de 320 px (igual que las demás fotos).
 * `src` es la foto grande (sin recortar). null si no se encontró ningún producto en la foto.
 */
export async function quitarFondo(src: string, otraVez = false): Promise<string | null> {
  if (!(await prepararHerramienta(otraVez))) {
    throw new Error(estado.cual === 'bajando' ? 'La herramienta para quitar fondos todavía se está descargando.'
      : 'No se pudo descargar la herramienta para quitar fondos. Se necesita internet la primera vez.');
  }
  const img = await cargar(src);
  const k = Math.min(1, LADO_TRABAJO / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const { c, g } = lienzo(w, h);
  g.drawImage(img, 0, 0, w, h);
  const antes = g.getImageData(0, 0, w, h).data;
  const despues = await marcarProducto(c.toDataURL('image/png'), w, h);
  const m = mascaraPorDiferencia(antes, despues, w, h);
  const caja = cajaDelObjeto(m, w, h);
  if (!caja) return null;
  // el producto sobre blanco, del tamaño de la foto
  const blanco = sobreBlanco(antes, suavizar(m, w, h));
  g.putImageData(new ImageData(new Uint8ClampedArray(blanco), w, h), 0, 0);
  // recortado en un cuadrado con aire alrededor y achicado a 320 px
  const q = cuadradoCentrado(caja, 0.08);
  const fin = lienzo(LADO_FINAL, LADO_FINAL);
  fin.g.fillStyle = '#fff';
  fin.g.fillRect(0, 0, LADO_FINAL, LADO_FINAL);
  fin.g.imageSmoothingQuality = 'high';
  fin.g.drawImage(c, q.x, q.y, q.ancho, q.alto, 0, 0, LADO_FINAL, LADO_FINAL);
  return fin.c.toDataURL('image/jpeg', 0.8);
}
