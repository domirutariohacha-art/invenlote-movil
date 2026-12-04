import { describe, expect, it } from 'vitest';
import { megas, numeroDeVersion, versionNueva } from './actualizar';

const publicada = { tag_name: 'v17', name: 'InvenLote 1.17', body: 'quitar el fondo de las fotos', assets: [
  { name: 'InvenLote.apk', browser_download_url: 'https://github.com/x/y/releases/download/v17/InvenLote.apk', size: 13_000_000 }] };

describe('actualizar desde la app', () => {
  it('avisa solo si la publicada es más nueva que la instalada', () => {
    expect(versionNueva(16, publicada)).toMatchObject({ numero: 17, notas: 'quitar el fondo de las fotos', tamano: 13_000_000 });
    expect(versionNueva(17, publicada)).toBeNull();
    expect(versionNueva(18, publicada)).toBeNull();
    expect(versionNueva(1, { ...publicada, assets: [] })).toBeNull(); // sin APK no hay nada que bajar
    expect(versionNueva(1, { ...publicada, draft: true })).toBeNull();
  });
  it('lee el número de la versión', () => {
    expect(numeroDeVersion('v23')).toBe(23);
    expect(numeroDeVersion('23')).toBe(23);
    expect(numeroDeVersion('beta')).toBeNull();
    expect(megas(13_000_000)).toBe('12,4 MB');
  });
});
