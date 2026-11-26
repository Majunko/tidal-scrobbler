# Despliegue

## Docker (recomendado)

```bash
export AUTH_PASSWORD='algo-largo-y-aleatorio'
docker compose up -d
```

Abre <http://localhost:3000>. El primer arranque crea `/data/scrobbles.db` y
`/data/session.key` dentro del volumen `./data`.

### Por qué escucha solo en localhost

`docker-compose.yml` mapea `127.0.0.1:3000:3000`. La app borra tracks de una
cuenta real, así que no queda expuesta a la red local por defecto. Si quieres
acceder desde otro dispositivo, cambia a `3000:3000` y asegúrate de que
`AUTH_PASSWORD` está definida.

## Variables de entorno

| Variable                 | Por defecto              | Notas                                                              |
| ------------------------ | ------------------------ | ------------------------------------------------------------------ |
| `AUTH_PASSWORD`          | —                        | Si no se define, no hay login (**solo** para localhost)            |
| `ORIGIN`                 | `http://localhost:3000`  | Obligatoria con `adapter-node` para el chequeo CSRF de formularios |
| `DATA_DIR`               | `./data`                 | Volumen con la base de datos y la clave de sesión                  |
| `SCROBBLE_DATABASE_NAME` | `$DATA_DIR/scrobbles.db` | Ruta del SQLite                                                    |
| `DEMO_MODE`              | `off`                    | `seeded` usa una BD en memoria con datos de ejemplo                |
| `TZ`                     | `UTC`                    | Zona horaria de los timestamps mostrados                           |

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
