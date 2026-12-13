import adapter from '@sveltejs/adapter-node';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite-plus';

// `sveltekit()` is async and returns an array of plugins; await it so the
// config types stay simple.
const kit = await sveltekit({ adapter: adapter({ out: 'build' }) });

export default defineConfig({
  plugins: [...tailwindcss(), ...kit],
  // Dev server on 3000 to match the redirect URI the Tidal app registers
  // (http://localhost:3000/callback) and the default ORIGIN. Without this Vite
  // picks 5173 and an SSH tunnel pointed at 3000 resets the connection.
  server: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
  },
  // Bundle @tidal/core into the server output instead of leaving it external:
  // its `node:sqlite` import stays a Node builtin, and the runtime image needs
  // no workspace symlinks. Simpler Docker, same behaviour. `pg` stays external
  // because it is a normal runtime dependency (and has optional native bits).
  ssr: {
    noExternal: ['@tidal/core'],
    external: ['pg'],
  },
});
