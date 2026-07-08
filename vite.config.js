import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: '/kantoor-dashboard/',
  server: {
    proxy: {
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
