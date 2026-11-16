import { defineConfig } from 'vite';

// Proxy-target voor de API. Lokaal (XAMPP) default 'http://localhost';
// in de Docker-omgeving via VITE_API_TARGET op 'http://php' te zetten.
const proxyTarget = process.env.VITE_API_TARGET || 'http://localhost';
const rewriteApiPrefix = process.env.VITE_API_PREFIX_REWRITE === 'true'
  ? (path) => path.replace(/^\/kantoor-dashboard/, '')
  : undefined;

export default defineConfig(() => ({
  root: '.',
  // index.html gebruikt relatieve paden (assets/main.ts), dus de prefix moet
  // in dev én in build gelijk zijn. Anders resolveert de dev-server ze naar
  // /kantoor-dashboard/assets/... , serveert het index.html als fallback en
  // loopt de dep-optimizer vast met een 504.
  base: '/kantoor-dashboard/',

  // Lit 3 bepaalt dev-mode via de 'development' export-conditie in zijn
  // package.json, niet via process.env.NODE_ENV. We vervangen alleen die
  // dev/prod-conditie door 'production'; 'module' en 'browser' blijven staan
  // zodat andere packages hun normale build krijgen.
  resolve: {
    conditions: ['module', 'browser', 'production']
  },
  server: {
    proxy: {
      '/kantoor-dashboard/api/sse.php': {
        target: proxyTarget,
        changeOrigin: true,
        rewrite: rewriteApiPrefix,
        timeout: 0,       // geen proxy-timeout voor de SSE long-poll
        proxyTimeout: 0
      },
      '/kantoor-dashboard/api': {
        target: proxyTarget,
        changeOrigin: true,
        rewrite: rewriteApiPrefix,
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/lit')) return 'lit';
          if (id.includes('node_modules/jszip') || id.includes('node_modules/pdf-lib') || id.includes('node_modules/qrcode')) return 'vendor';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js']
  }
}));
