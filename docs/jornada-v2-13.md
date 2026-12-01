# Wedding Planner · Iteración 13

Fecha 01/12/2026. Rama `v2/mvp`, base `81fd1ab`. Vista de prueba aislada. Producción fuera del alcance.

## Editor y persistencia

- Plano 2D de construcción con biblioteca directamente accesible, paredes por arrastre, perímetro rectangular, circular o irregular y encaje de puertas y ventanas. La vista 3D orbitable lee el mismo plano y usa modelos propios de mantelería, sillas, flores, vegetación, iluminación, arquitectura, mesa presidencial y pista. Usa renderizado por invalidación, geometría compartida e instancias para elementos repetidos.
- Las dimensiones son físicas. La representación usa 50 unidades de dibujo por metro y mantiene la cámara separada. El redimensionado del recinto mueve sus límites y la arquitectura, con tamaños de mobiliario independientes. Las creaciones nuevas parten de 10 × 10 m y la mesa redonda mide 1,8 m. Las variantes antiguas se convierten al abrirlas, respetando sus proporciones anteriores. La conversión se persiste al guardar una edición y conserva la revisión anterior para detectar conflictos.
- Cada pazo candidato guarda sus salas y variantes por separado. La última distribución abierta se recuerda en el dispositivo. Abrir otra, renombrar, duplicar o importar conserva los planes anteriores. Guardado automático con estados, fecha, miniaturas y revisión contra escrituras concurrentes. La copia de una plantilla empieza vacía de invitados. Las fotografías autorizadas se pueden consultar junto al plano.
- Organización conserva menús y acompañantes. Solo la distribución activa del establecimiento elegido alimenta las asignaciones generales de la boda. La exportación PNG pide confirmación y omite fotografías de referencia, nombres, avatares y los controles de selección.
- Importar un PDF renderiza en el navegador una página como capa privada. La calibración usa dos puntos y una distancia conocida. También admite imágenes y puede recalibrarse después. No vectoriza paredes automáticamente.

## Reutilización y licencias

- FastTable privado, `3280d8d`. Código reutilizado de `web/editor/geometry.js` y `gesture.js` para encaje, proyección a pared, cálculo de áreas, umbral táctil y redimensionado. Su visor y su almacén sirvieron para adaptar captura de puntero, historial y revisiones al servidor de bodas. Se excluyeron las dependencias de hostelería y NFC.
- Home3D privado, `b330a3d`. Se estudió `src/plan.js`, `geometry.js` y `viewer.js`. Se adaptó su patrón de cámara ortográfica, órbita táctil, render bajo demanda y corte de huecos. Los modelos y materiales nupciales se construyeron en Wedding Planner. Las representaciones 2D reutilizan el atlas WebP disponible en el repositorio.
- Three.js 0.187.0, MIT. PDF.js 6.5.438, Apache-2.0. Versiones fijadas en el archivo de dependencias y licencias accesibles desde la aplicación. FastTable y Home3D declaran `UNLICENSED` y se consultaron para la reutilización privada solicitada. Sus repositorios de origen quedaron intactos.

## Comunidad y caso real

El catálogo publica solo paredes, columnas, accesos, dimensiones y perímetro. Omite muebles, capas de referencia, datos de personas y archivos privados. El agrupamiento compara geometrías de un mismo salón y establecimiento después de centrar y rotar. Recomienda una aportación existente, distingue cuentas y conserva la fecha. La corroboración geométrica no certifica la exactitud de una aportación.

El PDF oficial del Pazo de San Lorenzo se descargó para una prueba aislada. Se importó la segunda página y se calibró usando la cota impresa de 5,44 m como referencia de prueba. La medida dibujada sigue dependiendo de la precisión de los dos puntos. No se encontró permiso expreso para redistribuir ese PDF, sus fotografías o una plantilla derivada. La ficha del catálogo enlaza a la publicación original. No incluye el archivo, sus fotografías ni una plantilla derivada. [Web del pazo](https://www.pazodesanlorenzo.com/el-pazo/), [plano oficial](https://www.pazodesanlorenzo.com/wp-content/uploads/2014/07/Planos-Pazo.pdf).

## Verificación y límites

Chromium móvil emulado a 390 px con WebGL: perímetro irregular, arrastre táctil de dos mesas, ampliación del recinto manteniendo la medida de la mesa, escala proporcional, alternancia de vistas, asignación y retirada, menú sincronizado, dos establecimientos y recuperación de variantes, PDF real y cinco temas. Pruebas de servidor y revisión independiente para permisos, revisión concurrente, migración compatible y publicación de arquitectura. El visor 3D requiere WebGL. El rendimiento y los gestos en Safari y Android físicos quedan pendientes de comprobación. La exportación integrada genera PNG. La superposición de referencia conserva la página seleccionada, no el documento PDF completo.
