import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // The edge functions import Supabase from JSR; tests of their pure logic get a stub.
      'jsr:@supabase/supabase-js@2': path.resolve(__dirname, './src/test/supabaseStub.ts'),
    },
  },
});
