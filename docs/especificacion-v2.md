# Iniciar jornada en Wedding-Planner — Rediseño integral V2

## 1. Metodología obligatoria

Repositorios:
- Proyecto: https://github.com/Charlydob/Wedding-Planner
- LaBiblia: https://github.com/Charlydob/LaBiblia

Antes de modificar código, consulta AGENTS.md, las instrucciones de operación de LaBiblia y los recursos pertinentes de diseño, autenticación, persistencia y despliegue.

Integra las instrucciones de LaBiblia en el proyecto si todavía no existen. Consulta el estado real del código y reutiliza las implementaciones válidas.

No solicites nuevamente credenciales o información de infraestructura ya disponible. No modifiques otros proyectos.

## 2. Identidad visual aprobada

Rediseñar completamente la interfaz actual.

- Estructura: Romantic Editorial, con composición editorial, fotografías protagonistas, tarjetas y jerarquía visual clara.
- Estética: cozy, romántica, pastel, ilustrada y elegante.
- Mobile-first, pensando en una futura aplicación nativa para iOS y Android.
- Mantener coherencia visual en formularios, tablas, selectores, botones, modales y pantallas secundarias.
- Evitar interfaces genéricas de administración, cabeceras gigantes y espacios desperdiciados.
- Utilizar ilustraciones originales de inspiración cozy, sin copiar recursos propietarios.

Implementar un sistema centralizado de componentes y design tokens con cinco temas intercambiables desde Ajustes.

**Tema gratuito predeterminado: The Wedding Journey**
- #FAF2E1
- #E6C99E
- #9BAF89
- #E5BDA7

**Temas Pro:**

Romantic Editorial:
- #F9EDE6
- #E8BFB0
- #ABB99B
- #AF786C

Wedding Village:
- #E9EEDB
- #ABC298
- #E0CE95
- #E5B89E

Our Little Diary:
- #EEE6F4
- #C7B2D8
- #F6DDE7
- #FDF5D9

Pastel Studio:
- #F2CAD6
- #F3DFBC
- #E4DBEF
- #D9E9D8

Las paletas no deben duplicar componentes ni alterar su funcionamiento. Garantizar contraste y legibilidad. La preferencia de tema será individual.

## 3. Navegación definitiva

Barra inferior fija en móvil, respetando las áreas seguras:

**Organización | Proveedores | Inicio | Invitados | Ajustes**

Inicio ocupará la posición central.

No crear pestañas principales independientes para presupuesto ni invitaciones.

## 4. Inicio

Mostrar información útil y accionable:

- Cuenta atrás hasta la boda.
- Progreso real de planificación.
- Próximas tareas y citas.
- Presupuesto y margen.
- Invitados confirmados.
- Últimas respuestas y modificaciones.
- Proveedores pendientes de contratar.

El progreso no debe depender del número de alternativas investigadas, sino de las decisiones y tareas realmente completadas.

## 5. Invitados

Crear una experiencia similar a una hoja de cálculo, optimizada para móvil.

- Añadir invitados directamente mediante edición de filas.
- Enter y Tab para navegar y continuar escribiendo.
- Input numérico para añadir cualquier cantidad de filas simultáneamente.
- Eliminar filas individualmente o en bloque.
- Eliminar filas vacías.
- Pegar listas completas desde Excel.
- Importar y exportar CSV.
- Guardado automático.
- Selección múltiple.
- Búsqueda, filtros y ordenación.
- Vista compacta móvil y tabla ampliada.

Columnas iniciales: nombre, contacto, grupo, RSVP y acompañantes.

Columnas opcionales: apellidos, menú, alergias, mesa, edad, menú infantil, paga su plato, importe aportado, transporte, alojamiento, estado de invitación, regalos y notas.

Permitir añadir columnas personalizadas, configurar su tipo, reordenarlas y ocultarlas sin perder datos.

Las columnas tendrán tipos reutilizables: texto, número, fecha, booleano, selección única y selección múltiple.

## 6. Invitaciones digitales

Accesibles desde Invitados mediante el botón Crear invitación.

