# Manual técnico — Control de Fallas Técnicas

**Laboratorios ABD · Sistema de registro de fallas de maquinaria**
Versión: diciembre 2026 · Desarrollo del sistema: Ing. Edgar Rojas Apaza

---

## 1. Propósito y alcance

Control de Fallas es una aplicación web interna. Sirve para mantener:

- la **ficha técnica** de la maquinaria de planta (datos de placa, eléctricos y de servicios, fotos y
  documentos PDF);
- el **historial de fallas** de cada equipo, con causas probables y soluciones aplicadas.

Su objetivo es que el personal encuentre rápido cómo se resolvió antes una falla (por código de
alarma o síntoma) y reducir el tiempo de paro.

Este documento describe cómo está construido el sistema, sus reglas de negocio, los casos de uso, y
cómo se instala, se despliega, se actualiza y se respalda. Está dirigido a quien deba mantenerlo o
ampliarlo.

## 2. Arquitectura

```
 Navegador (PC / celular)
        │  HTTPS
        ▼
 ┌─────────────────────────────┐        ┌──────────────────────────────┐
 │ Tailscale Funnel            │        │ Caddy (red local, :8443)     │
 │ https://fallas.<tailnet>    │        │ HTTPS interno + gzip/zstd    │
 └──────────────┬──────────────┘        └──────────────┬───────────────┘
                │ 127.0.0.1:4010                         │ app:4010
                ▼                                        ▼
 ┌──────────────────────────────────────────────────────────────────────┐
 │ Contenedor "app" — Node.js 24 + Express                              │
 │  • /api/*   API REST (JSON)                                          │
 │  • /*       Frontend Angular compilado (SPA)                         │
 │  • gzip, CSP, límite de peticiones, auditoría, respaldos programados │
 └───────────────┬───────────────────────────────────────┬──────────────┘
                 ▼                                       ▼
        /data/fallas.db (SQLite, WAL)        /data/adjuntos/ (fotos y PDF)
                                             /data/adjuntos/miniaturas/ (WEBP)
                                             /data/respaldos/AAAA-MM-DD-HH-MM/
```

- **Un solo proceso** sirve la API y el frontend. No hay servidor de base de datos aparte: SQLite
  es un archivo dentro del volumen Docker `fallas_data`.
- **Acceso externo:** Tailscale Funnel publica `https://fallas.tail70e948.ts.net` y reenvía el
  tráfico a `127.0.0.1:4010`.
- **Acceso desde la planta:** Caddy publica `https://<IP-del-servidor>:8443`.

## 3. Tecnologías

| Capa | Tecnología | Notas |
|---|---|---|
| Frontend | Angular 20 (componentes *standalone*, signals, control flow `@if/@for`) | TypeScript estricto y `strictTemplates` |
| Estilos | SCSS propio con *tokens* (`_tokens.scss`), modo claro/oscuro | Tipografías Inter e IBM Plex Mono |
| Backend | Node.js ≥ 22.13, Express 4 | Módulos ES |
| Base de datos | SQLite con el módulo nativo `node:sqlite` | Modo WAL, claves foráneas activas |
| Imágenes | `sharp` | Miniaturas WEBP de 640 px |
| Compresión | `compression` (gzip) | Necesaria porque Funnel no pasa por Caddy |
| Contenedores | Docker Compose: `app` + `caddy` | Imagen multietapa `node:24-alpine` |
| Acceso remoto | Tailscale Funnel | — |
| Pruebas | `node:test` (API) · Karma/Jasmine (frontend) | — |

## 4. Estructura del repositorio

