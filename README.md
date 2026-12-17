# Control de Fallas Técnicas — Laboratorios ABD

Sistema web para llevar la **ficha técnica de la maquinaria de planta** y el **historial de fallas**
de cada equipo: qué pasó, la causa probable y la solución aplicada. Sirve para que, cuando una
máquina vuelve a fallar, cualquiera pueda buscar el código de alarma o el síntoma y ver cómo se
resolvió antes.

- **Producción:** https://fallas.tail70e948.ts.net (Tailscale Funnel) y `https://<IP-del-servidor>:8443` en la red de planta.
- **Manuales:** [Manual de usuario (PDF)](docs/Manual%20de%20usuario%20-%20Control%20de%20Fallas.pdf) ·
  [Manual técnico (PDF)](docs/Manual%20tecnico%20-%20Control%20de%20Fallas.pdf) ·
  versiones Markdown en [docs/](docs/).

## Roles

| Rol | Puede |
|---|---|
| **Administrador** | Todo: tablero, maquinaria, fotos y documentos, editar o borrar fallas y soluciones, usuarios |
| **Técnico** | Consultar fallas y **registrar fallas nuevas** |
| **Operador** | Sólo consultar y buscar fallas |

## Qué hace

- **Tablero:** una tarjeta por máquina con su foto, departamento, tensión, corriente y potencia, y un
  aviso si tiene fallas sin solución. Búsqueda por código de máquina (`AM-015-26`), de falla
  (`FAL-0020`), nombre, área o Ref. POE; con Enter sobre un código exacto abre la ficha.
- **Maquinaria:** tabla de máquinas con búsqueda y filtro por departamento. El código de máquina es
  **opcional** (las máquinas sin código se marcan *Sin código*). La ficha de cada máquina tiene:
  - datos de placa y datos eléctricos y de servicios (incluido el año de fabricación);
  - hasta **4 fotos del equipo**, ordenables, con descripción;
  - **Documentación:** planos y PDF por categoría (eléctrico, electrónico, mecánico, ficha técnica, otros);
  - **Historial de fallas** con filtros (con/sin solución, con/sin código de alarma), detalle de sólo
    lectura, edición y borrado.
- **Fallas:** todas las fallas de todas las máquinas, con búsqueda por código de alarma, falla, causa
  o solución; filtros por máquina, categoría y período; conteo con/sin solución; detalle desplegable.
- **Registrar / editar falla:** con o sin código de alarma, causas probables, soluciones (marcadas
  como efectivas o no), fecha y categoría. Al editar se pueden corregir o borrar las soluciones ya
  registradas y agregar nuevas.
- **Usuarios:** alta de cuentas, cambio de rol, activar/desactivar y restablecer contraseña.

**Reglas automáticas:** una solución efectiva resuelve la falla; una no efectiva la deja *En proceso*;
si se quita la única efectiva, la falla se reabre. Una máquina con fallas abiertas de severidad
Alta o Crítica pasa a *En falla* y vuelve a *Operativa* al resolverlas (*Mantenimiento* y *Fuera de
servicio* son manuales). Las fallas se numeran `FAL-0001`, `FAL-0002`…

**Límites:** 4 fotos por equipo, 10 archivos por falla, 40 por máquina en total, **25 MB por
archivo** (JPG, PNG, WEBP o PDF; las fotos del celular se reducen antes de subirse).

## Stack

| Capa | Tecnología |
|---|---|
| Backend | Node.js 22.13+ · Express 4 · SQLite con el módulo nativo `node:sqlite` (WAL) · `sharp` para miniaturas |
| Frontend | Angular 20 (standalone, signals, rutas con carga diferida, TypeScript estricto) |
| Datos | `backend/data/fallas.db` y archivos en `backend/data/adjuntos/` (en Docker: volumen `fallas_data` en `/data`) |
| Despliegue | Docker Compose (`app` + `caddy`) · Tailscale Funnel para acceso externo |

## Desarrollo

```bash
npm run instalar     # instala backend y frontend
npm run seed         # (opcional) datos de ejemplo
npm run dev          # API en http://localhost:4010 y web en http://localhost:4200
```

Un solo proceso que sirve todo en `http://localhost:4010`: `iniciar.bat` (Windows), o bien

```bash
npm run build
npm start
```

**Primer ingreso:** si la base no tiene cuentas se crea **`admin`** con la contraseña de
`ADMIN_PASSWORD` (por defecto `Admin1234!`). El sistema obliga a cambiarla en el primer ingreso, igual
que en las cuentas nuevas y en las claves restablecidas.

## Producción

- **Instalación:** ver [DESPLIEGUE.md](DESPLIEGUE.md) (Docker Compose + Caddy, HTTPS, respaldos y
  seguridad del servidor).
- **Configuración de este servidor:** `.env` usa `CADDYFILE=./Caddyfile.lan` (HTTPS por IP con
  certificado propio de Caddy; para que los equipos lo acepten se instala `caddy-root.crt`) y
  [docker-compose.override.yml](docker-compose.override.yml) publica Caddy en el puerto **8443** y la
  app en `127.0.0.1:4010`, que es lo que Tailscale Funnel saca a internet. En otro servidor, borrar o
  ajustar ese override.
- **Publicar una actualización:**

  ```bash
  ./actualizar.sh           # respalda, construye, reemplaza y verifica (vuelve atrás solo si falla)
  ./actualizar.sh --pull    # primero hace git pull
  ```

## Respaldos

- Automáticos cada 24 h dentro del volumen (`/data/respaldos`, se guardan los últimos 14).
- Manual: `docker compose exec app node src/respaldo.js` (o `npm run respaldo` fuera de Docker).
- `actualizar.sh` además deja una copia en `./respaldos/` antes de cada actualización (carpeta
  excluida de git).

## Seguridad

- Todas las rutas de datos y los archivos exigen sesión; las escrituras exigen rol administrador
  (salvo registrar fallas, que también puede el técnico).
- Contraseñas con `scrypt`; tokens de sesión guardados como SHA-256; sesiones de 7 días que se
  cierran al cambiar o restablecer la clave o al desactivar la cuenta.
- Bloqueo de 15 minutos tras 5 intentos fallidos.
- Archivos validados por su firma (no por la extensión).
- CSP estricta, límite de peticiones por IP, contenedor de sólo lectura y sin privilegios.

## API

Resumen; la tabla completa está en el [manual técnico](docs/MANUAL_TECNICO.md#8-api-rest).

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/auth/login` | Inicio de sesión |
| GET | `/api/maquinas` | Lista (`q`, `departamento`, `area`, `estado`, `?resumen=1` sólo id y nombre) + CRUD |
| GET | `/api/maquinas/:id` | Ficha + fallas (con última solución) + adjuntos |
| GET | `/api/fallas` | Filtros `q`, `maquina_id`, `categoria`, `severidad`, `estado`, `desde`, `hasta`, paginado; cabeceras `X-Total-Count` y `X-Conteo` |
| GET | `/api/fallas/:id` | Falla + soluciones + adjuntos |
| PUT/DELETE | `/api/soluciones/:id` | Corregir o borrar una solución (recalcula estados) |
| POST | `/api/adjuntos` | Subir foto/PDF (base64, máx. 25 MB) |
| GET | `/api/adjuntos/:id/miniatura` | Miniatura WEBP de 640 px |
| GET | `/api/salud` | Comprobación de vida |

## Pruebas

```bash
npm run test:api   # pruebas de la API (base temporal, no toca los datos)
npm test           # API + frontend (requiere Chrome/Chromium)
```
