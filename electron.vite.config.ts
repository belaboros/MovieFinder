import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig(({ mode }) => {
  // `npm run build:test` adds the test server. Release builds must not contain it.
  const define = { __TEST_BUILD__: JSON.stringify(mode === 'test') };
  return {
    main: {
      define,
      build: {
        externalizeDeps: false,
        rollupOptions: { input: { index: 'src/main/index.ts' }, external: ['electron'] },
      },
    },
    preload: {
      build: {
        externalizeDeps: false,
        rollupOptions: {
          input: { preload: 'src/bridge/preload.ts' },
          external: ['electron'],
          // A sandboxed window only accepts a CommonJS preload script.
          output: { format: 'cjs', entryFileNames: '[name].cjs' },
        },
      },
    },
    renderer: {
      root: 'src/ui',
      plugins: [react()],
      build: { assetsInlineLimit: 0, rollupOptions: { input: 'src/ui/index.html' } },
    },
  };
});
