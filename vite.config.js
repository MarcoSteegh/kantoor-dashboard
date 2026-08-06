import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: '/kantoor-dashboard/',
  define: {
    // Suppresses Lit's dev-mode warning; does not affect other behaviour
    'process.env.NODE_ENV': JSON.stringify('production')
  },
  server: {
    proxy: {
      '/kantoor-dashboard/api/sse.php': {
        target: 'http://localhost',
        changeOrigin: true,
        timeout: 0,       // geen proxy-timeout voor de SSE long-poll
        proxyTimeout: 0
      },
      '/kantoor-dashboard/api': {
        target: 'http://localhost',
        changeOrigin: true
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
});
