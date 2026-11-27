import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // base './' = all asset links are RELATIVE (./assets/index-abc.js).
  // Needed because on Floci the site lives under a sub-path:
  //   http://localhost:4566/campus-marketplace-web/index.html
  // With the default '/', the browser would look for /assets/... and get 404.
  base: './',
  server: { port: 5173 },
});
