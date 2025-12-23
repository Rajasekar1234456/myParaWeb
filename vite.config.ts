import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import svgr from 'vite-plugin-svgr';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), svgr()],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    host: true,
    allowedHosts: [
      '0.0.0.0',
      'localhost',
      '127.0.0.1',
      '192.168.1.9',
      'https://5a30495db443.ngrok-free.app',
      'lexy-ke.azurewebsites.net',
      'lexyke.z13.web.core.windows.net',
      'lexy-dev-api.azurewebsites.net',
      'lexydev.z13.web.core.windows.net',
      'mypara-prod-app-seasia.azurewebsites.net',
      'lexykeuicdnapi.azureedge.net',
      'mypara-api-afd-endpoint-d4bkd4dbhxanf5d4.z03.azurefd.net',
      '.ngrok-free.app',
      '.ngrok.io',
    ],
    // https: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'terser', // explicitly use Terser
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
      mangle: true,
    },
  },
});
