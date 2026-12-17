# Puesta en producción

Guía para dejar **Control de Fallas** funcionando de forma estable y segura. Hay tres caminos:

| Opción | Cuándo conviene | Acceso |
|--------|-----------------|--------|
| **A. VPS en Internet** (recomendada si se necesita entrar desde fuera de la planta o desde el celular con datos) | Varios turnos, supervisores fuera de planta | `https://fallas.tuempresa.com` con HTTPS automático |
| **B. Servidor dentro de la planta (HTTP)** | Sólo se usa desde la red interna, más simple de dejar andando | `http://IP-del-servidor` |
| **C. Servidor dentro de la planta (HTTPS sin dominio)** | Red interna, pero se quiere el tráfico cifrado igual (recomendado sobre B) | `https://IP-del-servidor` |

Las tres usan lo mismo: **Docker Compose** con la aplicación y **Caddy** delante (proxy con HTTPS).

---

## A. VPS en Internet

### 1. Contratar el servidor y el dominio

- **VPS**: Ubuntu 24.04 LTS, 1–2 vCPU, **2 GB de RAM**, 25 GB de disco. Sirven Hetzner, DigitalOcean, Vultr o Contabo
  (aprox. 5–12 USD/mes). Con eso alcanza de sobra para una planta.
- **Dominio** (o subdominio de la empresa): crea un registro DNS **tipo A** `fallas.tuempresa.com` → IP del VPS.

### 2. Asegurar el servidor (una sola vez)

Conéctate por SSH como root y ejecuta:

```bash
# Usuario propio y actualizaciones automáticas de seguridad
adduser planta && usermod -aG sudo planta
apt update && apt -y upgrade && apt -y install ufw fail2ban unattended-upgrades
dpkg-reconfigure -plow unattended-upgrades

# Cortafuegos: sólo SSH, HTTP y HTTPS
ufw allow OpenSSH && ufw allow 80,443/tcp && ufw allow 443/udp && ufw enable
```

Copia tu llave SSH al usuario nuevo (`ssh-copy-id planta@IP`) y luego, en `/etc/ssh/sshd_config`, deja
`PasswordAuthentication no` y `PermitRootLogin no`; reinicia con `systemctl restart ssh`.
`fail2ban` bloquea automáticamente a quien intente adivinar contraseñas por SSH.

### 3. Instalar Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker planta   # cerrar sesión y volver a entrar
```

### 4. Subir la aplicación

```bash
git clone https://github.com/edgar2420/FallasAbdregistro.git
cd FallasAbdregistro
cp .env.example .env
nano .env          # DOMINIO=fallas.tuempresa.com  y  ADMIN_PASSWORD=una clave fuerte
docker compose up -d --build
```

En 1–2 minutos Caddy obtiene el certificado y la aplicación queda en `https://fallas.tuempresa.com`.
Entra con `admin` y la clave de `ADMIN_PASSWORD`: el sistema te pedirá cambiarla. Después crea las cuentas
de los operadores desde **Usuarios**.

### 5. Comprobar que está sano

```bash
docker compose ps              # ambos servicios "healthy" / "running"
docker compose logs -f app     # registros de la aplicación
curl https://fallas.tuempresa.com/api/salud
```

Recomendado: da de alta `https://fallas.tuempresa.com/api/salud` en un monitor gratuito
(UptimeRobot, Better Stack) para recibir un correo si el sistema deja de responder.

---

## B. Servidor dentro de la planta (HTTP simple)

Una PC o servidor con Ubuntu (o Windows con Docker Desktop) conectado a la red interna:

