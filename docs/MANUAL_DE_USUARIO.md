# Manual de usuario — Control de Fallas Técnicas

**Laboratorios ABD · Maquinaria de planta**
Versión: diciembre 2026

Desarrollo del sistema: Ing. Edgar Rojas Apaza · Recolección de datos: Ing. Airton Junior Gonzales Ramos

---

## 1. ¿Para qué sirve el sistema?

Control de Fallas reúne en un solo lugar:

- La **ficha de cada máquina** de planta: datos de placa, datos eléctricos y de servicios, fotos y
  planos o documentos PDF.
- El **historial de fallas** de cada máquina: qué pasó, cuál fue la causa probable y qué solución se
  aplicó.

Así, cuando una máquina vuelve a fallar, cualquier persona puede buscar el código de alarma o el
síntoma y ver cómo se resolvió antes.

## 2. Ingreso al sistema

1. Abra el navegador (Chrome, Edge o Firefox) en la dirección que le indicó el responsable del
   sistema. Fuera de la planta: **https://fallas.tail70e948.ts.net**
2. Escriba su **usuario** y su **contraseña** y pulse **Ingresar al sistema**.

![Pantalla de ingreso](img/01-login.jpg)

3. **Primer ingreso:** el sistema le pedirá elegir una contraseña personal. Debe tener al menos
   8 caracteres, con letras y números, y ser distinta de la que le entregaron. Una lista le va
   marcando qué requisitos ya cumple.

![Primer ingreso: cambio obligatorio de contraseña. Cada requisito cumplido se marca con ✓](img/21-primer-ingreso.jpg)


> Si se equivoca de contraseña 5 veces seguidas, el acceso se bloquea 15 minutos. Si la olvidó,
> pida al administrador que se la restablezca.

Para **salir**, pulse el icono de la puerta (arriba a la derecha). La sesión se cierra sola
después de 7 días.

### Pantalla principal

- **Menú lateral (izquierda):** secciones del sistema. Se puede plegar con la flecha o con
  **Ctrl + B**. En el celular se abre con el botón ☰.
- **Barra superior (derecha):** su nombre y rol (pulse sobre él para ir a *Mi cuenta*), el botón de
  **modo claro / oscuro** y el botón para **cerrar sesión**.

![Pantalla principal en modo oscuro: menú lateral a la izquierda y barra superior a la derecha](img/20-modo-oscuro.jpg)

En el **celular** el menú se oculta y se abre con el botón ☰ de la esquina superior izquierda.

![En el celular: pantalla de Fallas](img/23-celular-fallas.jpg) ![En el celular: menú abierto con el botón ☰](img/24-celular-menu.jpg)


## 3. Roles: qué puede hacer cada usuario

| Acción | Operador | Técnico | Administrador |
|---|:---:|:---:|:---:|
| Consultar fallas y buscar por código de alarma o síntoma | ✔ | ✔ | ✔ |
| Registrar una falla nueva | — | ✔ | ✔ |
| Ver el Tablero y la Maquinaria (fichas, fotos, documentos) | — | — | ✔ |
| Editar o borrar fallas y soluciones | — | — | ✔ |
| Crear, editar o borrar máquinas y sus fotos | — | — | ✔ |
| Administrar usuarios | — | — | ✔ |
| Cambiar su propia contraseña | ✔ | ✔ | ✔ |


Cada usuario ve en el menú sólo las secciones que le corresponden. Por ejemplo, un Operador sólo ve **Fallas**:

![Vista de un Operador: sólo ve la sección Fallas](img/22-operador.jpg)


## 4. Tablero (administrador)

Muestra todas las máquinas como tarjetas con su foto, departamento y tres datos clave:
**tensión de alimentación, corriente nominal y potencia**. Si una máquina tiene fallas sin
solución, aparece un aviso rojo con la cantidad.

![Tablero: una tarjeta por máquina con su foto y datos eléctricos](img/02-tablero.jpg)


- **Buscar:** escriba el código (por ejemplo `AM-015-26`), el nombre, el área o la referencia POE.
  Si pulsa **Enter** con un código exacto, el sistema abre directamente esa máquina. Si escribe el
  número de una falla (por ejemplo `FAL-0020`), abre la máquina con esa falla.
- **Filtrar** por departamento (con el desplegable o con los botones de colores) o por área.
- **Abrir una máquina:** haga clic en su tarjeta (**Ver ficha →**).

![Búsqueda en el Tablero: al escribir «TAPONADORA» quedan sólo las máquinas que coinciden](img/03-tablero-buscar.jpg)


## 5. Maquinaria (administrador)

Tabla con todas las máquinas: equipo, código, departamento, área, capacidad, referencia POE y
número de fallas.

![Lista de Maquinaria](img/04-maquinaria.jpg)


