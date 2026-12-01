# Wedding Planner · Iteración 12

Base 76079d2 en v2/mvp. Fecha 01/12/2026. Alcance limitado a la rama de prueba y a la documentación de LaBiblia.

## Recorridos y comportamiento

- Inicio conserva la planificación y las cifras de presupuesto. Distingue asistentes previstos, invitados, confirmados y pendientes. La galería selecciona la portada por miniatura, añade y comprime fotos personales y permite retirarlas. Una imagen autorizada de un pazo contratado se ofrece automáticamente a las bodas que conservan la selección automática. Cualquier selección manual, incluida la predeterminada, se conserva.
- Tareas y cronología usan los mismos diálogos de papelería. Las categorías, fases y tipos se amplían desde su selector. Los valores se almacenan por boda con identificadores estables. Si hay registros o servicios dependientes, una eliminación requiere reasignación. Una fusión que rompería compromisos o alternativas devuelve un mensaje en el formulario.
- El criterio de asistentes se ajusta en Presupuesto. Los servicios necesarios y los incluidos en una oferta se eligen en Proveedores. La selección explícita vacía elimina los servicios pendientes configurados. Una boda sin configuración infiere decisiones de los proveedores activos en planificación.
- Diseño y Organización mantienen el mismo plano visible. Diseño ofrece tiradores, escala, ancho, largo y giro, y el inspector puede cerrarse conservando el objeto seleccionado. Organización permite asignar desde la mesa o desde su fila en el listado. Cada acompañante puede ocupar un asiento individual y ajustar su menú. Retirar una persona deja intacto su registro. El menú se guarda al cambiarlo. Los cambios de plano y asientos se guardan con Guardar plano.
- Se conservan las cinco paletas y el acceso visual del modo de prueba. Los retratos y fotos de portada se guardan en medios privados. Solo el propietario añade o elimina fotos. Los miembros con edición pueden gestionar el diseño, la selección de portada y las opciones de su boda.

## Verificación

Pruebas integradas de servidor sobre datos aislados. Revisión independiente de las opciones, portadas y preferencias. La regresión cubre permisos de lectura y edición, identificadores de otra boda, reasignación de categorías y portada autorizada con selección manual protegida. Los cálculos existentes de mínimos, IVA, alternativas y pagos siguen en la batería.

Recorrido en Chromium con emulación táctil a 390 px. Creación de tarea, creación y renombrado de categoría preservando su ID, evento con calendario y hora, foto personal y predeterminada, escala en directo con el plano visible, asignación de tres personas, cambio de menú y retirada sin borrar el registro, selección de los cinco temas. Comprobación de desbordamiento a 320 px y panel junto al plano a 1440 px.

## Límites

La vista de prueba usa bodas ficticias y un almacenamiento local separado. Las fotografías de establecimientos solo entran mediante carga de un propietario con permiso de uso. No se incorporaron imágenes de terceros. La revisión se realizó en Chromium emulado. Quedan pendientes la revisión visual del propietario y la navegación en un teléfono físico con Safari y teclado virtual. Los calendarios de formularios usan un selector en español. Los controles se apoyan en la semántica del navegador. Los componentes de LaBiblia se catalogan como candidatos experimentales. Producción y los datos de producción quedaron fuera del alcance.
