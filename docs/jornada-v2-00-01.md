# Wedding Planner V2 · jornada 00–01

Fecha 30/11/2026. Rama `v2/00-01-editorial`. La [especificación maestra](especificacion-v2.md) conserva el alcance completo y la secuencia aprobada.

## 00 · auditoría y definición

Partida en `3dcf4b1` de main. El servidor Node y SQLite sirve la PWA, el acceso inicial privado, las invitaciones de pareja, los roles y los datos por boda. La interfaz previa ofrecía checklist, cronología, proveedores, comparativas, presupuesto, invitados y accesos. Las dos pruebas de partida pasaron. Se reutilizan las rutas y modelos funcionales. Las funciones nuevas de invitados, proveedores, invitaciones digitales, planos, comunidad y monetización se mantienen en sus iteraciones asignadas.

## 01 · implementación

- `DESIGN.md`, `public/style.css`, `public/themes.js`, `public/index.html` y `public/manifest.webmanifest` definen la identidad Romantic Editorial, superficies y componentes compartidos, y las cinco paletas. `public/editorial.webp` y `public/botanical.webp` son recursos originales generados para esta jornada, sin imágenes de proveedores reales.
- `public/app.js` y `public/dashboard.js` contienen la navegación, el resumen de Inicio y Ajustes. Proveedores conserva comparativas y presupuesto, Organización contiene tareas y agenda, Ajustes contiene los accesos a la boda. El progreso cuenta tareas completadas y una decisión por categoría activa. Una reserva cuenta como decisión y puede seguir pendiente de contrato.
- `server.mjs` añade la migración transaccional al esquema SQLite 2. Las tablas de preferencias y actividad son aditivas. El servidor valida el tema contra el plan y guarda la elección por usuario. La actividad se limita a las últimas 100 entradas por boda y devuelve las 12 más recientes a los miembros. El historial empieza con la migración y no reconstruye ediciones anteriores. El RSVP sigue siendo manual hasta la iteración de invitaciones digitales.
- `preview.mjs` y `package.json` habilitan la vista local en `http://127.0.0.1:3058/` con su propia base excluida de Git. La sesión ficticia y la prueba de temas Pro se permiten solo cuando el servidor se inicia expresamente en ese modo de desarrollo, en loopback y con base separada. En el servicio normal los temas de pago están restringidos por plan y se mantiene el flujo de autenticación.
- `test/app.test.mjs` verifica las regresiones de planificación, preferencias autorizadas y actividad, además de conservar las comprobaciones de autenticación, aislamiento, adjuntos, presupuesto y copia.

## LaBiblia

Revisión consultada `36dcbee95c82944d6905c545288152bfe05b9da7`. Se comprobaron AGENTS, operación, estado, hoja de ruta, catálogo de diseño, calidad, avisos y fixes. Sin retiradas en el inventario de esta revisión.

| Recurso | Versión | Aplicación |
| --- | --- | --- |
| AUTH-ONBOARDING-001 | 1.1 | Se conserva el flujo de primer acceso, incluidas las variantes de URL y la alternativa manual. |
| base-datos-hetzner | Huella `5fbb0809ae48a4edb379c7456f8918a3776c3abc` | Esquema 2 aditivo y transaccional. Datos de prueba separados. |
| FIX-UI-001 | 1.0.0 | Se preservan selección, zoom y foco. La solución se aplica al diagnóstico del navegador cuando aparece el síntoma. |
| SKILL-DEPLOY-HETZNER-001 y FIX-DEPLOY-001 | 1.0.0 | Consultados. La vista de esta jornada es local, sin cambios de producción. |

Los recursos experimentales de Violeta no se adoptaron. Se conserva la identidad propia aprobada para Wedding Planner y se deja pendiente la aprobación de su ejecución visual.

## Comprobaciones

- Tres pruebas Node superadas. Sintaxis de servidor e interfaz comprobada y configuración de Docker Compose válida.
- Chromium con anchos de 375 y 1440 px. Se comprobó el orden de navegación, anclaje inferior, ausencia de desbordamiento horizontal en Inicio, carga de la fotografía, acceso a agenda, presupuesto e invitados, cambio de las cinco paletas y persistencia de la elección tras recargar. Una cuenta ficticia distinta conservó el tema gratuito predeterminado.
- Migración sobre una copia consistente de una base ficticia previa. Esquema 2, recuentos conservados, integridad y claves foráneas correctas e inicio de sesión previo operativo. La base original y el volumen de producción quedaron fuera de la prueba.
- Vista disponible en el navegador del ordenador donde se ejecuta Codex. Sin entorno remoto de prueba ni comprobaciones en dispositivos físicos. La aprobación visual y de experiencia corresponde al propietario.

## Cierre

La vista queda disponible para revisión de interfaz y experiencia por el propietario. Producción sigue en su revisión anterior. La siguiente iteración es 02, invitados y edición masiva, tras la aprobación de la dirección visual.