1. Instala Docker (paso 3 de la opción A; en Windows, [Docker Desktop](https://www.docker.com/products/docker-desktop/)).
2. Clona el repositorio, copia `.env.example` a `.env` y pon **`DOMINIO=:80`**.
3. `docker compose up -d --build` (en Windows: `iniciar-docker.bat`).
4. Desde cualquier equipo de la red: `http://IP-del-servidor`.

Asigna una IP fija a ese equipo en el router. Sin dominio no hay HTTPS con este modo: el tráfico
dentro de la red de la planta viaja sin cifrar (opción aceptable si la red local ya es de confianza).

---

## C. Servidor dentro de la planta, pero con HTTPS (sin dominio)

Igual que la opción B, pero Caddy emite su propio certificado (autofirmado) para que el tráfico
vaya cifrado aunque no haya un dominio público. El navegador mostrará una advertencia de
"conexión no segura" la primera vez, a menos que instales la raíz de Caddy (paso 4).

1. Instala Docker (igual que en la opción B).
2. Clona el repositorio, copia `.env.example` a `.env` y define:
   ```
   DOMINIO=:443
   CADDYFILE=./Caddyfile.local
   ADMIN_PASSWORD=una-clave-fuerte
   ```
3. `docker compose up -d --build` (en Windows: `iniciar-docker.bat`). Asigna una IP fija al
   servidor en el router. Desde cualquier equipo de la red: `https://IP-del-servidor`
   (el puerto 80 redirige solo a 443).
4. **Para quitar la advertencia del navegador** (recomendado, una vez por equipo): copia el
   certificado raíz que generó Caddy y agrégalo como autoridad de confianza.
   ```bash
   docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
   ```
   - **Windows**: doble clic en `caddy-root.crt` → *Instalar certificado* → *Equipo local* →
     *Colocar todos los certificados en el siguiente almacén* → *Entidades de certificación raíz
     de confianza*.
   - **Chrome/Edge en el resto de PCs**: comparte `caddy-root.crt` (por ejemplo, en una carpeta de
     red) e instálalo igual en cada equipo que use el sistema.

Sin este paso, el sistema sigue funcionando y el tráfico va cifrado igual; sólo queda la
advertencia visual del navegador, que los usuarios deben aceptar la primera vez.

---

## Qué protege al sistema

**Frente a caídas**
- `restart: unless-stopped`: si el proceso o el servidor se reinician, la app vuelve a levantarse sola.
- *Healthcheck* cada 30 s sobre `/api/salud` (también verifica la base de datos).
- Base SQLite en modo **WAL** con espera ante bloqueos; apagado ordenado que no corrompe datos.
- Límites de tiempo por conexión, de tamaño de petición y de memoria (512 MB), y registros rotados
  (máx. 30 MB), para que nada llene el disco ni la memoria.

**Frente a ataques**
- HTTPS obligatorio con HSTS; política de contenido (CSP) que sólo permite código de la propia app.
- Contraseñas con `scrypt`, cambio obligatorio de la clave inicial, bloqueo tras 5 intentos fallidos
  y límite general de peticiones por IP.
- Operadores sólo lectura; toda escritura exige rol administrador.
- Fotos y PDF validados por su contenido real y servidos sólo con sesión.
- Contenedor sin privilegios, con sistema de archivos de sólo lectura; la app no se expone directo a Internet.

---

## Respaldos

- **Automáticos**: cada 24 h se guarda una copia de la base y de las fotos en el volumen
  (`/data/respaldos/AAAA-MM-DD-HH-MM`), conservando las últimas 14.
- **Manual en cualquier momento**:
  ```bash
  docker compose exec app node src/respaldo.js
  ```
- **Copia fuera del servidor** (importante: si el VPS se pierde, se pierden sus respaldos). Programa en tu
  PC o en otro servidor una descarga diaria, por ejemplo:
  ```bash
  docker compose cp app:/data/respaldos ./respaldos-$(date +%F)
  ```
  o usa `rclone` hacia Google Drive/OneDrive. También puedes activar los *snapshots* del proveedor del VPS.

**Restaurar un respaldo**

```bash
docker compose stop app
# por si quedaron archivos temporales de la base anterior
docker compose run --rm --no-deps --entrypoint sh app -c "rm -f /data/fallas.db-wal /data/fallas.db-shm"
docker compose cp ./respaldos/2026-09-22-03-00/fallas.db app:/data/fallas.db
docker compose cp ./respaldos/2026-09-22-03-00/adjuntos app:/data/
docker compose start app
```

---

## Actualizar a una versión nueva

En el servidor, desde la carpeta del proyecto:

```bash
./actualizar.sh           # publica el código tal como está en la carpeta
./actualizar.sh --pull    # o: primero baja lo último de GitHub
```

El script hace todo en orden:

1. **Respaldo** de la base y las fotos (dentro del volumen y una copia en `./respaldos/`).
2. **Construye** la versión nueva mientras la actual sigue atendiendo.
3. **Reemplaza** el contenedor (unos segundos sin servicio).
4. **Comprueba** que responde en `127.0.0.1:4010` y por Tailscale (`https://fallas.tail70e948.ts.net`).
5. Si la versión nueva no arranca, **vuelve sola** a la anterior (queda guardada como imagen `:anterior`).

Tailscale Funnel apunta a `127.0.0.1:4010` (el contenedor `app`), así que no hay que tocar nada en
Tailscale: en cuanto termina el script, la actualización ya está en línea. Los usuarios sólo tienen
que recargar la página (F5).

Volver a la versión anterior a mano:

```bash
docker tag fallasabdregistro-app:anterior fallasabdregistro-app:latest
docker compose up -d --no-deps --no-build app
```

Las bases de versiones anteriores se migran solas al iniciar (se agregan las columnas nuevas sin perder datos).
