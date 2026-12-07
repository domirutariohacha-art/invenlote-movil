// Leer códigos de barras con la cámara (Google ML Kit). Solo en el celular.
import { Capacitor } from '@capacitor/core';
import { BarcodeFormat, BarcodeScanner, GoogleBarcodeScannerModuleInstallState as EstadoModulo, Resolution } from '@capacitor-mlkit/barcode-scanning';

export const hayEscaner = () => Capacitor.isNativePlatform();

// ---------- el escáner de Google (para leer un solo código: es el más rápido, con zoom automático) ----------
// Necesita un componente de Google que se descarga una vez. La app lo baja sola en segundo plano y,
// si falla, lo reintenta sola (como la herramienta de fondos), para que el primer uso no sea lento.

let moduloListo = false;
let instalando: Promise<boolean> | null = null;

/** Deja listo el escáner de Google (lo descarga si falta). Devuelve si quedó listo. */
export function prepararEscanerGoogle(esperaMaxMs = 3 * 60_000): Promise<boolean> {
  if (!hayEscaner() || moduloListo) return Promise.resolve(moduloListo);
  instalando ??= (async () => {
    try {
      if ((await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()).available) return (moduloListo = true);
      const ok = await new Promise<boolean>((fin) => {
        let hecho = false;
        const terminar = (si: boolean) => { if (hecho) return; hecho = true; window.clearTimeout(reloj); void oyente.then((h) => h.remove()); fin(si); };
        const oyente = BarcodeScanner.addListener('googleBarcodeScannerModuleInstallProgress', (ev) => {
          if (ev.state === EstadoModulo.COMPLETED) terminar(true);
          else if (ev.state === EstadoModulo.FAILED || ev.state === EstadoModulo.CANCELED) terminar(false);
        });
        const reloj = window.setTimeout(() => terminar(false), esperaMaxMs);
        BarcodeScanner.installGoogleBarcodeScannerModule().catch((e) => terminar(/already installed/i.test(String(e?.message ?? e))));
      });
      moduloListo = ok || (await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()).available;
      return moduloListo;
    } catch {
      return false;
    } finally {
      instalando = null;
    }
  })();
  return instalando;
}

/** Lo baja solo apenas se entra y, si falla, lo reintenta a 1, 5, 15, 30 min y luego cada hora (o al volver el internet). */
export function vigilarEscanerGoogle(esperaReintento: (fallos: number) => number, primeraEspera = 20_000): () => void {
  if (!hayEscaner()) return () => {};
  let fallos = 0, vivo = true;
  let reloj: number | undefined;
  const intentar = async () => {
    window.clearTimeout(reloj);
    if (!vivo || moduloListo || navigator.onLine === false) return;
    if (await prepararEscanerGoogle()) return;
    fallos++;
    if (vivo) reloj = window.setTimeout(() => void intentar(), esperaReintento(fallos));
  };
  const conInternet = () => void intentar();
  reloj = window.setTimeout(() => void intentar(), primeraEspera);
  window.addEventListener('online', conInternet);
  return () => { vivo = false; window.clearTimeout(reloj); window.removeEventListener('online', conInternet); };
}

/** Abre la cámara y devuelve el código leído, o null si la persona cerró sin leer. */
export async function escanear(qr = false): Promise<string | null> {
  if (!hayEscaner()) return null;
  if (!(await prepararEscanerGoogle(60_000))) {
    throw new Error('El lector de códigos de Google todavía se está descargando (solo pasa la primera vez). Intente en un momento.');
  }
  const formatos = qr ? [BarcodeFormat.QrCode]
    : [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE, BarcodeFormat.Code128, BarcodeFormat.Code39, BarcodeFormat.Itf];
  const { barcodes } = await BarcodeScanner.scan({ formats: formatos, autoZoom: true });
  return barcodes[0]?.rawValue?.replace(/\s+/g, '') || null; // sin espacios ni saltos de línea
}

/** La persona no dio permiso de cámara (o Android ya no vuelve a preguntar). */
export class SinPermisoCamara extends Error {
  constructor() { super('Para escanear, la app necesita permiso para usar la cámara.'); }
}

/** Abre directo la pantalla de permisos de InvenLote (para cuando Android ya no pregunta). */
export async function abrirPermisos(): Promise<void> {
  await BarcodeScanner.openSettings();
}

const FORMATOS = [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE, BarcodeFormat.Code128, BarcodeFormat.Code39, BarcodeFormat.Itf];

/**
 * Escaneo seguido: la cámara queda abierta detrás de la app y avisa cada código que ve.
 * Devuelve la función para cerrarla. En el navegador (pruebas) no abre cámara: los códigos llegan por window.__codigo.
 */
// abrir y cerrar la cámara van en fila: así abrir-cerrar-abrir seguido (React lo hace en desarrollo) no se cruza
let fila: Promise<unknown> = Promise.resolve();
let turnoCamara = 0;
const enFila = <T,>(f: () => Promise<T>): Promise<T> => { const r = fila.then(f, f); fila = r.catch(() => {}); return r; };

/** Dónde está el código en la pantalla: las 4 esquinas en píxeles de la página (arriba-izq, arriba-der, abajo-der, abajo-izq). */
export type Esquinas = [number, number][];

/** Pasa las esquinas que da ML Kit (píxeles del celular) a píxeles de la página. */
export function esquinasEnPantalla(puntos: [number, number][] | undefined, densidad: number): Esquinas | null {
  if (!puntos || puntos.length !== 4 || !(densidad > 0)) return null;
  return puntos.map(([x, y]) => [x / densidad, y / densidad] as [number, number]);
}

