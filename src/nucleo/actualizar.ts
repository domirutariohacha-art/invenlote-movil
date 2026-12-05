// Actualizar la app desde la misma app: cada APK que arma GitHub queda publicado como una versión (v16, v17…).
// Aquí solo se decide si la publicada es más nueva que la instalada.

export const REPO = 'domirutariohacha-art/invenlote-movil';
/** Archivo que publica cada versión junto al APK. Se lee por el enlace de descarga: no gasta consultas de la API. */
export const URL_VERSION = `https://github.com/${REPO}/releases/latest/download/version.json`;
/** Respaldo (versiones viejas sin version.json). La API de GitHub solo deja ~60 consultas por hora por internet. */
export const URL_ULTIMA = `https://api.github.com/repos/${REPO}/releases/latest`;

export interface VersionNueva {
  /** El número de la versión (el que sube con cada APK). */
  numero: number;
  nombre: string;
  /** Qué trae (el mensaje del cambio). */
  notas: string;
  url: string;
  /** Tamaño del APK en bytes. */
  tamano: number;
}

/** Lo que responde GitHub de la última versión publicada (solo lo que se usa). */
export interface Publicada {
  tag_name?: string;
  name?: string;
  body?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  assets?: { name?: string; browser_download_url?: string; size?: number }[];
}

/** «v17» → 17. */
export function numeroDeVersion(tag: string | undefined): number | null {
  const m = /^v?(\d+)$/.exec((tag ?? '').trim());
  return m ? Number(m[1]) : null;
}

/** La versión publicada si es más nueva que la instalada (`instalada` = número de la app); si no, null. */
export function versionNueva(instalada: number, p: Publicada): VersionNueva | null {
  const numero = numeroDeVersion(p.tag_name);
  if (numero === null || p.draft || p.prerelease || !(numero > instalada)) return null;
  const apk = p.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk') && a.browser_download_url);
  if (!apk) return null;
  return { numero, nombre: p.name || `InvenLote 1.${numero}`, notas: (p.body ?? '').trim(), url: apk.browser_download_url!, tamano: apk.size ?? 0 };
}

/** «12,4 MB». */
export const megas = (bytes: number) => `${(bytes / 1_048_576).toFixed(1).replace('.', ',')} MB`;