Editor con:
- Plantillas.
- Fotografías.
- Vídeo.
- Texto.
- Fecha y ubicación.
- Horarios.
- Música opcional.
- Animaciones de apertura de sobre.
- Vista previa.
- Publicación y envío por WhatsApp, enlace o correo.

Las invitaciones básicas estarán disponibles gratuitamente. Las plantillas animadas avanzadas, vídeo y personalización premium pertenecerán al plan Pro.

Cada invitación tendrá un enlace privado, aleatorio y revocable. El invitado no necesita cuenta y no tendrá acceso a datos de planificación ni a otros invitados.

El propietario decidirá:
- Número máximo de acompañantes por invitación.
- Si debe indicar sus nombres.
- Qué campos debe rellenar.
- Qué campos son obligatorios.
- Si puede modificar posteriormente su respuesta.

Integrar dinámicamente los campos de la tabla de invitados con el formulario de respuesta.

Las respuestas actualizarán automáticamente los datos y resaltarán los cambios pendientes de revisión.

## 7. Menús dinámicos

No utilizar opciones de menú codificadas de forma fija.

Cuando la pareja active la columna Menú, podrá configurar las opciones ofrecidas por su catering.

Ejemplo: lasaña, arroz, menú infantil.

Cada opción aparecerá automáticamente en el formulario de la invitación cuando la pareja decida solicitarla.

Cada acompañante podrá seleccionar su propio menú e indicar alergias.

Permitir consultar los totales de cada menú, globalmente y por mesa.

No eliminar silenciosamente respuestas existentes al modificar las opciones de menú.

## 8. Organización y distribución de mesas

Incluir tareas, agenda, cronograma y editor de distribución del salón.

Revisar los editores existentes de Home3D y FastTable antes de desarrollar uno nuevo. Reutilizar únicamente implementaciones compatibles y validadas.

Editor inicialmente 2D:
- Crear salas desde cero.
- Importar imágenes de planos como referencia.
- Utilizar plantillas de establecimientos.
- Añadir paredes, puertas, mesas, sillas, pista de baile y escenario.
- Mover y rotar elementos.
- Configurar forma y capacidad de cada mesa.
- Asignar invitados mediante arrastre o selección.
- Asignar asientos específicos opcionalmente.
- Mostrar invitados sin asignar.
- Detectar duplicados y sobreocupación.
- Consultar menús y alergias por mesa.
- Exportar el plano para el catering.

Permitir compartir voluntariamente plantillas de planos con la comunidad, sin información privada de invitados.

No incorporar 3D en esta primera versión.

## 9. Proveedores

Subapartados internos:

Explorar | Mis opciones | Comparar | Presupuesto

Categorías:
- Espacios: pazos, hoteles, fincas, restaurantes, castillos, jardines, etc.
- Catering.
- Fotografía y vídeo.
- Música.
- Floristería.
- Oficiante y ceremonia.
- Wedding planner y coordinación del día.
- Vestuario.
- Belleza.
- Joyería.
- Decoración.
- Entretenimiento.
- Repostería.
- Transporte.
- Alojamiento.
- Papelería y regalos.
- Luna de miel.

Permitir categorías privadas adicionales.

Cada categoría tendrá atributos específicos, además de los campos comunes de contacto, precio, disponibilidad, notas, fuentes y estado de contratación.

Los espacios deberán contemplar catering externo permitido, prohibido o desconocido, caterings compatibles, capacidad, exclusividad, alojamiento y plan de lluvia.

Separar los estados de contacto, negociación, contratación y pago.

Permitir varios proveedores contratados dentro de una misma categoría cuando sean complementarios.

## 10. Presupuesto integrado

No separar el presupuesto de los proveedores.

Permitir:
- Presupuesto máximo.
- Coste estimado.
- Coste comprometido.
- Pagado.
- Pendiente.
- Margen.
- Costes sin determinar.
- Aportaciones económicas de invitados, diferenciadas de los gastos.

Cada proveedor podrá tener precio fijo, por persona, mixto, mínimos, extras e impuestos.

Los precios públicos serán orientativos y editables mediante presupuestos personalizados privados.

Comparar alternativas mostrando cuánto aumenta o disminuye el coste respecto al proveedor de referencia.