- **Buscar** por código, nombre de equipo, área o Ref. POE, y **filtrar por departamento**.
- Las máquinas sin código asignado muestran la etiqueta **Sin código**.
- Haga clic en una fila para abrir su **ficha**.

### 5.1 Registrar una máquina nueva

1. Pulse **+ Nueva máquina**.
2. Complete los **datos de la placa**:
   - **Código:** el asignado por Garantía de Calidad (ej. `AM-015-01`). **Si la máquina no tiene
     código, deje el campo vacío.** No hace falta escribir "N.A": el sistema la mostrará como
     *Sin código*. Dos máquinas no pueden tener el mismo código.
   - **Equipo** (obligatorio), departamento, área, marca, modelo, serie, capacidad, Ref. (POE) y
     **año de fabricación**.
3. Complete los **datos eléctricos y de servicios**: tensión de servicio, tensión de mando,
   intensidad nominal, potencia y presiones de aire, vapor e hidráulica.
4. Pulse **Guardar máquina**. Se abre la ficha de la máquina nueva.

![Formulario «Nueva máquina». Sólo el campo Equipo es obligatorio](img/05-nueva-maquina.jpg)


## 6. Ficha de la máquina (administrador)

Arriba se ven todos los **datos de la máquina y de servicios**. Debajo están las **fotos del equipo**
(hasta 4) y dos pestañas: **Historial de fallas** y **Documentación**.

![Ficha de la máquina: datos, fotos del equipo e historial de fallas](img/06-ficha.jpg)


### 6.1 Editar o borrar la máquina

- **Editar máquina:** abre el mismo formulario del alta con los datos actuales.
- **Borrar máquina:** borra la máquina **con todas sus fallas, soluciones y fotos**. No se puede
  deshacer. Para confirmar, escriba el código de la máquina, o su nombre si no tiene código.

### 6.2 Fotos del equipo

- **Agregar:** pulse la casilla **+** y elija una o varias fotos (JPG, PNG o WEBP). Las fotos del
  celular se reducen solas antes de subirse. El contador indica cuántas hay (máximo 4).
- **Ordenar:** use las flechas **← →** o arrastre la foto desde el icono ⠿. La primera foto es la
  que aparece en la tarjeta del Tablero.
- **Ver en grande:** haga clic en la foto. Ahí puede escribir una **descripción**.
- **Quitar:** pulse la **×** de la foto, o **Quitar** en la vista ampliada.

![Foto ampliada: abajo se escribe la descripción y están los botones Quitar y Cerrar](img/07-foto-ampliada.jpg)


### 6.3 Documentación

En la pestaña **Documentación** se suben **planos y documentos PDF** de la máquina (manuales,
diagramas, fichas técnicas). Haga clic en un PDF para abrirlo en otra pestaña.

![Pestaña Documentación con los PDF de la máquina, agrupados por tipo](img/09-documentacion.jpg)


### 6.4 Historial de fallas de la máquina

Tabla con todas las fallas de esa máquina: código de alarma, descripción de la falla, solución
aplicada, causa probable y categoría.

- **Filtros:** *Todas / Con solución / Sin solución*, buscador (código de alarma, falla o solución)
  y *Con y sin código* de alarma.
- **Color del borde de la fila:** verde = resuelta; ámbar = se intentó una solución pero la falla
  sigue; rojo = todavía sin solución.
- **Acciones de cada fila:**
  - 👁 **Ver detalle:** muestra la falla completa, sólo para consulta (ver §7.3).
  - ✏️ **Editar:** corrige la falla y sus soluciones (ver §7.4).
  - 🗑 **Borrar:** elimina la falla con sus soluciones y fotos (pide confirmación).

## 7. Fallas

La sección **Fallas** está disponible para todos los usuarios. Muestra las fallas de todas las
máquinas, de la más reciente a la más antigua.

![Sección Fallas](img/12-fallas.jpg)


### 7.1 Buscar fallas

- **Buscador:** por código de alarma, descripción de la falla, causa o texto de la solución.
  Ejemplo: escriba `3205` para ver cómo se resolvió antes esa alarma.
- **Segmentos:** *Todas*, *Con solución*, *Sin solución* (el número indica cuántas hay).
- **Filtros:** máquina, categoría y período (hoy, últimos 7 días, 30 días, 3 meses, este año o un
  rango personalizado).
- **Limpiar filtros** vuelve a mostrar todo.
- Haga clic en una fila para **desplegar el detalle** debajo de ella; otro clic lo cierra.

![Detalle desplegado debajo de la fila al hacer clic](img/13-fallas-detalle.jpg)

![Búsqueda por texto («presion») con período personalizado; «Limpiar filtros» vuelve a mostrar todo](img/14-fallas-filtros.jpg)


### 7.2 Registrar una falla (técnico y administrador)

1. En **Fallas**, pulse **Registrar falla**. Desde la ficha de una máquina, la máquina ya viene
   elegida.