```
FallasAbdregistro/
├── backend/
│   ├── src/
│   │   ├── server.js        Arranque, respaldos programados, apagado ordenado
│   │   ├── app.js           Express: cabeceras de seguridad, gzip, límite de peticiones, rutas, SPA
│   │   ├── db.js            Conexión SQLite, caché de sentencias, migraciones automáticas
│   │   ├── schema.sql       Esquema e índices
│   │   ├── auth.js          Contraseñas (scrypt), sesiones, roles, auditoría
│   │   ├── catalogos.js     Categorías, severidades y estados permitidos
│   │   ├── limites.js       Máximos de caracteres y de archivos
│   │   ├── estado.js        Reglas automáticas de estado (falla ↔ máquina)
│   │   ├── respaldo.js      Respaldo de la base y los adjuntos
│   │   ├── utils.js         Validación y normalización de datos
│   │   └── routes/          auth, maquinas, fallas, soluciones, adjuntos, tipos, stats
│   └── test/api.test.js     Pruebas de la API
├── frontend-angular/src/app/
│   ├── api.ts               Cliente HTTP, sesión, roles
│   ├── app.routes.ts        Rutas con carga diferida y guardas por rol
│   ├── paginas/             tablero, fallas, maquinaria, maquina-detalle, usuarios, cuenta
│   └── componentes/         formularios, galería, detalle de falla, modal, paginador
├── docs/                    Manual de usuario y manual técnico
├── Dockerfile, docker-compose.yml, Caddyfile*
├── actualizar.sh            Publicación de actualizaciones en el servidor
└── DESPLIEGUE.md            Guía de puesta en producción
```

## 5. Modelo de datos

```
tipos_maquina 1──* maquinas 1──* fallas 1──* soluciones
                     │            │
                     └──* adjuntos *──┘     (fotos/PDF de la máquina; opcionalmente de una falla)
usuarios 1──* sesiones      usuarios 1──* actividad_usuarios
```

| Tabla | Campos principales | Observaciones |
|---|---|---|
| `maquinas` | `codigo` (único, **opcional**), `nombre`, `departamento`, `area`, `marca`, `modelo`, `num_serie`, `capacidad`, `poe`, `anio` (año de fabricación), `tension`, `tension_mando`, `corriente`, `potencia`, `presion_aire`, `presion_vapor`, `presion_hidraulica`, `estado` | `codigo = NULL` significa "sin código" |
| `fallas` | `codigo` (`FAL-0001`…), `maquina_id`, `titulo`, `codigo_alarma`, `causa_raiz`, `categoria`, `severidad`, `estado`, `fecha_deteccion`, `fecha_resolucion`, `paro_minutos` | Al borrar la máquina se borran sus fallas en cascada |
| `soluciones` | `falla_id`, `descripcion`, `efectiva`, `fecha`, `tecnico` | Una falla puede tener varias soluciones |
| `adjuntos` | `maquina_id`, `falla_id` (opcional), `categoria`, `archivo`, `mime`, `bytes`, `orden` | El archivo físico está en `/data/adjuntos/` |
| `usuarios` | `nombre`, `email` (usuario de ingreso), `password_hash`, `rol`, `activo`, `debe_cambiar` | Roles: `admin`, `tecnico`, `operador` |
| `sesiones` | `token` (SHA-256), `usuario_id`, `expira_en` | Duran 7 días |
| `actividad_usuarios` | `usuario_id`, `accion`, `ruta`, `creado_en` | Auditoría; se conserva 180 días |

**Fechas:** se guardan como texto `AAAA-MM-DD HH:MM:SS`. Así se ordenan y filtran directamente por
índice, sin aplicar `datetime()` a cada fila.

**Índices relevantes:**

- `idx_fallas_fecha_id (fecha_deteccion, id)`: listados ordenados por fecha.
- `idx_fallas_maquina_estado (maquina_id, estado)`.
- `idx_fallas_estado`.
- `idx_soluciones_falla_orden (falla_id, efectiva, fecha, id)`: "última solución" de cada falla.
- `idx_adjuntos_maquina_falla`, `idx_adjuntos_falla`.

**Catálogos** (`catalogos.js`):

| Catálogo | Valores |
|---|---|
| Categorías de falla | Mecánica, Eléctrica, Neumática, Hidráulica, Electrónica, HMI, Operativa, Instrumentación, PLC, Servicios (agua/vapor/aire), Otra |
| Severidad | Baja, Media, Alta, Crítica |
| Estado de falla | Abierta, En proceso, Resuelta, Recurrente, Anulada |
| Estado de máquina | Operativa, En falla, Mantenimiento, Fuera de servicio |

## 6. Reglas de negocio

