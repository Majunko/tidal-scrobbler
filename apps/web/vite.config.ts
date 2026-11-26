import adapter from '@sveltejs/adapter-node';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      adapter: adapter({ out: 'build' }),
    }),
  ],
  // @tidal/core ships compiled JS that imports node:sqlite; keep it external so
  // Vite never tries to bundle a Node builtin into the SSR graph.
  ssr: {
    external: ['@tidal/core'],
  },
});
