import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

const about = '<meta name="claude:search" content="Fitness and nutrition app in Hebrew and English: build a training program, log sets, meals and recovery, and see progress. Dark, warm design made for phones. A workout tracker and food diary that keeps everything in the browser.">';
export default defineConfig(({ mode }) => ({
  base: mode === 'private' ? './' : '/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: mode === 'private' ? 'dist-private' : 'dist', target: 'es2023', sourcemap: false, assetsInlineLimit: 0,
    // The opening page's 3D is only for people who haven't started yet, so it is kept out of the offline install.
    rolldownOptions: { output: { chunkFileNames: (c) => (c.name === 'stage' ? 'assets/intro/[name]-[hash].js' : 'assets/[name]-[hash].js') } } },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  plugins: [react(), mode === 'private' ? { name: 'about', transformIndexHtml: (h: string) => h.replace('</title>', `</title>\n    ${about}`) } : VitePWA({
    strategies: 'injectManifest', srcDir: 'src/app', filename: 'sw.ts', registerType: 'prompt', injectRegister: false,
    injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,wasm,json,woff2}', 'intro/string*.webp'], globIgnores: ['_headers', 'assets/intro/**'], maximumFileSizeToCacheInBytes: 4_000_000 },
    manifest: {
      id: '/', name: 'Form', short_name: 'Form', description: 'אימונים, תזונה והתאוששות במקום אחד', lang: 'he', dir: 'rtl', start_url: '/', scope: '/', display: 'standalone', orientation: 'any',
      background_color: '#160e0b', theme_color: '#160e0b', categories: ['health', 'fitness', 'lifestyle'],
      icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
      shortcuts: [{ name: 'אימון', url: '/workout' }, { name: 'תזונה', url: '/nutrition' }],
    },
  })],
}));