1. **Estado de la falla según sus soluciones**:
   - Si tiene al menos una solución **efectiva**, la falla pasa a **Resuelta**. Su fecha de
     resolución es la de la solución.
   - Una solución **no efectiva** pasa una falla *Abierta* a **En proceso**.
   - Si se borra o desmarca la última solución efectiva, la falla vuelve a *En proceso*, o a
     *Abierta* si ya no tiene soluciones.
   - Implementado en `estado.js` (`recalcularFalla`) y en `routes/fallas.js`.
2. **Estado de la máquina**:
   - Con alguna falla abierta de severidad Alta o Crítica, la máquina pasa a **En falla**.
   - Al resolverse esas fallas vuelve a **Operativa**.
   - *Mantenimiento* y *Fuera de servicio* son estados manuales que el sistema no cambia.
   - Implementado en `sincronizarMaquina`.
3. **Número de falla**: si no se indica, se asigna el siguiente `FAL-NNNN`. Es único, sin
   distinguir mayúsculas.
4. **Código de máquina**:
   - Es opcional; si existe, es único y se guarda en mayúsculas.
   - Los valores de relleno (`N.A`, `N.A.`, `NO APLICA`, `S/C`, `SIN CÓDIGO`, `-`) se guardan como
     sin código (`SIN_CODIGO` en `utils.js`).
   - Para borrar una máquina hay que confirmar con su código, o con su nombre si no tiene código.
5. **Adjuntos**:
   - El tipo se valida por la firma del archivo, no por la extensión: JPG, PNG, WEBP o PDF.
   - Límites: 25 MB por archivo, 4 fotos generales por equipo, 10 archivos por falla y 40 por
     máquina en total.
   - Las fotos se reducen en el navegador a un máximo de 2000 px antes de subirse.
6. **Permisos**:
   - Las escrituras exigen el rol `admin`.
   - Excepción: registrar una falla nueva, que también puede hacer el rol `tecnico`.
   - El rol `operador` sólo consulta.

## 7. Seguridad

- **Contraseñas:** se guardan con `scrypt` y sal aleatoria. Política: 8 a 128 caracteres, con letras
  y números. Las cuentas nuevas o restablecidas deben cambiar la contraseña en el primer ingreso.
- **Sesiones:**
  - Token aleatorio de 256 bits; en la base sólo se guarda su hash SHA-256. Caducan a los 7 días.
  - Se cierran al cambiar o restablecer la contraseña y al desactivar la cuenta.
- **Ingreso:** bloqueo de 15 minutos tras 5 intentos fallidos. Se usa un hash señuelo para que el
  tiempo de respuesta no revele si el usuario existe.
