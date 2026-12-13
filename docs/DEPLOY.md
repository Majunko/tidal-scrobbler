# Despliegue

## Docker (recomendado)

```bash
docker compose up -d
```

Abre <http://localhost:3000>. El primer arranque muestra la pantalla **first
run**:

1. Elige SQLite (por defecto) o PostgreSQL. Si eliges PostgreSQL, pega la
   cadena de conexión y la app prueba la conexión y crea el esquema.
2. `docker compose logs app` imprime el setup token.
3. Pega el token, elige una contraseña (mínimo 10 caracteres) y confirma.
4. La contraseña se guarda como hash `scrypt` en la base elegida; el token deja
   de usarse.

La elección se persiste en `data/bootstrap.json` (modo `0600`). Si defines
`DB_BACKEND` en el entorno, tiene prioridad sobre ese archivo.

Puedes cambiarla después en **Settings → Password**: pide la actual, guarda la
nueva y rota `session.key`, así que el resto de navegadores queda desconectado.
Si la instancia usa `AUTH_PASSWORD`, esa pantalla solo muestra un aviso, porque
el hash de la base de datos se ignora.

Quien complete esa pantalla se queda la instancia. No la expongas a internet
antes de crear la contraseña; si necesitas hacerlo, define `SETUP_TOKEN` con un
valor tuyo y arranca con `AUTH_PASSWORD` vacío.

`AUTH_PASSWORD` sigue siendo válida y tiene prioridad sobre el hash guardado:
si la defines, no aparece la pantalla de first run.

### Por qué escucha solo en localhost

`docker-compose.yml` mapea `127.0.0.1:3000:3000`. La app borra tracks de una
cuenta real, así que no queda expuesta a la red local por defecto. Si quieres
acceder desde otro dispositivo, cambia a `3000:3000` y asegúrate de que hay una
contraseña configurada.

## PostgreSQL / Supabase (opcional)

SQLite sigue siendo el valor por defecto. Para usar PostgreSQL self-hosted o
Supabase, define en el entorno del contenedor:

```yaml
environment:
  DB_BACKEND: postgres
  DATABASE_URL: postgresql://user:pass@host:5432/db
  DATABASE_SSL: require # require | verify-full | disable
  # Para Supabase también puedes usar:
  # SUPABASE_DB_URL: postgresql://postgres.<ref>:<pass>@...pooler.supabase.com:5432/postgres
```

- El esquema se crea solo en el primer arranque: `tracks`, `cursors`, `config`,
  `secrets` e `import_items`. Puedes probar la conexión desde **Settings →
  Database**.
- En Supabase usa la cadena del **pooler** (Connect → PostgreSQL → URI). El rol
  `postgres` puede crear tablas; un rol restringido necesita permisos DDL.
- `DATABASE_URL` incluye la contraseña: trátala como un secreto y no la expongas
  al navegador.
- La web y `apps/cli` pueden compartir esta base; el CLI viejo
  (`tidal_scrobbler_cli`) mantiene la suya y no debe apuntar aquí.
- Para mover datos existentes: `pnpm migrate:postgres` (ver README). Los
  `secrets` cifrados requieren el mismo `data/secret.key`.

## Desarrollo remoto (túnel SSH)

El dev server escucha en `127.0.0.1:3000` (fijado en `apps/web/vite.config.ts`,
con `strictPort`). Así coincide con el redirect URI que registras en Tidal y con
el `ORIGIN` por defecto.

Si desarrollas en un servidor y abres el navegador desde tu PC:

1. Crea el túnel **local 3000 → `127.0.0.1:3000`** del servidor.
   Usa `127.0.0.1` como destino, no `localhost`: el dev server solo escucha en
   IPv4 y `localhost` puede resolverse a `::1`.
2. Abre `http://localhost:3000` en tu navegador.
3. En la app de Tidal, el redirect URI debe ser exactamente el que muestra el
   wizard: `http://localhost:3000/callback`.
4. No pongas `ORIGIN` con la IP del servidor: el callback lo abre _tu_ navegador,
   así que tiene que ser `http://localhost:3000`.

Si el túnel devuelve "connection reset", normalmente no hay nada escuchando en
el puerto de destino:

```bash
ss -ltnp | grep 3000        # debe mostrar 127.0.0.1:3000
```

## Variables de entorno

| Variable                 | Por defecto                | Notas                                                               |
| ------------------------ | -------------------------- | ------------------------------------------------------------------- |
| `AUTH_PASSWORD`          | —                          | Opcional; si se define, tiene prioridad y no hay first run          |
| `SETUP_TOKEN`            | aleatorio                  | Token de la pantalla inicial; por defecto se imprime en el log      |
| `ORIGIN`                 | `http://localhost:3000`    | Obligatoria con `adapter-node` para el chequeo CSRF de formularios  |
| `DATA_DIR`               | `./data`                   | Volumen con claves, `bootstrap.json` y el SQLite local              |
| `DB_BACKEND`             | `sqlite`                   | `sqlite`, `postgres` o `supabase` (alias de postgres)               |
| `DATABASE_URL`           | —                          | Cadena de PostgreSQL; requerida con `postgres`/`supabase`           |
| `SUPABASE_DB_URL`        | —                          | Alias de `DATABASE_URL` para usuarios de Supabase                   |
| `DATABASE_SSL`           | —                          | `require` (cifra sin validar cert), `verify-full` o `disable`       |
| `DB_BOOTSTRAP_FILE`      | `$DATA_DIR/bootstrap.json` | Dónde persiste el wizard la elección de backend                     |
| `SCROBBLE_DATABASE_NAME` | `$DATA_DIR/scrobbles.db`   | Ruta del SQLite (solo backend `sqlite`)                             |
| `DEMO_MODE`              | `off`                      | `seeded` usa una BD en memoria con datos de ejemplo                 |
| `BEATPORT_API_CLIENT_ID` | —                          | Opcional; si falta, se scrapea de la web de Beatport                |
| `TZ`                     | `UTC`                      | Zona horaria del proceso; la UI muestra la hora local del navegador |

## Demo

```bash
docker compose -f docker-compose.demo.yml up -d
```

Sin volumen y sin credenciales: cada reinicio vuelve al estado inicial y no se
toca ninguna cuenta de Tidal.

## Backup

Con SQLite, todo el estado vive en `./data`:

```bash
tar czf tidal-backup.tgz data/
```

Con PostgreSQL/Supabase, la base de datos se respalda desde el servidor o el
panel de Supabase. Sigue respaldando `./data` porque contiene:

- `session.key`: si se pierde, solo hay que volver a iniciar sesión.
- `secret.key`: sin él, los secretos cifrados en la base (tokens de Tidal, API
  keys) son ilegibles y hay que reautorizar.
- `bootstrap.json`: la elección de backend del wizard. Si elegiste PostgreSQL,
  también contiene la cadena de conexión (con contraseña), por eso el archivo
  se crea con permisos `0600`.

Si pierdes la base de datos, tendrás que reimportar el historial.

## Notas

- El redirect URI de Tidal debe coincidir exactamente con el que uses en el
  wizard (por defecto `http://localhost:3000/callback`). Tidal solo exime de
  HTTPS a `localhost`; para un dominio real necesitas HTTPS.
- `node:sqlite` requiere Node ≥ 22.5; la imagen usa Node 22 LTS.
