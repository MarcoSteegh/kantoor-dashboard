import { defineConfig } from 'vite';

// Proxy-target voor de API. Lokaal (XAMPP) default 'http://localhost';
// in de Docker-omgeving via VITE_API_TARGET op 'http://php' te zetten.
const proxyTarget = process.env.VITE_API_TARGET || 'http://localhost';
const rewriteApiPrefix = process.env.VITE_API_PREFIX_REWRITE === 'true'
  ? (path) => path.replace(/^\/kantoor-dashboard/, '')
  : undefined;

export default defineConfig(({ command }) => ({
  root: '.',
  base: command === 'build' ? '/kantoor-dashboard/' : '/',

  define: {
    // Suppresses Lit's dev-mode warning; does not affect other behaviour
    'process.env.NODE_ENV': JSON.stringify('production')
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
    modulePreload: false
  },
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js']
  }
}));