- **Cabeceras:** CSP estricta, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy` y HSTS cuando la conexión es HTTPS.
- **Límite de peticiones:** 600 por minuto por IP (variable `LIMITE_PETICIONES`).
- **Archivos:**
  - Se sirven sólo con sesión válida. Las imágenes usan el token en la URL (`?token=`) para poder
    mostrarse en `<img>`.
  - Los nombres en disco son UUID aleatorios.
- **Auditoría:** se registra cada alta, edición, borrado y consulta de detalle en
  `actividad_usuarios`.
- **Contenedor:** sistema de archivos de sólo lectura (salvo `/data` y `/tmp`), sin capacidades
  Linux, `no-new-privileges`, memoria acotada a 512 MB, usuario sin privilegios. La API sólo
  escucha en `127.0.0.1`.
- **Administradores:** un administrador no puede quitarse el rol ni desactivarse, y siempre queda
  al menos uno activo.

## 8. API REST

Todas las rutas, salvo `login`, `salud` y `catalogos`, exigen la cabecera
`Authorization: Bearer <token>`. Las respuestas son JSON; los errores tienen la forma
`{ "error": "mensaje" }`.

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/api/auth/login` | — | Inicio de sesión → `{ token, usuario }` |
| POST | `/api/auth/logout` | sesión | Cierra la sesión actual |
| GET | `/api/auth/me` | sesión | Usuario conectado |
| POST | `/api/auth/cambiar-password` | sesión | Cambia la propia contraseña |
| GET/POST | `/api/auth/usuarios` | admin | Lista / crea usuarios |
| PATCH | `/api/auth/usuarios/:id` | admin | Rol, activo, restablecer contraseña |
| GET | `/api/auth/actividad` | admin | Últimas 300 acciones de auditoría |
| GET | `/api/maquinas` | sesión | Admin: ficha resumida con conteos (filtros `q`, `departamento`, `area`, `estado`, `limite`, `pagina`). Resto de roles o `?resumen=1`: sólo `id` y `nombre` |
| GET | `/api/maquinas/filtros` | admin | Áreas y departamentos existentes |
| GET | `/api/maquinas/:id` | admin | Ficha + fallas (con última solución) + adjuntos |
| POST / PUT / DELETE | `/api/maquinas[/:id]` | admin | Alta, edición y baja (`?confirmar=` código o nombre) |
| GET | `/api/fallas` | sesión | Filtros `q`, `maquina_id`, `categoria`, `severidad`, `estado` (`abiertas`), `desde`, `hasta`, `limite`, `pagina`. Cabeceras `X-Total-Count` y `X-Conteo` |
| GET | `/api/fallas/:id` | sesión | Falla + soluciones + adjuntos |
| POST | `/api/fallas` | técnico/admin | Alta de falla con sus soluciones |
| PUT / DELETE | `/api/fallas/:id` | admin | Edición (admite `soluciones` nuevas) y baja |
| GET / POST | `/api/fallas/:id/soluciones` | sesión / admin | Lista / agrega soluciones |
| PUT / DELETE | `/api/soluciones/:id` | admin | Corrige o borra una solución (recalcula el estado) |
| GET | `/api/adjuntos?maquina_id=` o `?falla_id=` | sesión | Lista adjuntos |
| POST | `/api/adjuntos` | admin | Sube un archivo (`datos` en base64) |
| GET | `/api/adjuntos/:id/archivo` | sesión | Archivo original |
| GET | `/api/adjuntos/:id/miniatura` | sesión | Miniatura WEBP de 640 px (caché de 7 días) |
| PATCH | `/api/adjuntos/:id` · `/:id/orden` | admin | Descripción/categoría · orden de las fotos |
| DELETE | `/api/adjuntos/:id` | admin | Borra el archivo y su miniatura |
| GET | `/api/stats?dias=30` | admin | Indicadores (MTTR, horas de paro, conteos) |
| GET | `/api/salud` | — | Comprobación de vida (la usan Docker y Caddy) |
| GET | `/api/catalogos` | — | Catálogos y límites |

Las rutas `/api/tipos` (tipos de máquina) se conservan por compatibilidad, pero la interfaz ya no las
usa.

## 9. Frontend

- **Rutas** (`app.routes.ts`):

  | Ruta | Página | Acceso |
  |---|---|---|
  | `/` | Tablero | Administrador |
  | `/fallas` | Fallas | Todos |
  | `/maquinaria` | Maquinaria | Administrador |
  | `/maquinaria/:id` | Ficha de máquina | Administrador |
  | `/usuarios` | Usuarios | Administrador |
  | `/cuenta` | Mi cuenta | Todos |

  Cada página se descarga sólo cuando se visita y luego se precargan las demás en segundo plano.
  Las guardas redirigen a los no administradores a `/fallas`.
- **Estado:** el servicio `Api` guarda la sesión en `localStorage` (`cf_session`) y expone signals
  `usuario`, `esAdmin` y `puedeRegistrar`. Las páginas con más cálculo (Tablero, Ficha) derivan sus
  listas con `computed()`, que sólo se recalcula cuando cambian los datos o los filtros.
- **Galería** (`galeria.ts`):
  - Muestra miniaturas del servidor; el original sólo se descarga al ampliar la foto.
  - Permite ordenar (flechas o arrastrar), describir y quitar.
  - Reduce las fotos en el navegador antes de subirlas.
- **Detalle de falla:** es de sólo lectura. La edición, incluidas las soluciones ya registradas,
  se hace en `falla-form.ts`.
- **Compilación:** `npm run build` genera `frontend-angular/dist/frontend-angular/browser`, que el
  backend sirve. Los archivos con *hash* se envían con caché de 1 año e `immutable`; `index.html`,
  con `no-cache`.

## 10. Rendimiento

Decisiones tomadas y medidas con 40 000 fallas y 400 máquinas:

