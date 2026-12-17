import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  base: './',
  // Build stamp shown in the app so it is easy to see which version is running.
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + 'Z') },
  // One front door: / is the PROVEN app (sign in → Coaches App or Athlete App by role).
  // The Assessment has its own address, /assessment/ (also opened from the Coaches App).
  // /athlete/ stays as the same app so links already sent keep working.
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        assessment: path.resolve(__dirname, 'assessment/index.html'),
        athlete: path.resolve(__dirname, 'athlete/index.html'),
        coach: path.resolve(__dirname, 'coach/index.html'),
      },
    },
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
});

