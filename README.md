# Cuaderno de boda

La vista de prueba utiliza Node.js 22.16 o posterior. Ejecuta `npm ci` antes del primer arranque y `npm run preview` para abrir la boda ficticia en http://127.0.0.1:3068/. La vista 3D usa WebGL y la importación PDF renderiza localmente la página seleccionada.

PWA privada en español para organizar varias bodas desde una cuenta. Cada boda tiene sus propios proveedores, escenarios, pagos, tareas, agenda, lista de invitados y documentos.

## Uso local

Requiere Node.js 22.16 o superior. El contenedor usa Node.js 24. La aplicación usa SQLite y no necesita instalar dependencias npm.

```sh
npm test
npm start
```

Abre http://localhost:3047. El primer acceso usa una invitación inicial emitida para esa base de datos. Después de activar tu cuenta puedes crear una boda en blanco. También puedes elegir **Explorar datos de ejemplo** desde una cuenta sin bodas. Los datos de ejemplo están marcados y no tienen fecha de boda. La aplicación instalada como PWA requiere conexión para acceder a datos y editarlos.

## Vista de prueba de la iteración 11

En la rama V2, ejecuta `npm run preview` y abre [la vista local](http://127.0.0.1:3068/). Pulsa **Abrir boda de ejemplo** para probar Inicio y los cinco temas con una sesión ficticia. La vista usa su propia base en `data/iteration11-preview.sqlite` y solo escucha en este ordenador. Para el plan de la V2 y las comprobaciones de esta etapa, consulta el [registro de la iteración 11](docs/jornada-v2-11.md).

## Accesos

- **Propietario** gestiona la boda y sus accesos.
- **Edición** permite editar la planificación. Es el permiso habitual para la pareja.
- **Lectura** permite consultar toda la boda, incluidos contactos y adjuntos.
- Genera un enlace en **Accesos** y compártelo en privado. El enlace requiere una cuenta con ese correo, caduca a los siete días y es de un solo uso. Puedes anularlo o retirar un acceso concedido. No hace falta configurar correo. La aplicación no envía correos ni dispone de restablecimiento de contraseña por correo.
- La lista de invitados y el RSVP los mantienen las personas con acceso de edición. Las personas invitadas a la celebración no necesitan cuenta.

La primera persona activa su cuenta desde el navegador por HTTPS mediante un enlace privado de un solo uso, válido durante 24 horas. Elige y confirma su propia contraseña. Si la app de mensajería elimina el fragmento del enlace, puede pegar el código en /setup. Si caduca, el operador autorizado puede volver a emitir una invitación mientras la cuenta inicial siga sin crear. Las demás personas se registran desde su invitación a una boda. Las sesiones caducan a los siete días y se invalidan al cerrar sesión.

## Presupuesto

- Una oferta se calcula aplicando el mínimo de facturación al fijo más el precio por invitado, sumando los extras y aplicando el IVA. Si falta el IVA, el cálculo usa 0 %. Introduce el precio final acordado con IVA para marcar una oferta como reservada, contratada o pagada.
- Cada escenario elige una alternativa por servicio. Un compromiso sustituye a la alternativa de ese servicio en los escenarios. Registra servicios distintos dentro de una categoría para contratar proveedores complementarios. Los paquetes eliminan del estimado las alternativas de servicios explícitamente incluidos. Los pagos y contratos ya registrados conservan sus importes.
- El estimado incluye compromisos y ofertas seleccionadas. **Pendiente de pagar** aplica pagos a sus respectivos compromisos. **Margen** descuenta todo lo pagado más los saldos proyectados, incluidos los pagos históricos de alternativas que ya no están activas. Registra los anticipos efectuados en **Pagos**.
- Si faltan precios, el estimado es parcial. El comparador también muestra capacidad y disponibilidad. Los caterings que admite cada pazo se anotan en la ficha del pazo y el escenario avisa si hay que comprobar el catering externo o el aforo.
- Los adjuntos son privados y se descargan con sesión. Se admiten hasta 50 archivos de 2 MB por boda. Usa enlaces en las notas para documentos de mayor tamaño.

## Invitaciones, planos y catálogo

Activa la columna Menú desde **Invitados → Configurar columnas**. Los cambios conservan las respuestas anteriores. Publica una invitación individual desde **Invitados → Crear invitación**. El enlace es privado y revocable. Volver a publicarlo sustituye al anterior. Los invitados responden sin cuenta. Puedes subir una foto y, con Pro, un vídeo por invitación. Los archivos propios se guardan de forma privada y persistente. Los enlaces HTTPS y la música externa se cargan bajo demanda.

En **Organización → Plano y mesas** puedes gestionar varias salas y guardar distribuciones alternativas, importar una referencia, asignar invitados y descargar el plano y el CSV privado para catering. Compartir un plano en el catálogo publica la geometría con nombres genéricos, sin imagen de referencia, asignaciones ni datos personales.

El catálogo público se consulta en /catalogo. El acceso de moderación en producción requiere una lista de UUID de cuenta explícitos en `CATALOG_MODERATORS`. Las aportaciones limpias de cuentas con correo verificado se publican automáticamente sin etiqueta de verificación. Las señales de abuso y las denuncias pueden poner contenido en cuarentena. Las medianas excluyen precios públicos y usan un presupuesto publicado por cuenta; aparecen a partir de tres cuentas. El plan Pro es una autorización almacenada por cuenta. No hay pagos, compra autoservicio ni concesión de Pro desde el cliente. Un operador autorizado puede asignar el plan con `docker compose exec -T app node plan-admin.mjs correo free|pro`. Pasar a Gratis aplica los límites a las próximas operaciones y conserva datos existentes.

Para habilitar alta por correo y recuperación, configura `RESEND_API_KEY` y `ACCOUNT_MAIL_FROM` en el entorno del servidor. En la vista local puedes probar ambas con una dirección que termine en `@example.test`. Las cuentas existentes verifican su correo desde Ajustes para habilitar la recuperación.

## Despliegue en Hetzner

Destino previsto: `https://weddingplanner.charlydob.com`. Se comprobó en solo lectura que Docker Compose y Caddy ya están en uso, que el puerto 3047 estaba libre y que el dominio resolvía vía Cloudflare. Revalida puerto, espacio en disco, DNS de origen y reglas del proxy antes del alta. El proyecto usa un volumen independiente y se ejecuta en una sola instancia.

### Preparar y probar el servicio

Tras autorizar el despliegue, clona este repositorio en un directorio nuevo, por ejemplo `/opt/wedding-planner`. Ejecuta estos comandos desde ese directorio.

```sh
umask 077
cp -n .env.example .env
chmod 600 .env
```

Si ajustas `WEDDING_PORT`, cambia también el puerto del proxy. No publiques el archivo ni lo imprimas en registros.

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:3047/healthz
```

### Activar HTTPS

En Cloudflare, verifica que el registro `weddingplanner` apunte al servidor correcto y usa TLS **Full (strict)** con un certificado válido en Caddy. Si la emisión falla por el proxy, comprueba el método de validación ACME que utiliza el servidor y sus reglas de acceso antes de modificar el registro. Limita cualquier cambio a este subdominio.

Incorpora únicamente el bloque [weddingplanner.Caddyfile](deploy/weddingplanner.Caddyfile) a la configuración vigente de Caddy. Guarda una copia privada del archivo previo y valida la configuración completa antes de recargar.

```sh
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
curl -fsS https://weddingplanner.charlydob.com/healthz
```

En el dominio HTTPS, comprueba la pantalla de activación, el acceso privado y la instalación de la PWA. Usa datos aislados para probar creación de cuenta, inicio de sesión, creación de boda e invitación de lectura en otra sesión. Comprueba que esa sesión no puede editar y que una cuenta sin invitación no ve la boda. Verifica que el navegador ofrece instalar la PWA y que el proxy no cachea las rutas de la aplicación. El servicio devuelve `Cache-Control: no-store`. Si hay reglas de caché en Cloudflare, excluye este subdominio de ellas. El puerto de la app escucha únicamente en localhost del servidor.

### Activación inicial

El operador autorizado genera localmente 32 bytes aleatorios en Base64URL sin relleno y calcula el SHA-256 hexadecimal de la cadena resultante. Envía solo la huella al servidor mediante `docker compose exec -T app node initial-access.mjs HUELLA_SHA256`. Entrega el enlace `https://weddingplanner.charlydob.com/setup#activate=CODIGO_PRIVADO` exclusivamente a la persona autorizada. La huella queda en SQLite y una emisión nueva invalida la anterior. Tras crear la primera cuenta, la aplicación cierra este flujo. La creación y renovación son operaciones de administración. La persona invitada usa únicamente el navegador.

### Copias y retirada

Crea una copia consistente mientras la app está activa. El script comprueba la integridad de SQLite e incluye usuarios y adjuntos.

```sh
cd /opt/wedding-planner
sh deploy/backup.sh /opt/backups/wedding-planner
```

Programa una copia diaria desde ese directorio, limita el acceso al directorio de copias y configura retención y una segunda copia cifrada fuera de Hetzner. Comprueba periódicamente la recuperación. Para restaurar, copia primero el estado actual, para solo el servicio `app` y ejecuta desde el directorio del proyecto:

```sh
docker compose stop app
docker compose run --rm -T --no-deps app node -e '
  const fs = require("node:fs");
  const db = process.env.DB_PATH;
  const temporary = db + ".restore";
  fs.writeFileSync(temporary, fs.readFileSync(0), { mode: 0o600, flag: "wx" });
  const snapshot = new (require("node:sqlite").DatabaseSync)(temporary, { readOnly: true });
  if (snapshot.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw Error("Copia inválida");
  snapshot.close();
  for (const suffix of ["-wal", "-shm"]) fs.rmSync(db + suffix, { force: true });
  fs.renameSync(temporary, db);
' < /ruta/privada/copia-verificada.sqlite
docker compose up -d --wait
curl -fsS http://127.0.0.1:3047/healthz
```

Ejecuta primero el procedimiento en una copia aislada. Para retirar la aplicación, quita solo su bloque de Caddy, valida y recarga. Usa `docker compose down` desde este proyecto para detenerlo conservando su volumen.

Referencia del proxy: [Caddy reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).
