import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// `--mode desktop` builds the bundle that ships inside the Electron app (no service worker).
// The web build is served from ryanbarnal.com/uma-farm/app/, so every path is relative.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    outDir: mode === 'desktop' ? 'dist-desktop' : 'dist',
    emptyOutDir: true,
    // Both builds carry the user manual (manual/); the web build also has the standalone farm tools page (tools/).
    rollupOptions: { input: mode === 'desktop' ? { main: 'index.html', manual: 'manual/index.html' } : { main: 'index.html', tools: 'tools/index.html', manual: 'manual/index.html' } },
  },
  // Polling, because file-change events don't arrive from network or mapped drives (Z:).
  server: { port: 5178, watch: { usePolling: true, interval: 300 } },
  plugins: [
    VitePWA({
      disable: mode === 'desktop',
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'favicon.svg', 'mark.svg', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Uma Farm',
        short_name: 'Uma Farm',
        description: 'Farm cost and profit tracker.',
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: '#ffffff',
        theme_color: '#111111',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'] },
    }),
  ],
}));
