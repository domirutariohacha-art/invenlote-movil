import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'co.invenlote.app',
  appName: 'InvenLote',
  webDir: 'dist',
  plugins: {
    CapacitorSQLite: { androidIsEncryption: false },
  },
};

export default config;