2. Elija la **máquina**.
3. Indique si la falla tiene **Código de alarma** (el que muestra la pantalla de la máquina, por
   ejemplo `3205`) o es **Sin código de alarma**.
4. Escriba la **descripción de la falla** (qué se observó).
5. **Causas probables:** escriba una o varias (**+ Añadir otra causa**).
6. **Soluciones aplicadas:** describa la acción realizada. Marque **Efectiva** si resolvió la falla
   y desmárquela si fue sólo un intento. Puede añadir varias.
7. Revise la **fecha** y elija la **categoría** (Mecánica, Eléctrica, Neumática, Hidráulica,
   Electrónica, HMI, Operativa, Instrumentación, PLC, Servicios u Otra).
8. Pulse **Registrar falla**. El sistema asigna el número de falla (`FAL-0001`, `FAL-0002`…).

![Formulario «Registrar falla»](img/15-registrar-falla.jpg)


> **Qué hace el sistema solo:**
> - Una solución **efectiva** marca la falla como **resuelta**.
> - Una solución no efectiva la deja **en proceso**.
> - Si se quita la única solución efectiva, la falla se **reabre**.

### 7.3 Ver el detalle de una falla

Muestra el estado (solucionada, en intento o sin solución), número de falla, máquina, fecha,
categoría, código de alarma, **todas las soluciones aplicadas** con su fecha, la causa probable y
las **fotos y documentos de la falla**.

![Detalle de una falla: estado, datos, soluciones aplicadas, causa y fotos](img/11-detalle-falla.jpg)


El detalle es **sólo para consulta**. Para corregir algo use el lápiz ✏️ de la tabla. Los
administradores sí pueden agregar o quitar fotos de la falla desde aquí (hasta 10 por falla).

### 7.4 Editar una falla y sus soluciones (administrador)

Pulse el lápiz ✏️ en el historial de la máquina. En el formulario:

- Corrija descripción, código de alarma, causas, fecha o categoría.
- **Soluciones registradas:** corrija el texto o la casilla *Efectiva* de cada solución ya
  guardada. Para borrar una, pulse su **×**: queda tachada y se borrará al guardar. Pulse **↺** para
  conservarla.
- **Nuevas soluciones:** agregue intervenciones posteriores.
- Pulse **Guardar cambios**.

![Editar falla: a la derecha, las soluciones ya registradas (corregibles) y las nuevas soluciones](img/10-editar-falla.jpg)


## 8. Usuarios (administrador)

![Sección Usuarios](img/16-usuarios.jpg)


- **Crear usuario:** nombre completo, usuario para ingresar, rol y contraseña inicial (mínimo
  8 caracteres con letras y números). La persona deberá cambiarla en su primer ingreso.
- **Cambiar rol:** Administrador, Técnico u Operador (sólo consulta).
- **Desactivar / Activar:** un usuario desactivado no puede ingresar y sus sesiones se cierran.
- **Restablecer contraseña:** asigna una clave nueva. Se cierran las sesiones de esa persona y
  deberá cambiarla al ingresar.

![Crear usuario](img/17-nuevo-usuario.jpg)

![Restablecer la contraseña de otro usuario](img/18-restablecer.jpg)


> Un administrador no puede quitarse su propio rol ni desactivarse, y siempre debe quedar al menos
> un administrador activo.

## 9. Mi cuenta

Pulse su nombre (arriba a la derecha) para ver sus datos y **cambiar su contraseña**: escriba la
actual y dos veces la nueva.

![Mi cuenta: cambio de contraseña](img/19-mi-cuenta.jpg)


## 10. Límites a tener en cuenta

| Elemento | Límite |
|---|---|
| Fotos del equipo (ficha) | 4 |
| Fotos y documentos por falla | 10 |
| Archivos por máquina (en total, incluidas sus fallas) | 40 |
| Tamaño por archivo | 25 MB |
| Formatos aceptados | Fotos JPG, PNG, WEBP · Documentos PDF |

Los campos de texto tienen un máximo de caracteres; los largos muestran un contador.

## 11. Preguntas frecuentes

**No veo el Tablero ni la Maquinaria.**
Su usuario es Operador o Técnico: esas secciones son sólo para administradores.

**No me deja guardar la máquina por el código.**
Ya existe otra máquina con ese código. Si la máquina no tiene código, deje el campo vacío.

**Hubo una actualización y la pantalla se ve rara.**
Recargue la página con **F5** (o **Ctrl + F5**).

**Subí una foto equivocada.**
Ábrala y pulse **Quitar**, o use la **×** de la miniatura.

**Me bloqueó por intentos fallidos.**
Espere 15 minutos, o pida al administrador que le restablezca la contraseña.

**¿Dónde se guarda la información?**
En el servidor de la empresa. Se hace un respaldo automático todos los días.
