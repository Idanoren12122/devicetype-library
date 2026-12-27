import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2023', sourcemap: false, assetsInlineLimit: 0 },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  plugins: [react(), VitePWA({
    strategies: 'injectManifest', srcDir: 'src/app', filename: 'sw.ts', registerType: 'prompt', injectRegister: false,
    injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,wasm,json}'], globIgnores: ['_headers'], maximumFileSizeToCacheInBytes: 4_000_000 },
    manifest: {
      id: '/', name: 'Meitar', short_name: 'Meitar', description: 'אימונים, תזונה והתאוששות במקום אחד', lang: 'he', dir: 'rtl', start_url: '/', scope: '/', display: 'standalone', orientation: 'any',
      background_color: '#f3f3f6', theme_color: '#f3f3f6', categories: ['health', 'fitness', 'lifestyle'],
      icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
      shortcuts: [{ name: 'אימון', url: '/workout' }, { name: 'תזונה', url: '/nutrition' }],
    },
  })],
});
