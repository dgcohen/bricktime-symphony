import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Two builds from the same source:
//   vite build                 the site, as separate files, for GitHub Pages
//   vite build --mode app      one self-contained .html, for the phone app to carry
export default defineConfig(({ mode }) => ({
  // Relative asset URLs, so the same build works at https://you.github.io/ANY-REPO-NAME/,
  // on a custom domain, or in a subfolder. No repo name to keep in sync.
  base: './',
  // The app build is one file: nothing from public/ needs to travel with it.
  publicDir: mode === 'app' ? false : 'public',
  plugins: mode === 'app' ? [viteSingleFile(), {
    // The app carries one file and nothing else, so drop the links to the icons
    // and the web manifest: the phone app has its own, and these would only 404.
    name: 'drop-page-links',
    transformIndexHtml: (html) => html.replace(/\s*<link rel="(icon|manifest|apple-touch-icon)"[^>]*>/g, ''),
  }] : [],
  build: {
    // three.js is about 500 kB before gzip; that is expected here.
    chunkSizeWarningLimit: 700,
    // The app build has nowhere to fetch a second file from, so the font and the
    // script go inside the page itself.
    assetsInlineLimit: mode === 'app' ? 10_000_000 : 4096,
  },
  test: { include: ['tests/**/*.test.js'] },
}));
