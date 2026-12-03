// Barras del sistema (Android edge-to-edge): iconos claros arriba (sobre el azul) y oscuros abajo (sobre el blanco del menú).
// Las medidas de las barras, el notch y el teclado las pone Capacitor en las variables CSS --safe-area-inset-*.
import { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';

export async function prepararBarras(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await SystemBars.setStyle({ style: SystemBarsStyle.Dark, bar: SystemBarType.StatusBar });
  await SystemBars.setStyle({ style: SystemBarsStyle.Light, bar: SystemBarType.NavigationBar });
}
