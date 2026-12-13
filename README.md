# tidal-scrobbler

Self-hosted web version of [`tidal_scrobbler_cli`](../tidal_scrobbler_cli), plus
the original CLI migrated onto the same core.

Clean your Tidal playlist using your real Last.fm / ListenBrainz history and
leave ambiguous tracks in a review queue.

> Personal, **non-commercial** use. You need to create your own app at
> [developer.tidal.com](https://developer.tidal.com). Not affiliated with TIDAL.

## Structure

```
packages/core   Pure logic: matching, Tidal (real + fake port), SQLite/PostgreSQL, fixtures
apps/cli        The CLI, on top of @tidal/core
apps/web        SvelteKit 3 + adapter-node
```

## Toolchain

- **pnpm 12** as the package manager (workspaces)
- **Vite+ (`vp`)** for dev, build, test, lint, format and tasks
- **Svelte 5** + **SvelteKit 3** + **Tailwind 4**
- **TypeScript 6** (SvelteKit needs the JS compiler; TS 7 is the native one)

## Installation

```bash
corepack enable
pnpm install
pnpm build
vp test
vp check
```

The Postgres suite is opt-in: set `TEST_DATABASE_URL` to a test database and it
runs with the rest.

```bash
TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/tidal_test pnpm test
```

## CLI

```bash
cd apps/cli
cp .env.example .env      # fill in TIDAL_CLIENT_ID/SECRET and the history source
pnpm oauth                # authorize Tidal and save the tokens in .env
pnpm check                # validate the configuration and test the database
pnpm start                # import history and clean the playlist
```

Optional commands:

```bash
pnpm migrate              # add beatport_pending.txt to the playlist
pnpm migrate -- --dry-run
pnpm beatport             # Beatport top-100 -> beatport_pending.txt
```

The CLI uses the same `DB_BACKEND`/`DATABASE_URL` as the web app. With
`DB_BACKEND=supabase` it shares the database with the web app; with `sqlite`
(default) it works on the local file.

## Databases

SQLite is the default and requires nothing:

```env
DB_BACKEND=sqlite
SCROBBLE_DATABASE_NAME=./data/scrobbles.db
```

For self-hosted PostgreSQL or Supabase, use a normal connection string:

```env
DB_BACKEND=postgres        # 'supabase' is an alias
DATABASE_URL=postgresql://user:pass@host:5432/db?sslmode=require
# or, for Supabase:
SUPABASE_DB_URL=postgresql://postgres.<ref>:<pass>@...pooler.supabase.com:5432/postgres
DATABASE_SSL=verify-full   # require | verify-full | disable
```

The Supabase pooler uses its own self-signed root CA. To use `verify-full` with
Supabase, save the root to `data/supabase-root-2021.pem` and set
`NODE_EXTRA_CA_CERTS` to that path. See `docs/DEPLOY.md`.

The schema is created automatically on first boot (`ensureSchema`). The web
wizard persists the choice in `data/bootstrap.json` (configurable with
`DB_BOOTSTRAP_FILE`); `DB_BACKEND` in the environment takes precedence. You can
also test the connection from **Settings → Database**. To move existing SQLite
data to PostgreSQL:

```bash
SCROBBLE_DATABASE_NAME=./data/scrobbles.db \
DATABASE_URL=postgresql://... \
pnpm migrate:postgres -- --dry-run

# drop --dry-run to write the rows
```

The migration copies `tracks`, `cursors`, `config`, `secrets` and `import_items`.
`secrets` are copied as ciphertext: you need the same `data/secret.key` to read
them. The old CLI (`../tidal_scrobbler_cli`) keeps its own database and REST
adapter; it does not share tables with this one.

## Web

```bash
pnpm dev                  # development at http://localhost:3000
# or production:
docker compose up -d      # http://localhost:3000
```

On first boot a **first run** screen appears: first choose SQLite or PostgreSQL
(with a connection test and schema creation), then enter the token (printed in
the console or `docker compose logs`) and the password you want. A `scrypt` hash
is stored in the database; there is no password in the environment. If you prefer
to set it from outside, `AUTH_PASSWORD` still works and takes precedence. You can
change the password later in **Settings → Password**, which also signs out the
other browsers.

The Tidal callback is `TIDAL_REDIRECT_URI` (defaults to `$ORIGIN/callback`).
Register that exact value in the Tidal developer dashboard; Tidal accepts
multiple URIs, so you can keep `http://localhost:3000/callback` for local
development and add your public `https://.../callback` for production.

Beatport top-100: open **Beatport** in the menu, save your Beatport login
(username and password, encrypted in the database) and paste one or more
`/genre/<name>/<id>/top-100` URLs. They are downloaded, deduplicated, and tracks
you already listened to or that are already on the playlist are skipped; the rest
go through the same Tidal search and review queue as a manual import. When you run
**Clean playlist**, Review items whose track is already in your history are
dropped automatically.

Icons: the web app uses [`@lucide/svelte`](https://lucide.dev). Import the
individual icon (`import { Settings } from '@lucide/svelte'`), never the
namespace, and mark decorative SVGs with `aria-hidden="true"`; the accessible
name goes on the button or link.

Privacy: the app ships `robots.txt`, `noindex` meta tags and `X-Robots-Tag`
headers so search engines and AI crawlers do not index it. That stops compliant
crawlers, not humans: see `docs/DEPLOY.md` for the remaining exposure (TLS
Certificate Transparency logs, public URLs) and the access-proxy options.

Demo mode, with sample data and without touching your account:

```bash
docker compose -f docker-compose.demo.yml up -d
```

## Status

| Phase                                             | Status |
| ------------------------------------------------- | ------ |
| 1. core/matching                                  | ✅     |
| 2. core/storage + demo seed                       | ✅     |
| 3. core/tidal (port, real and fake client, OAuth) | ✅     |
| 4. CLI on top of the core                         | ✅     |
| 5. SvelteKit + Docker + demo mode                 | ✅     |
| 6. Web wizard + OAuth                             | ✅     |
| 7. Jobs + SSE + dashboard                         | ✅     |
| 8. Import + review queue                          | ✅     |

Full plan: `~/.opencode/plan/tidal-web-plan.md`

## Differences from the original CLI

- Cleanup removes **all** occurrences of a listened or duplicate track in one
  pass. The original deduplicated by track id and needed several runs.
- The original interactive wizard is replaced by the web first-run screen and
  the CLI's `DB_BACKEND`/`DATABASE_URL` variables.
- `migrate-to-supabase` is replaced by `pnpm migrate:postgres`, which also copies
  `config`, `secrets` and `import_items` in addition to tracks and cursors.
- The old CLI still uses Supabase REST and its own database; this installation
  uses the PostgreSQL protocol and can share a database between the web app and
  `apps/cli`.
