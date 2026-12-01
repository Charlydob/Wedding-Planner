# Wedding Planner · Iteración 14

Fecha 01/12/2026. Rama `v2/mvp`, base `0cf1685`. Producción fuera del alcance.

## Editor

Los modales y la navegación conservan las cinco paletas y usan superficies lisas. Las tres secciones de Organización comparten la misma subnavegación. Los planos nuevos comienzan vacíos. Las sillas se generan con cada mesa. Ventanas, sillas sueltas y decoración son opcionales. Los elementos guardados anteriormente siguen disponibles.

Se reutilizó `editWallGeometry` de FastTable `3280d8d`. Se contrastaron los tiradores, el arrastre y el ajuste de extremos con `src/plan.js` de Home3D `b330a3d`. Las paredes nuevas guardan extremos exactos y mantienen conectados sus vértices. Se pueden mover por el cuerpo o ajustar un extremo con el opuesto fijo. Los huecos vinculados acompañan al muro. Línea, rectángulo, círculo y polígono libre son herramientas generales. Las zonas tienen nombre, tipo y vértices editables. Los recintos exteriores quedan abiertos y las mesas se pueden colocar en cualquiera de ellos.

La X junto al elemento elimina de inmediato los objetos que carecen de dependencias. Las mesas ocupadas y los muros con accesos vinculados indican las consecuencias y piden confirmación. La eliminación en bloque y Deshacer se integran en el mismo flujo. Retirar una mesa libera plazas y conserva los registros de personas.

## Importación y prueba real

El operador puede proporcionar un dominio oficial o una lista JSON. La herramienta descubre fuentes, clasifica formatos, propone trazos, huecos y anillos, busca guías dimensionales y genera geometría privada editable cuando existe una escala comprobable. El resultado conserva procedencia y evidencias. Las fuentes ambiguas quedan para revisión. El flujo del operador se documenta en [Importación de planos](importar-planos.md).

El descubrimiento del Pazo de San Lorenzo encontró el PDF desde la página oficial. Su segunda página contiene 255 trazados vectoriales y ningún objeto de imagen. El proceso usó una región revisada que contiene el Salón de los Tapices y el Salón Noble. Se extrajeron 17 tramos de muro y se identificaron 13 posibles huecos para revisar. Se preservaron las cotas impresas de 15,30 m y 5,44 m para los Tapices y 9,50 m en el eje longitudinal del Noble. Se usó el eje común para la representación transversal del Noble. Esa inferencia, las alturas 3D genéricas y la geometría fuera de la región quedan fuera de las cotas confirmadas. La geometría de prueba se conserva en el equipo local y funciona solo desde la boda de ejemplo de desarrollo. No se distribuyó el PDF ni la geometría reconstruida. [Web del espacio](https://www.pazodesanlorenzo.com/el-pazo/), [PDF oficial](https://www.pazodesanlorenzo.com/wp-content/uploads/2014/07/Planos-Pazo.pdf).

## Verificación

Chromium con emulación táctil a 390 px y comprobación de la subnavegación a 1280 px. Recorridos cubiertos: unión de paredes y extremo fijo, tres tipos de zona, eliminación directa y en bloque, Deshacer, colocación de mesas en el caso real, asignación de invitados, retirada protegida, edición de una zona y escena 3D. Cinco pruebas Node cubren persistencia, aislamiento, perímetro y bloqueo de publicación. Se comprobó también un SVG con transformación y una imagen raster sintética. La revisión independiente ayudó a corregir la selección y procedencia de la plantilla publicada, el establecimiento asociado, las referencias huérfanas y la distinción entre copias y aportaciones independientes.

La clasificación de símbolos y las cotas ambiguas requieren revisión. Los modelos 3D externos se detectan y quedan pendientes de extracción. La validación de interacción en teléfonos físicos queda pendiente.