| Operación | Antes | Después | Técnica |
|---|---|---|---|
| Listado de fallas, página 1 | 57 ms | 5 ms | Paginar primero los `id` por índice (`WITH ids AS MATERIALIZED … LIMIT`) y calcular las subconsultas sólo para esas filas |
| Listado, página 800 | 267 ms | 4 ms | Ídem |
| Filtro por rango de fechas | 75 ms | 5 ms | Comparar la columna de texto en lugar de `date(...)` |
| Conteos de segmentos | 3 consultas | 1 `GROUP BY estado` | — |
| JS inicial | 511 kB | 374 kB | Carga diferida de rutas y `@defer` |
| Foto en la galería | original (hasta 1,5 MB) | miniatura WEBP (~45 kB) | `sharp` y caché del navegador |

Además: caché de sentencias preparadas (`sql()` en `db.js`) y compresión gzip.

## 11. Casos de uso

**Actores**

- **Administrador:** jefatura de mantenimiento o responsable del sistema.
- **Técnico:** personal de mantenimiento.
- **Operador:** personal de producción, sólo consulta.
- **Sistema:** tareas automáticas.

### CU-01 Iniciar sesión
- **Actor:** cualquier usuario.
- **Precondición:** tener una cuenta activa.
- **Flujo principal:**
  1. Ingresa usuario y contraseña.
  2. El sistema valida, crea una sesión de 7 días y muestra la sección que corresponde a su rol.
- **Alternos:**
  - Datos incorrectos: mensaje de error. Al 5.º intento fallido, bloqueo de 15 minutos.
  - Cuenta con `debe_cambiar`: pasa a CU-02 antes de continuar.
- **Postcondición:** sesión registrada.

![CU-01: primer ingreso con cambio obligatorio de contraseña](img/21-primer-ingreso.jpg)

### CU-02 Cambiar contraseña
- **Actor:** cualquier usuario.
- **Flujo principal:**
  1. Escribe la contraseña actual y dos veces la nueva.
  2. El sistema valida la política, guarda la nueva y cierra sus otras sesiones.
- **Alterno:** la nueva no cumple la política o no coincide: se indica qué requisito falta.

### CU-03 Consultar el tablero de equipos
- **Actor:** administrador.
- **Flujo principal:**
  1. Ve las tarjetas de los equipos (foto, departamento, tensión, corriente, potencia y avisos de
     fallas sin solución).
  2. Filtra por texto o departamento.
  3. Abre una ficha.
- **Alterno:** escribe un código exacto de máquina o de falla y pulsa Enter: el sistema abre esa
  ficha directamente; si no hay coincidencias, ofrece buscar el texto en Fallas.

![CU-03: tablero de equipos](img/02-tablero.jpg)

### CU-04 Registrar una máquina
- **Actor:** administrador.
- **Flujo principal:**
  1. Abre *Nueva máquina*.
  2. Completa los datos de placa (código opcional, equipo obligatorio) y los datos eléctricos.
  3. Guarda.
  4. El sistema normaliza el código y abre la ficha nueva.
- **Alternos:**
  - El código ya existe: error 409 y se mantiene el formulario.
  - El código es "N.A" o similar: se guarda como sin código.

![CU-04: formulario de alta de máquina](img/05-nueva-maquina.jpg)

### CU-05 Editar o dar de baja una máquina
- **Actor:** administrador.
- **Flujo principal:**
  1. Desde la ficha, edita los datos y guarda.
  2. Para borrar, confirma escribiendo el código o, si no tiene, el nombre.
- **Postcondición:** al borrar, se eliminan en cascada sus fallas, soluciones y archivos.

### CU-06 Gestionar fotos y documentos de una máquina
- **Actor:** administrador.
- **Flujo principal:**
  1. Sube fotos del equipo (máx. 4) o PDF en *Documentación*.
  2. Ordena las fotos.
  3. Agrega descripciones.
  4. Quita archivos.
- **Alternos:**
  - Formato no permitido: error 415.
  - Cupo lleno: error 409.
  - Archivo de más de 25 MB: error 413.

![CU-06: ficha de máquina con fotos e historial](img/06-ficha.jpg)

### CU-07 Buscar fallas y soluciones anteriores
- **Actor:** cualquier usuario.
- **Flujo principal:**
  1. En *Fallas*, escribe un código de alarma o un síntoma.
  2. Aplica filtros (máquina, categoría, período, con o sin solución).
  3. Despliega el detalle de la falla.
