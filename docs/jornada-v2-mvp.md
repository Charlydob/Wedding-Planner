# Wedding Planner V2 · iteraciones 02–08

Rama `v2/mvp`. Parte de las iteraciones 00–01 en `86f66df`. El alcance maestro sigue en [la especificación V2](especificacion-v2.md). La revisión visual se realiza al final del recorrido integrado.

| Iteración | Cambios | Archivos principales |
| --- | --- | --- |
| 02 · Invitados | Filas en edición directa, autoguardado por cambios, añadir y borrar en bloque, filtros, búsqueda, CSV y pegado de Excel. Columnas tipadas, reordenables y ocultables. | `public/guest-grid.js`, `public/guest-data.js`, `guest-service.mjs` |
| 03 · Proveedores y presupuesto | Categorías libres, estados de contacto, negociación, contratación y pago, alternativas por servicio y contratos complementarios. Comparativa con referencia y simulación de asistentes. Los paquetes excluyen alternativas que incluyen expresamente otro servicio. Aportaciones de invitados separadas de gastos. | `public/model.js`, `public/dashboard.js`, `public/app.js` |
| 04 · Invitaciones | El propietario publica y revoca enlaces individuales. Respuesta sin cuenta y sin acceso a la planificación. Menús dinámicos, alergias y acompañantes. Se indica el RSVP pendiente de revisión. El enlace usa un token aleatorio cuya huella queda en SQLite. | `invitation-service.mjs`, `public/invitation.js` |
| 05 · Plano 2D | Elementos movibles y rotables, plano de referencia, plantillas, capacidad y asientos, conteo de menús por mesa y exportaciones PNG y CSV. Las asignaciones actualizan la columna Mesa de invitados. | `room-service.mjs`, `public/room.js`, `public/room-data.js` |
| 06 · Catálogo | Fichas con fuente, consulta pública y copia separada a la boda. Aportaciones voluntarias de precios, condiciones, menú, experiencia, fotos propias mediante enlace y geometría de planos. | `catalog-service.mjs`, `catalog-seed.mjs`, `public/catalog.js` |
| 07 · Confianza y planes | Cola privada de moderación, señales de duplicado, posible spam, datos privados y precios fuera de rango. Mediana con un presupuesto comunicado por cuenta, mínimo tres. Autorizaciones de temas y plantillas Pro validadas en servidor. Sin pagos. | `server.mjs`, `catalog-service.mjs`, `public/catalog.js`, `compose.yaml` |
| 08 · Integración | Vista local con base y cookie propias, revisión independiente de accesos, pruebas económicas y de persistencia, documentación y preparación de despliegue. | `preview.mjs`, `test/app.test.mjs`, `README.md`, este registro |

## LaBiblia y reutilización

Referencia `36dcbee95c82944d6905c545288152bfe05b9da7`. Se consultaron AGENTS, operación, calidad, autenticación, persistencia, despliegue, catálogo y avisos. Sin retiradas en la revisión consultada.

- **AUTH-ONBOARDING-001 v1.1**. Activación privada por HTTPS y contraseña elegida por el propietario. El MVP conserva este acceso y añade un flujo público de invitación con alcance individual.
- **base-datos-hetzner**. Huella del documento `5fbb0809ae48a4edb379c7456f8918a3776c3abc`. Migración aditiva a esquema SQLite 4, probada en copia con integridad, claves foráneas, datos y login previo.
- **FIX-DEPLOY-001 v1.0.0 y SKILL-DEPLOY-HETZNER-001 v1.0.0**. Consultados para preparar el despliegue futuro por SHA, copia y reversión. Esta entrega solo usa una vista local.
- **FIX-UI-001 v1.0.0**. Se conserva el zoom y el comportamiento del cursor. Los componentes visuales experimentales de Violeta no se adoptaron.
- **FastTable** `3280d8d5b57fec849e7ec408ddc31bdf47a37763`. Revisados `web/editor/geometry.js`, `web/editor/gesture.js` y sus pruebas. Se adaptaron el límite de coordenadas, la normalización angular y la transformación a coordenadas locales. La capa de sala y asientos es propia porque las entidades de restauración tienen otro contrato.
- **Home3D** `b330a3d199bffee52bbe0bc3f346d216e5e5afb5`. Revisados `src/plan.js` y su dependencia de paredes y huecos. Sirvió como referencia. FastTable ya ofrecía la variante de geometría 2D desacoplada que necesitaba este MVP.

