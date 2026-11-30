import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: { home: 'index.html', workspace: 'workspace.html', gate: 'gate.html', compare: 'compare.html' },
    },
  },
});
