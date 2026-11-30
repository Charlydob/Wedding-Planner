# Wedding Planner V2 · iteración 10

Base `2cd4fd0` de `v2/mvp`. La referencia visual entregada por el propietario se usó para la jerarquía del salón, la ilustración de piedra y madera, la barra lateral y las herramientas de asignación. No se añadió la imagen de referencia al repositorio ni se usa como fondo.

## Implementación

- `public/style.css`, `public/app.js` y `DESIGN.md` comparten un sistema editorial entre Inicio, Organización, Proveedores, Comparar, Presupuesto, Invitados, Invitaciones, Ajustes y acceso. En escritorio hay navegación lateral ilustrada. En móvil se conserva la barra inferior y el plano aparece antes de los controles detallados. Se conservan The Wedding Journey y los cuatro temas Pro.
- `public/pazo.webp` y `public/room-atlas.webp` contienen ilustraciones originales generadas para esta iteración. El atlas empaqueta piezas independientes de mantelería, sillas, flores, pavimento, piedra, puertas, ventanas, vegetación, luces, pista y decoración. La biblioteca permite insertar mesas redondas, rectangulares y presidenciales con tamaños y propiedades propios.
- `public/room-art.js` pinta elementos individuales en el lienzo. `public/room.js` conserva posición, giro, selección, asientos, capacidad, guardado y exportación. Incluye un plano ilustrado en las bodas de ejemplo, zoom para pantallas pequeñas y una columna con búsqueda, selección de invitados y resumen de menús. Los nombres, ocupación y asientos proceden del estado del plano.
- `public/room-data.js` y `room-service.mjs` amplían el catálogo validado. El esquema SQLite queda en versión 5. Los planos anteriores conservan las mismas coordenadas y pueden editarse. `server.mjs` sirve las ilustraciones y completa únicamente los datos ficticios de la vista de prueba. No cambian los roles ni el acceso a datos por boda.

## LaBiblia y comprobaciones

Revisión de LaBiblia `36dcbee95c82944d6905c545288152bfe05b9da7`. Consultados AGENTS, operación, diseño y avisos. La identidad propia de Wedding Planner sustituye en esta iteración la anterior composición Romantic Editorial. Se conserva **AUTH-ONBOARDING-001 v1.1** y el comportamiento de foco, selección y zoom revisado con **FIX-UI-001 v1.0.0**.

- Pruebas Node de autenticación, permisos, presupuestos y persistencia. Sintaxis y configuración Compose.
- Chromium en 1280 y 390 px. Comparación visual del salón con la referencia, navegación por las vistas, arrastre, guardado y recuperación de objetos nuevos, exportación PNG, ampliación en móvil, tema y pantalla de cuenta. Los recursos se generan localmente y se cargan desde el mismo origen.
- Vista local en [127.0.0.1:3066](http://127.0.0.1:3066/), con base `data/iteration10-preview.sqlite`. **Abrir boda de ejemplo → Organización → Plano y mesas**. El plano inicial es una muestra editable; se guarda al pulsar Guardar plano.
- La composición es una adaptación 2D con ilustraciones nuevas. La emulación móvil no sustituye la revisión en dispositivos físicos. La revisión de la fidelidad por el propietario sigue pendiente. Producción conserva su revisión anterior.