## Fichas iniciales

Datos consultados el 30/11/2026. Se guardan nombre, categoría, localidad, URL de la fuente y fecha. Sin tarifas iniciales. Las fuentes corroboran datos de ficha y no equivalen a una verificación de presupuestos, menús, disponibilidad o condiciones. Se conservaron enlaces, sin reutilizar fotografías ni reseñas.

- Culleredo. [Pazo de Vilaboa](https://www.pazodevilaboa.es/bodas/)
- Mondoi. [Pazo de Santa Cruz de Mondoi](https://pazodesantacruz.com/tu-boda/)
- Monte de San Pedro, A Coruña. [A Mar Eventos](https://amareventos.com/)
- Outes. [Pazo do Tambre](https://pazodotambre.es/contacto/)
- A Coruña. [La Cuchara Veggie](https://lacucharaveggie.com/catering/)
- A Coruña. [Zlick](https://zlick.net/eventos/)
- A Coruña. [Médula Floristería](https://medulaflor.com/bodas-y-eventos/)

## Verificación y límites

- Cuatro pruebas Node cubren autogestión inicial, aislamiento, invitaciones de boda, CSV, cobros, escenarios, RSVP, asientos, moderación pendiente y copias. La revisión independiente fue estática. Se corrigieron el filtro de enlaces privados, la carga automática de medios, el rechazo de RSVP y las validaciones de invitados y referencias retiradas.
- Chromium con emulación móvil recorrió CSV, guardado de fila, publicación, RSVP y menú individual, asignación a mesa, catálogo público, moderación y cambio de los cinco temas. La revisión visual completa y las comprobaciones en dispositivos físicos quedan para el propietario.
- La sintaxis y la configuración Docker Compose se verificaron. El motor local de Docker no estaba activo para construir el contenedor. Producción queda en la revisión anterior. Antes de desplegar, se requiere una copia consistente, descargar el SHA aprobado a staging, probar la imagen y restauración, configurar moderadores por UUID y verificar HTTPS, autenticación, revocación y API privada. Si falla la puesta en servicio, volver a la imagen previa y evaluar restauración de datos.
- Una sala por boda y colocación 2D; los asientos numerados se asignan a la persona principal, con capacidad reservada para los acompañantes. No hay editor 3D ni catálogo exhaustivo de establecimientos.
- Las fotos, audio y vídeo de invitaciones requieren URL HTTPS y un clic del invitado. La vista previa del editor muestra la composición de texto y horarios. Sin biblioteca de medios propia, envío directo por servidor ni seguimiento de entrega. WhatsApp y correo abren las aplicaciones del usuario.
- El catálogo comienza con siete fichas. La moderación automática es heurística. La publicación exige revisión humana. Tres cuentas indican diversidad de aportaciones, sin demostrar independencia de personas. Sin comprobación documental ni precios oficiales inventados.
- No se ha habilitado autoservicio de planes, cobros, recuperación autónoma posactivación ni trabajo sin conexión para los datos de la boda.

## Entrega y siguiente paso

`npm run preview` abre el entorno local en `http://127.0.0.1:3061/`. Pulsa **Abrir boda de ejemplo**. El entorno permite los cinco temas y la cola de moderación de pruebas. La base `data/mvp-preview.sqlite` queda separada de producción. El recorrido usa datos ficticios salvo las fichas públicas con fuente.

El siguiente paso es la revisión integral del propietario y, tras la autorización de producción, la validación de la imagen y el plan de reversión en Hetzner.
