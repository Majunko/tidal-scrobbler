import adapter from '@sveltejs/adapter-node';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      adapter: adapter({ out: 'build' }),
    }),
  ],
  // Bundle @tidal/core into the server output instead of leaving it external:
  // its `node:sqlite` import stays a Node builtin, and the runtime image needs
  // no workspace symlinks. Simpler Docker, same behaviour.
  ssr: {
    noExternal: ['@tidal/core'],
  },
});
