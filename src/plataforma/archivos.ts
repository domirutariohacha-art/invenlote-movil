// Mandar un archivo (imagen del comprobante, Excel) por WhatsApp u otra app. En el navegador se descarga.
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function aBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function compartirArchivo(nombre: string, bytes: Uint8Array, tipo: string, titulo: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: nombre, data: aBase64(bytes), directory: Directory.Cache });
    await Share.share({ title: titulo, files: [uri], dialogTitle: titulo });
    return;
  }
  const archivo = new File([bytes as BlobPart], nombre, { type: tipo });
  if (navigator.canShare?.({ files: [archivo] })) {
    await navigator.share({ title: titulo, files: [archivo] });
    return;
  }
  const url = URL.createObjectURL(archivo);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Abre el selector de archivos y devuelve los bytes del que se escoja (o null si se cancela). */
export function escogerArchivo(aceptar: string): Promise<{ nombre: string; bytes: Uint8Array } | null> {
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = aceptar;
    input.onchange = async () => {
      const f = input.files?.[0];
      ok(f ? { nombre: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
    };
    input.oncancel = () => ok(null);
    input.click();
  });
}
