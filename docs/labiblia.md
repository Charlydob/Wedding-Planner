# Registro de adopción de LaBiblia

Fecha 2026-11-29. Revisión de referencia `36dcbee95c82944d6905c545288152bfe05b9da7`. Leídos AGENTS, operación, calidad, retroactividad, estado, hoja de ruta, acceso inicial, catálogo, avisos, fixes y skills de acceso, SQLite y despliegue. El inventario de avisos de esta revisión no contiene retiradas registradas.

| Recurso | Versión | Aplicación |
| --- | --- | --- |
| AUTH-ONBOARDING-001 | 1.1 | `server.mjs`, `initial-access.mjs`, `public/app.js`, `test/app.test.mjs`. Alta inicial móvil por HTTPS, contraseña propia y confirmación, invitación de 24 horas, huella SHA-256 y consumo en la transacción que crea cuenta y sesión. Alternativa de código manual, normalización de rutas y redirección desde login. |
| FIX-DEPLOY-001 | 1.0.0 | Revisión completa por SHA a través de la GitHub App de solo lectura. |
| SKILL-DEPLOY-HETZNER-001 | 1.0.0 | Descarga aislada, verificación, copia previa y reversión limitada al servicio de bodas. |
| base-datos-hetzner | Sin número publicado. Huella Git `5fbb0809ae48a4edb379c7456f8918a3776c3abc` | Aplicación parcial al almacenamiento existente. SQLite 3.54.1 en producción, volumen privado, usuario no privilegiado, WAL y migración transaccional a esquema 1. |
| Operación, calidad y retroactividad | Revisión de referencia indicada arriba | Registro de incidencia y pruebas proporcionales. Revisión independiente estática y pruebas negativas del flujo. |

El conector GitHub autorizado fue suficiente para consultar la biblioteca. El formulario usa el diseño propio de Wedding Planner. El catálogo registraba DESIGN-FORM-001 v0.1.0 como experimental. FIX-UI-001 v1.0.0 se revisó y no se reprodujo el síntoma de cursor. Se conserva la selección de texto y el zoom.

## Incidencia

La primera entrega pedía recuperar `SIGNUP_CODE` desde Hetzner. El propietario indicó que esto impedía el primer acceso desde móvil. La revisión de producción encontró cero cuentas y cero bodas antes de aplicar el cambio. El acceso administrativo inicial por orden de llegada sigue cerrado. La primera cuenta puede crear una boda y adquiere el rol de propietario de esa boda, de acuerdo con los permisos existentes. La habilitación inicial no otorga acceso a otras bodas.

## Evidencia y pendientes

La revisión independiente comprobó los límites de la transacción, la separación de invitaciones de boda y la compatibilidad con hashes anteriores. Se corrigió el aviso al reutilizar el enlace. Las pruebas de servidor cubren rutas con barra final, activación anónima rechazada, caducidad, renovación, confirmación, carreras, reutilización, cierre y nuevo inicio de sesión, aislamiento y copia.

En Chromium con emulación móvil de 375 px se verificaron la navegación por /login/ y /setup/, el fragmento de invitación, la alternativa manual, el alta, el rechazo al reutilizar el enlace, el cierre y el siguiente inicio de sesión. La cuenta de prueba se creó en una base aislada.

Se desplegó `af819261cf58a86eea7fd3bdd6bba6831fed53bf` en Hetzner el 29/11/2026. El descargador de la GitHub App confirmó el SHA. Las dos pruebas pasaron en staging sin credenciales de producción. La migración se ejecutó dos veces sobre una copia consistente con comprobación de integridad y referencias. Se conservaron la imagen anterior, el checkout anterior y una copia previa. En producción se verificaron el esquema 1, la salud del contenedor, HTTPS, la redirección móvil, la respuesta 401 de la API privada y el rechazo de un token simulado. Se emitió una invitación inicial privada. El temporizador de copias sigue activo.

La creación efectiva de la cuenta del propietario queda para el destinatario del enlace. La recuperación autónoma tras activar la cuenta y la copia fuera del servidor quedan pendientes. La emisión por un operador puede renovar el enlace antes de la activación. El alcance de la corrección es Wedding Planner. El impacto en otros proyectos debe evaluarse en sus propios registros.

## Iteración 12

Se consultó LaBiblia privada desde `36dcbee95c82944d6905c545288152bfe05b9da7` con avisos sin entradas. Se revisaron AGENTS.md, operación, calidad, diseño y fixes. `UX-UI-001` v1.0.0 se registró en `220c13b` y las instrucciones de entrada exigen consultarlo en futuros cambios de interfaz. `WP-DESIGN-PALETTES` v0.2.0 mantiene los cinco recursos con aprobación estética del propietario. `WP-DESIGN-COMPACT-MODAL` v0.2.0, `WP-DESIGN-EXTENDABLE-SELECTOR` v0.1.0 y `WP-DESIGN-ROOM-INSPECTOR` v0.1.0 siguen experimentales. Se consultó Home3D para la captura de puntero y los tiradores de selección. Se conservaron la implementación y los recursos propios de Wedding Planner. El alcance y los recorridos probados quedan en [Iteración 12](jornada-v2-12.md).

## Iteración 13

Se revisó LaBiblia privada desde `220c13b` y sus avisos sin entradas. Se aplicó `UX-UI-001` v1.0.0. El commit `6abc90b` incorpora `VISUAL-EDITOR-001` v1.0.0 como consulta obligatoria y registra `FIX-EDITOR-001` v1.0.0 y el piloto `WP-DESIGN-METRIC-EDITOR` v0.1.0 como experimental. Las revisiones, licencias, recorridos y límites figuran en [Iteración 13](jornada-v2-13.md).

## Iteración 14

Se revisó la biblioteca privada desde `6abc90b` y sus avisos sin entradas. Se aplicaron `UX-UI-001` v1.0.0 y `VISUAL-EDITOR-001` v1.1.0. LaBiblia registra `FIX-EDITOR-002` v1.0.0 y actualiza `WP-DESIGN-METRIC-EDITOR` a v0.2.0, con estado experimental. El cambio se publicó en `4d1b470`. Las fuentes, los recorridos y los límites se detallan en [Iteración 14](jornada-v2-14.md).

## Iteración 15

Se consultó LaBiblia privada en `4d1b470` y sus avisos sin entradas. Se aplicaron `UX-UI-001` v1.0.0, `VISUAL-EDITOR-001` v1.2.0 y `EXPORT-UX-001` v1.0.0. El commit `104ce80` enlaza estas reglas desde las instrucciones de entrada. El editor `WP-DESIGN-METRIC-EDITOR` v0.3.0 y el informe `WP-CATERING-REPORT` v0.1.0 se mantienen experimentales. La auditoría, las fuentes y las comprobaciones están en [Iteración 15](jornada-v2-15.md).
