# Despliegue

## Docker (recomendado)

```bash
docker compose up -d
```

Abre <http://localhost:3000>. El primer arranque crea `/data/scrobbles.db` y
`/data/session.key` dentro del volumen `./data`, y muestra la pantalla **first
run**:

1. `docker compose logs app` imprime el setup token.
2. Pega el token, elige una contraseña (mínimo 10 caracteres) y confirma.
3. La contraseña se guarda como hash `scrypt` en SQLite; el token deja de usarse.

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

| Variable                 | Por defecto              | Notas                                                               |
| ------------------------ | ------------------------ | ------------------------------------------------------------------- |
| `AUTH_PASSWORD`          | —                        | Opcional; si se define, tiene prioridad y no hay first run          |
| `SETUP_TOKEN`            | aleatorio                | Token de la pantalla inicial; por defecto se imprime en el log      |
| `ORIGIN`                 | `http://localhost:3000`  | Obligatoria con `adapter-node` para el chequeo CSRF de formularios  |
| `DATA_DIR`               | `./data`                 | Volumen con la base de datos y la clave de sesión                   |
| `SCROBBLE_DATABASE_NAME` | `$DATA_DIR/scrobbles.db` | Ruta del SQLite                                                     |
| `DEMO_MODE`              | `off`                    | `seeded` usa una BD en memoria con datos de ejemplo                 |
| `BEATPORT_API_CLIENT_ID` | —                        | Opcional; si falta, se scrapea de la web de Beatport                |
| `TZ`                     | `UTC`                    | Zona horaria del proceso; la UI muestra la hora local del navegador |

## Demo

```bash
docker compose -f docker-compose.demo.yml up -d
```

Sin volumen y sin credenciales: cada reinicio vuelve al estado inicial y no se
toca ninguna cuenta de Tidal.

## Backup

Todo el estado vive en `./data`:

```bash
tar czf tidal-backup.tgz data/
```

Si pierdes `data/session.key`, solo tienes que volver a iniciar sesión. Si
pierdes la base de datos, tendrás que reimportar el historial.

## Notas

- El redirect URI de Tidal debe coincidir exactamente con el que uses en el
  wizard (por defecto `http://localhost:3000/callback`). Tidal solo exime de
  HTTPS a `localhost`; para un dominio real necesitas HTTPS.
- `node:sqlite` requiere Node ≥ 22.5; la imagen usa Node 22 LTS.
