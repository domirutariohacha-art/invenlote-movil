// Leer códigos de barras con la cámara (Google ML Kit). Solo en el celular.
import { Capacitor } from '@capacitor/core';
import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';

export const hayEscaner = () => Capacitor.isNativePlatform();

/** Abre la cámara y devuelve el código leído, o null si la persona cerró sin leer. */
export async function escanear(qr = false): Promise<string | null> {
  if (!hayEscaner()) return null;
  const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
  if (!available) {
    await BarcodeScanner.installGoogleBarcodeScannerModule();
    throw new Error('Se está instalando el lector de códigos de Google. Intente de nuevo en un minuto.');
  }
  const formatos = qr ? [BarcodeFormat.QrCode]
    : [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE, BarcodeFormat.Code128];
  const { barcodes } = await BarcodeScanner.scan({ formats: formatos, autoZoom: true });
  return barcodes[0]?.rawValue ?? null;
}
