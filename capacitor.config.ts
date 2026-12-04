import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'co.invenlote.app',
  appName: 'InvenLote',
  webDir: 'dist',
  plugins: {
    CapacitorSQLite: { androidIsEncryption: false },
    // el ícono pequeño de las notificaciones es el cubo de InvenLote (android/app/src/main/res/drawable/ic_stat_invenlote.xml)
    LocalNotifications: { smallIcon: 'ic_stat_invenlote', iconColor: '#005198' },
    // Edge-to-edge en Android: Capacitor mide las barras del sistema, el notch y el teclado (WindowInsetsCompat)
    // y deja las medidas en --safe-area-inset-* para el CSS. La app pinta debajo de las barras (viewport-fit=cover).
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover', style: 'DARK' },
    // «Entrar con Google»: no se incluye el SDK de Facebook (no se usa)
    SocialLogin: { providers: { google: true, facebook: false, apple: true, twitter: true } },
  },
};

export default config;