/** El recuadro redondeado que encierra el código: centro, tamaño y giro (en grados, entre −45 y 45). */
export interface Recuadro { x: number; y: number; ancho: number; alto: number; giro: number }

/**
 * De las 4 esquinas al recuadro, como el de Google Lens: sirve con el código acostado, parado o inclinado.
 * El giro se deja siempre entre −45° y 45° (cambiando ancho por alto) para que al moverse no dé vueltas.
 */
export function recuadroDe(e: Esquinas): Recuadro {
  const dist = (a: [number, number], b: [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const x = (e[0][0] + e[1][0] + e[2][0] + e[3][0]) / 4;
  const y = (e[0][1] + e[1][1] + e[2][1] + e[3][1]) / 4;
  let ancho = (dist(e[0], e[1]) + dist(e[3], e[2])) / 2;
  let alto = (dist(e[0], e[3]) + dist(e[1], e[2])) / 2;
  let giro = (Math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0]) * 180) / Math.PI;
  while (giro > 45) { giro -= 90; [ancho, alto] = [alto, ancho]; }
  while (giro <= -45) { giro += 90; [ancho, alto] = [alto, ancho]; }
  return { x, y, ancho, alto, giro: Math.round(giro * 10) / 10 };
}

/**
 * Abre la cámara y la deja abierta. `alLeer` recibe cada código leído; `alVer` (opcional) recibe en cada cuadro
 * dónde están los códigos, para dibujar el recuadro que los sigue.
 */
export function abrirEscaneoSeguido(alLeer: (codigo: string) => void, alVer?: (codigos: { codigo: string; esquinas: Esquinas }[]) => void): Promise<() => Promise<void>> {
  return enFila(async () => {
    if (!hayEscaner()) {
      const w = window as unknown as { __codigo?: (c: string) => void; __ver?: typeof alVer };
      w.__codigo = alLeer;
      w.__ver = alVer;
      return () => enFila(async () => { if (w.__codigo === alLeer) { delete w.__codigo; delete w.__ver; } });
    }
    let { camera } = await BarcodeScanner.checkPermissions();
    if (camera !== 'granted') ({ camera } = await BarcodeScanner.requestPermissions());
    if (camera !== 'granted') throw new SinPermisoCamara();
    const yo = ++turnoCamara;
    document.documentElement.classList.add('escaneando');
    await BarcodeScanner.removeAllListeners();
    await BarcodeScanner.addListener('barcodesScanned', (r) => {
      if (alVer) {
        const d = window.devicePixelRatio || 1;
        alVer(r.barcodes.flatMap((b) => {
          const esquinas = esquinasEnPantalla(b.cornerPoints as [number, number][] | undefined, d);
          return esquinas && b.rawValue ? [{ codigo: b.rawValue, esquinas }] : [];
        }));
      }
      for (const b of r.barcodes) if (b.rawValue) alLeer(b.rawValue);
    });
    try {
      // más resolución: lee códigos pequeños o un poco lejos (si el celular no la tiene, usa la más cercana)
      await BarcodeScanner.startScan({ formats: FORMATOS, resolution: Resolution['1920x1080'] });
      // un poco de zoom desde el inicio: el celular se tiene a un palmo, la cámara enfoca bien y lee más rápido
      await ponerZoom(ZOOM_INICIAL).catch(() => {});
    } catch (e) {
      // la cámara no abrió (ocupada, error de ML Kit): se deja la app como estaba para que no quede en blanco
      document.documentElement.classList.remove('escaneando');
      await BarcodeScanner.removeAllListeners().catch(() => {});
      throw new Error(`No se pudo abrir la cámara: ${e instanceof Error ? e.message : e}`);
    }
    return () => enFila(async () => {
      if (yo !== turnoCamara) return; // ya la abrió otra pantalla: esta no la cierra
      document.documentElement.classList.remove('escaneando');
      await BarcodeScanner.removeAllListeners();
      await BarcodeScanner.stopScan().catch(() => {});
    });
  });
}

/** El zoom con que abre el escaneo seguido. */
export const ZOOM_INICIAL = 1.5;
let zoomMaximo: number | null = null;
/** Pone el zoom (sin pasarse de lo que permite la cámara). Devuelve el que quedó. */
export async function ponerZoom(veces: number): Promise<number> {
  if (!hayEscaner()) return veces;
  zoomMaximo ??= (await BarcodeScanner.getMaxZoomRatio()).zoomRatio;
  const z = Math.max(1, Math.min(veces, zoomMaximo || 1));
  await BarcodeScanner.setZoomRatio({ zoomRatio: z });
  return z;
}

export async function linternaDisponible(): Promise<boolean> {
  if (!hayEscaner()) return false;
  return (await BarcodeScanner.isTorchAvailable()).available;
}
export async function cambiarLinterna(): Promise<void> {
  await BarcodeScanner.toggleTorch();
}

/** Pito corto y vibración: «lo leí». Uno grave y doble vibración: «no está». */
export function avisarLectura(bien: boolean): void {
  try { navigator.vibrate?.(bien ? 60 : [80, 60, 80]); } catch { /* sin vibración */ }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (avisarLectura as unknown as { ctx?: AudioContext }).ctx ??= new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = bien ? 1760 : 330;
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (bien ? 0.09 : 0.25));
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (bien ? 0.1 : 0.26));
  } catch { /* sin sonido */ }
}