- **Postcondición:** ninguna; la consulta de detalle queda registrada en la auditoría.

![CU-07: búsqueda de fallas con el detalle desplegado](img/13-fallas-detalle.jpg)

### CU-08 Registrar una falla
- **Actor:** técnico o administrador.
- **Flujo principal:**
  1. Elige la máquina.
  2. Indica si la falla tiene código de alarma.
  3. Describe la falla, sus causas probables y las soluciones (marcando si fueron efectivas).
  4. Revisa la fecha y la categoría y guarda.
- **Alternos:**
  - Falta la máquina, la descripción o la solución: error de validación.
  - Eligió "código de alarma" pero lo dejó vacío: se pide completarlo.
- **Postcondición (sistema):** asigna `FAL-NNNN`, fija el estado de la falla según las soluciones
  (CU-12) y sincroniza el estado de la máquina.

![CU-08: registro de falla](img/15-registrar-falla.jpg)

### CU-09 Editar una falla y sus soluciones
- **Actor:** administrador.
- **Flujo principal:**
  1. Desde el historial de la máquina (✏️) corrige los datos.
  2. Corrige o marca para borrar las soluciones registradas.
  3. Agrega soluciones nuevas y guarda.
- **Postcondición:** el sistema recalcula el estado de la falla y de la máquina.

![CU-09: edición de falla con soluciones registradas](img/10-editar-falla.jpg)

### CU-10 Borrar una falla
- **Actor:** administrador.
- **Flujo principal:** confirma el borrado; se eliminan sus soluciones y archivos.
- **Postcondición:** se recalcula el estado de la máquina.

### CU-11 Administrar usuarios
- **Actor:** administrador.
- **Flujo principal:** crea usuarios con rol y contraseña inicial, cambia su rol, los activa o
  desactiva y restablece contraseñas.
- **Alterno:** intenta quitarse su propio rol de administrador o desactivarse: se rechaza.
- **Postcondición:** al restablecer o desactivar, se cierran las sesiones de ese usuario.

![CU-11: administración de usuarios](img/16-usuarios.jpg)

### CU-12 Recalcular estados (automático)
- **Actor:** sistema.
- **Disparador:** alta, edición o borrado de una falla o una solución.
- **Flujo:** aplica las reglas 1 y 2 de la sección 6.

### CU-13 Respaldo automático
- **Actor:** sistema.
- **Flujo:**
  1. Cada 24 horas (`RESPALDO_HORAS`) copia la base con `VACUUM INTO` y la carpeta de adjuntos a
     `/data/respaldos/AAAA-MM-DD-HH-MM`.
  2. Conserva los últimos 14 (`RESPALDOS_GUARDAR`).

### CU-14 Publicar una actualización
- **Actor:** responsable del sistema.
- **Flujo principal:** ejecuta `./actualizar.sh` en el servidor (sección 13).
- **Alterno:** la versión nueva no responde: el script restaura automáticamente la anterior.

## 12. Instalación para desarrollo

Requisitos: Node.js 22.13 o superior y npm.

```bash
npm run instalar     # instala backend y frontend
npm run seed         # (opcional) datos de ejemplo
npm run dev          # API en http://localhost:4010 y web en http://localhost:4200
```

En el primer arranque, si no hay cuentas, se crea el usuario `admin` con la contraseña de
`ADMIN_PASSWORD`, o `Admin1234!` si no se define. Debe cambiarse al ingresar.

### Variables de entorno

| Variable | Uso | Valor por defecto |
|---|---|---|
| `PORT` / `HOST` | Puerto y dirección de escucha | `4010` / `0.0.0.0` |
| `DATA_DIR` | Carpeta de la base y los adjuntos | `backend/data` (en Docker: `/data`) |
| `ADMIN_PASSWORD` | Clave inicial de `admin` | `Admin1234!` |
| `OPERADOR_PASSWORD` | Clave del operador de ejemplo (seed) | — |
| `TRUST_PROXY` | Confiar en `X-Forwarded-For` (detrás de Caddy) | desactivado |
| `LIMITE_PETICIONES` | Peticiones por minuto por IP | `600` |
| `RESPALDO_HORAS` | Intervalo de respaldo automático | `0` (desactivado); en Docker `24` |
| `RESPALDOS_GUARDAR` | Respaldos que se conservan | `14` |
| `RESPALDOS_DIR` | Carpeta de respaldos | `DATA_DIR/respaldos` |
| `FRONTEND_DIST` | Carpeta del frontend compilado | `frontend-angular/dist/...` |

