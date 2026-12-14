import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// base relative : fonctionne sur GitHub Pages quel que soit le nom du dépôt.
export default defineConfig({
  base: './',
  plugins: [preact()],
  test: { environment: 'node' },
} as any);
