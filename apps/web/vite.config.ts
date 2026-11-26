import adapter from '@sveltejs/adapter-node';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite-plus';

// `sveltekit()` is async and returns an array of plugins; await it so the
// config types stay simple.
const kit = await sveltekit({ adapter: adapter({ out: 'build' }) });

export default defineConfig({
  plugins: [...tailwindcss(), ...kit],
  // Bundle @tidal/core into the server output instead of leaving it external:
  // its `node:sqlite` import stays a Node builtin, and the runtime image needs
  // no workspace symlinks. Simpler Docker, same behaviour.
  ssr: {
    noExternal: ['@tidal/core'],
  },
});
