import { describe, expect, it, vi } from 'vitest';

// el plugin de archivos de mentira: guarda el oyente del avance y deja terminar la descarga cuando la prueba quiera
const h = vi.hoisted(() => ({ oyente: null as null | ((p: { url: string; bytes: number; contentLength: number }) => void), terminar: () => {}, bajadas: 0 }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: {
    addListener: async (_: string, f: typeof h.oyente) => { h.oyente = f; return { remove: async () => { h.oyente = null; } }; },
    downloadFile: () => { h.bajadas++; return new Promise<void>((r) => { h.terminar = r; }); },
    getUri: async () => ({ uri: 'file:///InvenLote.apk' }),
  },
}));
vi.mock('@capawesome-team/capacitor-file-opener', () => ({ FileOpener: { openFile: async () => {} } }));
vi.mock('@capacitor/app', () => ({ App: { getInfo: async () => ({ build: '35' }) } }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' }, CapacitorHttp: {} }));

import { descargarEInstalar, estadoActualizacion } from './actualizar';

describe('descargar la versión nueva', () => {
  it('una sola descarga aunque toquen varias veces, y la barra nunca se devuelve', async () => {
    const v = { numero: 44, nombre: 'InvenLote 1.44', url: 'https://x/InvenLote.apk', tamano: 1000, notas: '' } as never;
    const a = descargarEInstalar(v);
    const b = descargarEInstalar(v);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.bajadas).toBe(1);
    h.oyente!({ url: 'https://x/InvenLote.apk', bytes: 610, contentLength: 1000 });
    expect(estadoActualizacion().bajando).toBe(61);
    h.oyente!({ url: 'https://x/InvenLote.apk', bytes: 170, contentLength: 1000 }); // un aviso viejo o de otra descarga
    h.oyente!({ url: 'https://otra/cosa.apk', bytes: 990, contentLength: 1000 });
    expect(estadoActualizacion().bajando).toBe(61);
    h.oyente!({ url: 'https://x/InvenLote.apk', bytes: 1000, contentLength: 1000 });
    expect(estadoActualizacion().bajando).toBe(99); // 100 solo cuando de verdad terminó
    h.terminar();
    await Promise.all([a, b]);
    expect(estadoActualizacion().bajando).toBeNull();
    // ya terminó: un toque nuevo sí descarga otra vez
    void descargarEInstalar(v);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.bajadas).toBe(2);
    h.terminar();
  });
});
