# tidal-scrobbler

Versión web self-hosted de [`tidal_scrobbler_cli`](../tidal_scrobbler_cli), más el
CLI original migrado sobre el mismo núcleo.

Limpia tu playlist de Tidal con tu historial real de Last.fm / ListenBrainz y
deja en una cola de revisión los tracks ambiguos.

> Uso personal y **no comercial**. Requiere que crees tu propia aplicación en
> [developer.tidal.com](https://developer.tidal.com). No está afiliado a TIDAL.

## Estructura

```
packages/core   Lógica pura: matching, Tidal (puerto real + falso), SQLite, fixtures
apps/cli        El CLI, sobre @tidal/core
apps/web        SvelteKit 3 + adapter-node
```

## Toolchain

- **pnpm 12** como gestor de paquetes (workspaces)
- **Vite+ (`vp`)** para dev, build, test, lint, format y tareas
- **Svelte 5** + **SvelteKit 3** + **Tailwind 4**
- **TypeScript 6** (SvelteKit necesita el compilador JS; TS 7 es el nativo)

## Instalación

```bash
corepack enable
pnpm install
pnpm build
vp test
vp check
```

## CLI

```bash
cd apps/cli
cp .env.example .env      # rellena TIDAL_CLIENT_ID/SECRET y el historial
pnpm oauth                # autoriza Tidal y guarda los tokens en .env
pnpm check                # valida la configuración
pnpm start                # importa historial y limpia la playlist
```

Comandos opcionales:

```bash
pnpm migrate              # añade beatport_pending.txt a la playlist
pnpm migrate -- --dry-run
pnpm beatport             # top-100 de Beatport -> beatport_pending.txt
```

## Web

```bash
pnpm dev                  # desarrollo en http://localhost:3000
# o producción:
docker compose up -d      # http://localhost:3000
```

El primer arranque muestra una pantalla **first run**: pide un token (impreso en
la consola o en `docker compose logs`) y la contraseña que quieras. Se guarda un
hash `scrypt` en la base de datos; no hay contraseña en el entorno. Si prefieres
fijarla desde fuera, `AUTH_PASSWORD` sigue funcionando y tiene prioridad. La
contraseña se puede cambiar luego en **Settings → Password**, que además cierra
la sesión en los demás navegadores.

Beatport top-100: abre **Beatport** en el menú, guarda tu login de Beatport
(usuario y contraseña, cifrados en la base de datos) y pega una o varias URLs
`/genre/<nombre>/<id>/top-100`. Se descargan, se deduplican y se omiten las que
ya escuchaste o ya están en la playlist; el resto pasa por la misma búsqueda en
Tidal y cola de revisión que un import manual. Al ejecutar **Clean playlist**,
los items de Review cuyo tema ya esté en el historial se descartan solos.

Iconos: el web usa [`@lucide/svelte`](https://lucide.dev). Importa el icono
suelto (`import { Settings } from '@lucide/svelte'`), nunca el namespace, y
marca el SVG decorativo con `aria-hidden="true"`; el nombre accesible va en el
botón o enlace.

Modo demo, con datos de ejemplo y sin tocar tu cuenta:

```bash
docker compose -f docker-compose.demo.yml up -d
```

## Estado

| Fase                                                | Estado |
| --------------------------------------------------- | ------ |
| 1. core/matching                                    | ✅     |
| 2. core/storage + seed demo                         | ✅     |
| 3. core/tidal (puerto, cliente real y falso, OAuth) | ✅     |
| 4. CLI sobre el core                                | ✅     |
| 5. SvelteKit + Docker + modo demo                   | ✅     |
| 6. Wizard + OAuth en la web                         | ✅     |
| 7. Jobs + SSE + dashboard                           | ✅     |
| 8. Import + cola de revisión                        | ✅     |

Plan completo: `~/.opencode/plan/tidal-web-plan.md`

## Diferencias con el CLI original

- La limpieza borra **todas** las ocurrencias de un track escuchado o duplicado
  en una sola pasada. El original deduplicaba por id de track y necesitaba
  varias ejecuciones.
- `npm run setup` (wizard interactivo) y `migrate-to-supabase` no se han
  portado: el primero lo sustituye el wizard web y el segundo no aplica a una
  instalación single-user con SQLite.
