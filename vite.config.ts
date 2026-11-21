import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Addons import bare 'three'; point it at the WebGPU build so only one core is bundled.
    alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
