# Deployment

## Docker (recommended)

```bash
docker compose up -d
```

Open <http://localhost:3000>. On first boot the **first run** screen appears:

1. Choose SQLite (default) or PostgreSQL. If you choose PostgreSQL, paste the
   connection string; the app tests the connection and creates the schema.
2. `docker compose logs app` prints the setup token.
3. Paste the token, choose a password (at least 10 characters), and confirm.
4. The password is stored as a `scrypt` hash in the chosen database; the token
   is no longer used.

The choice is persisted in `data/bootstrap.json` (mode `0600`). If you set
`DB_BACKEND` in the environment, it takes precedence over that file.

You can change the password later in **Settings → Password**: it asks for the
current one, saves the new one, and rotates `session.key`, so the other browsers
are signed out. Signing out removes that session from `data/sessions.json`
server-side, so a copied cookie cannot be replayed. If the instance uses
`AUTH_PASSWORD`, that screen only shows a notice, because the database hash is
ignored.

Whoever completes that screen owns the instance. Do not expose it to the internet
before creating the password; if you need to, set `SETUP_TOKEN` to your own value
and start with an empty `AUTH_PASSWORD`.

`AUTH_PASSWORD` is still valid and takes precedence over the stored hash: if you
set it, the first-run screen does not appear.

### Why it only listens on localhost

`docker-compose.yml` maps `127.0.0.1:3000:3000`. The app removes tracks from a
real account, so it is not exposed to the local network by default. If you want
to access it from another device, change it to `3000:3000` and make sure a
password is configured.

## Search engines, AI crawlers and privacy

The web app is marked as non-indexable in three layers:

- `apps/web/static/robots.txt` disallows every crawler and lists the main AI
  training and answer-engine bots explicitly.
- `apps/web/src/app.html` adds `<meta name="robots" content="noindex, ...">`
  (plus Google/Bing variants) and `referrer: same-origin`.
- `apps/web/src/hooks.server.ts` sends `X-Robots-Tag`, `Referrer-Policy:
  same-origin`, `X-Content-Type-Options` and `X-Frame-Options` on every dynamic
  response.

`Referrer-Policy: same-origin` is deliberate: it keeps the referrer away from
other sites, but unlike `no-referrer`, Chromium/Brave still send a real `Origin`
header on same-origin form POSTs. With `no-referrer`, those browsers send
`Origin: null` and SvelteKit rejects the form as cross-site.

This keeps compliant search engines and AI crawlers from indexing the app, but
it does **not** hide a public URL from humans or scanners. A subdomain with a
public TLS certificate appears in Certificate Transparency logs; if the hostname
itself must stay private, use a wildcard certificate, a Cloudflare Tunnel with
Access, a VPN, or an IP allowlist. The app login protects the content, not the
hostname.

## PostgreSQL / Supabase (optional)

SQLite is still the default. To use self-hosted PostgreSQL or Supabase, set the
following in the container environment:

```yaml
environment:
  DB_BACKEND: postgres
  DATABASE_URL: postgresql://user:pass@host:5432/db
  # TLS is required by default when the URL has no sslmode. Use verify-full
  # with the Supabase root CA (or require for self-signed servers).
  DATABASE_SSL: verify-full # require | verify-full | disable
  # For Supabase you can also use:
  # SUPABASE_DB_URL: postgresql://postgres.<ref>:<pass>@...pooler.supabase.com:5432/postgres
```

- The schema is created automatically on first boot: `tracks`, `cursors`,
  `config`, `secrets` and `import_items`. You can test the connection from
  **Settings → Database**.
- On Supabase use the **pooler** connection string (Connect → PostgreSQL → URI).
  The `postgres` role can create tables; a restricted role needs DDL permissions.
- `DATABASE_URL` includes the password: treat it as a secret and do not expose it
  to the browser.
- TLS is on by default: when `DATABASE_SSL` is unset and the URL has no
  `sslmode`, the app connects with TLS and certificate validation. Set
  `DATABASE_SSL=require` for self-signed certificates, `DATABASE_SSL=disable`
  only for a local server without TLS, or keep `verify-full` (recommended).
- The web app and `apps/cli` can share this database; the old CLI
  (`tidal_scrobbler_cli`) keeps its own and must not point here.
- To move existing data: `pnpm migrate:postgres` (see README). Encrypted
  `secrets` require the same `data/secret.key`.

### Verifying the Supabase pooler certificate

The Supabase pooler presents a certificate chain rooted in the self-signed
`Supabase Root 2021 CA`. `DATABASE_SSL=require` encrypts but does not verify it.
For `verify-full`:

1. Save the root certificate to `data/supabase-root-2021.pem`.
2. Set `NODE_EXTRA_CA_CERTS=/path/to/data/supabase-root-2021.pem` for the app.
   In Docker the path is `/data/supabase-root-2021.pem`.
3. Set `DATABASE_SSL=verify-full`.

Extract the root from the pooler chain with:

```bash
openssl s_client -starttls postgres -connect <pooler-host>:5432 \
  -servername <pooler-host> -showcerts </dev/null 2>/dev/null \
  | awk '/BEGIN CERTIFICATE/{n++} n==3{print} /END CERTIFICATE/ && n==3{exit}' \
  > data/supabase-root-2021.pem
```

The root is valid until 2031; if Supabase rotates it, replace the file.

### Supabase RLS and least privilege

Create a dedicated login role for the app (for example `tidal_app`) with no
superuser, `createrole` or `bypassrls` attributes, and give the app that role's
connection string, not `postgres`. The app creates its five tables (`tracks`,
`cursors`, `config`, `secrets`, `import_items`) with that role as owner.

