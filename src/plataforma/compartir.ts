// Compartir texto (comprobante, código) por WhatsApp u otra app.
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

export async function compartirTexto(titulo: string, texto: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Share.share({ title: titulo, text: texto, dialogTitle: titulo });
  } else if (navigator.share) {
    await navigator.share({ title: titulo, text: texto });
  } else {
    await navigator.clipboard.writeText(texto);
  }
}
