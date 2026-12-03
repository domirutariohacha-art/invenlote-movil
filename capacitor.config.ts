import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'co.invenlote.app',
  appName: 'InvenLote',
  webDir: 'dist',
  plugins: {
    CapacitorSQLite: { androidIsEncryption: false },
    // Edge-to-edge en Android: Capacitor mide las barras del sistema, el notch y el teclado (WindowInsetsCompat)
    // y deja las medidas en --safe-area-inset-* para el CSS. La app pinta debajo de las barras (viewport-fit=cover).
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover', style: 'DARK' },
  },
};

export default config;
