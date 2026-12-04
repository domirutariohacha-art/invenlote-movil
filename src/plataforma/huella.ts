// Entrar con la huella (o con el rostro, o con el patrón/PIN del propio celular) usando el sistema de Android.
import { Capacitor } from '@capacitor/core';
import { BiometryType, NativeBiometric } from '@capgo/capacitor-native-biometric';

/** true si este celular tiene huella, rostro o bloqueo de pantalla para usar. */
export async function hayHuella(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const r = await NativeBiometric.isAvailable({ useFallback: true });
    return r.isAvailable || r.deviceIsSecure;
  } catch {
    return false;
  }
}

/** Pide la huella. true si la persona se identificó; false si canceló o falló. */
export async function pedirHuella(nombre: string): Promise<boolean> {
  try {
    await NativeBiometric.verifyIdentity({
      title: 'Entrar a InvenLote',
      subtitle: nombre,
      description: 'Ponga el dedo o use el bloqueo de su celular',
      allowedBiometryTypes: [BiometryType.FINGERPRINT, BiometryType.FACE_AUTHENTICATION, BiometryType.IRIS_AUTHENTICATION, BiometryType.DEVICE_CREDENTIAL],
    });
    return true;
  } catch {
    return false;
  }
}