Si no existe referencia, no mostrar diferencias artificiales.

Crear escenarios combinando proveedores de todas las categorías, con recálculo inmediato del presupuesto completo.

Evitar contabilizar dos veces servicios incluidos en paquetes y sumar alternativas mutuamente excluyentes.

## 11. Catálogo comunitario

Diseñar una separación clara entre información privada de cada boda y catálogo público.

Los usuarios podrán:
- Añadir proveedores nuevos.
- Compartir experiencias.
- Aportar presupuestos.
- Compartir menús.
- Añadir condiciones de contratación.
- Compartir fotografías propias y planos autorizados.

Evitar duplicados mediante nombre, ubicación, dominio web y otros identificadores.

Solicitar fuentes comprobables cuando existan. No excluir automáticamente negocios legítimos sin página web.

No desarrollar seguidores, chats ni un feed social genérico.

### Precios comunitarios

Distinguir:
- Precio público orientativo.
- Último presupuesto comunicado por un usuario.
- Estadísticas comunitarias.
- Presupuesto privado personalizado.
- Precio final contratado.

Permitir compartir voluntariamente el presupuesto al guardarlo.

Si el usuario proporciona un coste total y un número de asistentes, calcular el equivalente por persona, conservando los datos originales, servicios incluidos y fecha.

No modificar retrospectivamente aportaciones históricas cuando cambie la lista de invitados.

### Confianza y verificación

No exigir facturas ni contratos.

Las contribuciones sin evidencia independiente se identificarán como no verificadas.

Detectar automáticamente spam, duplicados, valores anómalos y abusos. Las aportaciones múltiples independientes aumentarán la confianza estadística, pero no equivaldrán a una verificación documental.

No inventar verificaciones ni otorgar sellos engañosos.

### Datos iniciales

Empezar por A Coruña y alrededores.

Investigar proveedores reales utilizando fuentes públicas cuyo uso esté permitido. No copiar masivamente Google Maps, fotografías, reseñas ni bases de datos de terceros.

Registrar fuente, fecha de consulta, unidad de precio, condiciones y nivel de confianza.

No inventar precios, menús, características ni opiniones.

## 12. Auth y monetización

Conservar y mejorar la autenticación existente siguiendo AUTH-ONBOARDING-001 de LaBiblia.

- Varias bodas por cuenta.
- Invitación privada a la pareja.
- Roles y permisos.
- Aislamiento entre bodas.
- Primer acceso y creación de contraseña desde móvil.
- Separación entre cuentas privadas e invitados públicos.

Plan gratuito con funcionalidades esenciales completas.

Plan Pro con temas adicionales, plantillas premium, vídeo, personalización avanzada y funcionalidades adicionales de planificación.

Preparar una arquitectura de permisos por plan, sin integrar pagos todavía.

## 13. Orden de ejecución

Registrar esta especificación como documento maestro versionado del proyecto.

Dividir el desarrollo en iteraciones:

- 00: definición funcional y auditoría del proyecto actual.
- 01: sistema visual, temas, navegación e Inicio.
- 02: invitados y edición masiva.
- 03: proveedores, comparativas y presupuesto.
- 04: invitaciones digitales y campos dinámicos.
- 05: distribución de mesas y organización.
- 06: catálogo comunitario e investigación de datos.
- 07: confianza, moderación automatizada y monetización.
- 08: auditoría y preparación del despliegue.

**Ejecuta ahora las iteraciones 00 y 01.**

No te limites a redactar un plan: implementa el nuevo sistema visual, navegación, temas e Inicio sobre el código existente.

Preserva datos, autenticación y funcionalidades actuales. Crea migraciones cuando sean necesarias.

No desarrolles todas las iteraciones simultáneamente.

Realiza las comprobaciones técnicas imprescindibles. Las pruebas visuales y de experiencia de usuario las realizará el propietario para aprobar la dirección antes de continuar.

No consumas recursos generando decenas de pruebas redundantes.

Trabaja en una rama independiente y prepara una vista de prueba accesible. No sustituyas producción sin aprobación.

Al terminar, registra archivos modificados, cambios realizados, comprobaciones, problemas pendientes y siguiente iteración siguiendo LaBiblia.