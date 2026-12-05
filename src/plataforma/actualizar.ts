// Actualizar InvenLote desde la misma app: se busca la última versión publicada en GitHub, se descarga el APK
// y se abre el instalador de Android (Android siempre pide que la persona toque «Instalar»).
import { useSyncExternalStore } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { App as AppCap } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import { URL_ULTIMA, URL_VERSION, versionNueva, type Publicada, type VersionNueva } from '../nucleo/actualizar';

export const puedeActualizarse = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export interface EstadoActualizacion {
  /** Número de la versión instalada (null mientras se lee o fuera del celular). */
  instalada: number | null;
  nueva: VersionNueva | null;
  buscando: boolean;
  /** 0 a 100 mientras se descarga. */
  bajando: number | null;
  problema: string | null;
  /** Ya se buscó y no hay nada nuevo. */
  alDia: boolean;
}
let estado: EstadoActualizacion = { instalada: null, nueva: null, buscando: false, bajando: null, problema: null, alDia: false };
const oyentes = new Set<() => void>();
const poner = (c: Partial<EstadoActualizacion>) => { estado = { ...estado, ...c }; for (const o of oyentes) o(); };
export const usarActualizacion = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => estado);
export const estadoActualizacion = () => estado;

export async function versionInstalada(): Promise<number | null> {
  if (!puedeActualizarse()) return null;
  try {
    const n = Number((await AppCap.getInfo()).build);
    poner({ instalada: Number.isFinite(n) ? n : null });
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}

/** La última versión publicada: primero version.json (sin límite), si no existe, la API de GitHub. */
async function leerPublicada(): Promise<Publicada | 'ninguna'> {
  try {
    const r = await CapacitorHttp.get({ url: `${URL_VERSION}?t=${Date.now()}`, connectTimeout: 15_000, readTimeout: 15_000 });
    if (r.status === 200) return (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as Publicada;
  } catch { /* se prueba con la API */ }
  const r = await CapacitorHttp.get({ url: URL_ULTIMA, headers: { Accept: 'application/vnd.github+json' }, connectTimeout: 15_000, readTimeout: 15_000 });
  if (r.status === 404) return 'ninguna';
  if (r.status !== 200) throw new Error(`GitHub respondió ${r.status}`);
  return (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as Publicada;
}

/** Busca si hay una versión más nueva. Sin internet no pasa nada (se busca otro rato). */
export async function buscarVersionNueva(): Promise<VersionNueva | null> {
  if (!puedeActualizarse() || estado.buscando) return estado.nueva;
  poner({ buscando: true, problema: null });
  try {
    const instalada = await versionInstalada();
    const publicada = await leerPublicada();
    if (publicada === 'ninguna') { poner({ nueva: null, alDia: true }); return null; } // todavía no hay versiones publicadas
    const nueva = instalada === null ? null : versionNueva(instalada, publicada);
    poner({ nueva, alDia: !nueva });
    return nueva;
  } catch {
    poner({ problema: 'No se pudo revisar si hay una versión nueva (¿hay internet?).' });
    return null;
  } finally {
    poner({ buscando: false });
  }
}

/** Descarga el APK nuevo y abre el instalador de Android. */
export async function descargarEInstalar(v: VersionNueva): Promise<void> {
  poner({ bajando: 0, problema: null });
  const oyente = await Filesystem.addListener('progress', (p) => {
    const total = p.contentLength > 0 ? p.contentLength : v.tamano;
    if (total > 0) poner({ bajando: Math.min(100, Math.round((p.bytes / total) * 100)) });
  });
  try {
    const nombre = `InvenLote-${v.numero}.apk`;
    await Filesystem.downloadFile({ url: v.url, path: nombre, directory: Directory.Cache, progress: true });
    const { uri } = await Filesystem.getUri({ path: nombre, directory: Directory.Cache });
    poner({ bajando: 100 });
    await FileOpener.openFile({ path: uri, mimeType: 'application/vnd.android.package-archive' });
  } catch (e) {
    poner({ problema: `No se pudo descargar la versión nueva: ${e instanceof Error ? e.message : e}` });
    throw e;
  } finally {
    void oyente.remove();
    poner({ bajando: null });
  }
}
