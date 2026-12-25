import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs, so the same build works at https://you.github.io/ANY-REPO-NAME/,
  // on a custom domain, or in a subfolder. No repo name to keep in sync.
  base: './',
  build: {
    // three.js is about 500 kB before gzip; that is expected here.
    chunkSizeWarningLimit: 700,
  },
  test: { include: ['tests/**/*.test.js'] },
});