## 13. Producción

### 13.1 Instalación en el servidor

El servidor actual es Linux con Docker. La aplicación vive en la carpeta del repositorio.

```bash
cp .env.example .env            # definir DOMINIO, CADDYFILE y ADMIN_PASSWORD
docker compose up -d --build
```

- `docker-compose.override.yml` (propio de este servidor) publica Caddy en el puerto **8443** y la
  app en **127.0.0.1:4010**, que es la dirección a la que apunta Tailscale Funnel.
- Para configurar Funnel una sola vez: `tailscale funnel --bg 4010`.
- Para comprobarlo: `tailscale funnel status`.

Otras opciones de despliegue (VPS con dominio, red local con HTTP o HTTPS) se detallan en
`DESPLIEGUE.md`.

### 13.2 Actualizar a una versión nueva

```bash
./actualizar.sh           # publica el código tal como está en la carpeta
./actualizar.sh --pull    # primero hace git pull
```

El script:

1. Hace un respaldo, dentro del volumen y con copia en `./respaldos/`.
2. Construye la imagen nueva mientras la versión anterior sigue atendiendo.
3. Reemplaza el contenedor `app` (unos segundos sin servicio).
4. Espera a que la versión nueva esté sana y comprueba la respuesta local y por Tailscale.
5. Si algo falla, vuelve a la imagen anterior, guardada como `fallasabdregistro-app:anterior`.

Reversión manual:

```bash
docker tag fallasabdregistro-app:anterior fallasabdregistro-app:latest
docker compose up -d --no-deps --no-build app
```

### 13.3 Migraciones de base de datos

No hay comandos de migración: `db.js` las aplica solas al iniciar, son idempotentes y una base
antigua se actualiza sin perder datos. Ejemplos:

- Agregar columnas nuevas.
- Reconstruir `maquinas` para que el código sea opcional.
- Normalizar fechas.
- Crear índices.

Antes de cada actualización se hace un respaldo.

### 13.4 Respaldos y restauración

- **Automático:** diario, dentro del volumen (CU-13).
- **Manual:** `docker compose exec app node src/respaldo.js`.
- **Copiar fuera del servidor:** `docker compose cp app:/data/respaldos ./respaldos-$(date +%F)`.
- **Restaurar:** detener `app`, copiar `fallas.db` y `adjuntos/` del respaldo al volumen y volver a
  iniciar. El procedimiento completo está en `DESPLIEGUE.md`, sección *Respaldos*.

## 14. Pruebas

```bash
npm run test:api     # API: base temporal, no toca los datos reales
npm test             # API + frontend (requiere Chrome/Chromium)
```

Las pruebas de la API cubren:

- permisos por rol;
- validaciones;
- reglas de estado;
- subida y orden de fotos;
- paginación y conteos;
- máquinas sin código y la migración de bases antiguas;
- bloqueo por intentos fallidos;
- respaldos.

## 15. Mantenimiento y solución de problemas

| Síntoma | Revisión |
|---|---|
| La página no carga desde fuera | `tailscale funnel status` (debe apuntar a `127.0.0.1:4010`) · `curl http://127.0.0.1:4010/api/salud` |
| Contenedor reiniciándose | `docker compose ps` · `docker compose logs --tail 100 app` |
| "Demasiadas peticiones" | Subir `LIMITE_PETICIONES` o revisar qué equipo hace peticiones en bucle |
| Usuario bloqueado | Esperar 15 min o restablecer su contraseña desde Usuarios |
| Las fotos no aparecen | Comprobar que existan `/data/adjuntos/<archivo>`; las miniaturas se regeneran solas si se borran |
| Espacio en disco | `docker system df`; los respaldos ocupan base + adjuntos por cada copia |
| Pantalla desactualizada tras actualizar | Recargar con Ctrl + F5 (el `index.html` no se guarda en caché) |

**Registros:** `docker compose logs -f app`. La auditoría de uso se consulta con
`GET /api/auth/actividad`.
