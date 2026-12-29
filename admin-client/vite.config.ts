import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
  // @maralink/shared is a linked CommonJS workspace package; include it in the
  // CommonJS transform so Rollup can resolve its re-exports.
  build: {
    commonjsOptions: {
      include: [/shared[\\/]dist/, /node_modules/],
    },
  },
  optimizeDeps: {
    include: ['@maralink/shared'],
  },
});
