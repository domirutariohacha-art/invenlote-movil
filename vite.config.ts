import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // pagina instalable en el computador; en el celular (APK) no se registra
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      manifest: {
        name: 'InvenLote',
        short_name: 'InvenLote',
        description: 'La caja de su tienda. Vende aunque no haya internet.',
        lang: 'es',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#F2F4F7',
        theme_color: '#003A73',
        icons: [
          { src: 'iconos-web/icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'iconos-web/icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'iconos-web/icono-mascara-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  base: './',
  // dos páginas: la caja (index.html) y la página pública de cada tienda (tienda.html → /t/<nombre>)
  build: { rollupOptions: { input: { main: 'index.html', tienda: 'tienda.html' } } },
});