`ensureSchema()` enables Row Level Security on those tables and revokes
`PUBLIC`, `anon`, `authenticated` and `service_role` privileges whenever the app
role owns them. The owner (the app) keeps working because PostgreSQL lets table
owners bypass RLS; Supabase's PostgREST roles (`anon`, `authenticated`) and a
leaked `service_role` key cannot read these tables. Other Supabase schemas are
a separate matter, so keep the `service_role` key out of the browser anyway.

Verify the production database from SQL (run as the app role or an admin):

```sql
-- RLS must be enabled on every app table
SELECT relname, relrowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND relname IN ('tracks', 'cursors', 'config', 'secrets', 'import_items');

-- anon / authenticated / service_role must have no table privileges
SELECT has_table_privilege('anon', 'public.secrets', 'SELECT') AS anon_can_read_secrets;
SELECT has_table_privilege('authenticated', 'public.tracks', 'SELECT') AS auth_can_read_tracks;
SELECT has_table_privilege('service_role', 'public.tracks', 'SELECT') AS service_can_read_tracks;
```

All three `has_table_privilege` calls must return `false`.

The legacy `meta` table from the old CLI is owned by `postgres`, not by the
app, so the app role cannot alter it. It is already protected (RLS enabled, no
PostgREST grants); if you no longer need it, drop it as an admin:
`DROP TABLE IF EXISTS public.meta;`.

## Remote development (SSH tunnel)

The dev server listens on `127.0.0.1:3000` (set in `apps/web/vite.config.ts`
with `strictPort`). This matches the redirect URI you register in Tidal and the
default `ORIGIN`.

If you develop on a server and open the browser from your PC:

1. Create a **local 3000 → `127.0.0.1:3000`** tunnel to the server.
   Use `127.0.0.1` as the destination, not `localhost`: the dev server only
   listens on IPv4 and `localhost` may resolve to `::1`.
2. Open `http://localhost:3000` in your browser.
3. In the Tidal app, the redirect URI must exactly match the one shown by the
   wizard: `http://localhost:3000/callback`.
4. Do not set `ORIGIN` to the server IP: the callback is opened by _your_
   browser, so it must be `http://localhost:3000`.

If the tunnel returns "connection reset", there is usually nothing listening on
the destination port:

```bash
ss -ltnp | grep 3000        # must show 127.0.0.1:3000
```

## Environment variables

| Variable                 | Default                    | Notes                                                                                                                                                                      |
| ------------------------ | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_PASSWORD`          | —                          | Optional; if set, it takes precedence and there is no first run                                                                                                            |
| `SETUP_TOKEN`            | random                     | First-run token; by default it is printed in the log                                                                                                                       |
| `ORIGIN`                 | `http://localhost:3000`    | Required with `adapter-node` for the form CSRF check                                                                                                                       |
| `TIDAL_REDIRECT_URI`     | `$ORIGIN/callback`         | Must exactly match the Tidal app redirect URI                                                                                                                              |
| `DATA_DIR`               | `./data`                   | Volume with keys, `bootstrap.json` and the local SQLite file                                                                                                               |
| `DB_BACKEND`             | `sqlite`                   | `sqlite`, `postgres` or `supabase` (postgres alias)                                                                                                                        |
| `DATABASE_URL`           | —                          | PostgreSQL connection string; required with `postgres`/`supabase`                                                                                                          |
| `SUPABASE_DB_URL`        | —                          | `DATABASE_URL` alias for Supabase users                                                                                                                                    |
| `DATABASE_SSL`           | TLS verify                 | Default validates certificates when the URL has no `sslmode`; `require` encrypts without validation; `verify-full` needs the Supabase CA; `disable` only for local non-TLS |
| `DB_BOOTSTRAP_FILE`      | `$DATA_DIR/bootstrap.json` | Where the wizard persists the backend choice                                                                                                                               |
| `SCROBBLE_DATABASE_NAME` | `$DATA_DIR/scrobbles.db`   | SQLite path (only for the `sqlite` backend)                                                                                                                                |
| `DEMO_MODE`              | `off`                      | `seeded` uses an in-memory database with sample data                                                                                                                       |
| `BEATPORT_API_CLIENT_ID` | —                          | Optional; if missing, Beatport is scraped from the web                                                                                                                     |
| `TZ`                     | `UTC`                      | Process time zone; the UI shows the browser's local time                                                                                                                   |

## Demo

```bash
docker compose -f docker-compose.demo.yml up -d
```

No volume and no credentials: every restart returns to the initial state and no
Tidal account is touched.

## Backup

With SQLite, all the state lives in `./data`:

```bash
tar czf tidal-backup.tgz data/
```

With PostgreSQL/Supabase, back up the database from the server or the Supabase
panel. Keep backing up `./data` because it contains:

- `session.key`: if lost, you only need to sign in again.
- `sessions.json`: active sessions; deleting it signs out every browser.
- `secret.key`: without it, the encrypted secrets in the database (Tidal tokens,
  API keys) cannot be read and you have to re-authorize.
- `bootstrap.json`: the wizard's backend choice. If you chose PostgreSQL, it also
  contains the connection string (with password), which is why the file is
  created with `0600` permissions.

If you lose the database, you will have to re-import the history.

## Notes

- The Tidal redirect URI must exactly match `TIDAL_REDIRECT_URI` (by default
  `$ORIGIN/callback`). Tidal allows multiple redirect URIs, so you can register
  `http://localhost:3000/callback` for local development and
  `https://your-domain/callback` for production.
- `node:sqlite` requires Node ≥ 22.5; the image uses Node 22 LTS.
