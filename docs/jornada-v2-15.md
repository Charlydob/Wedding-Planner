# Wedding Planner · Iteración 15

Fecha 01/12/2026. Rama `v2/mvp`, base `8021bce`. La revisión se concentra en Organización. Producción fuera del alcance.

## Geometría y uso

La geometría de silla es compartida por plano, escena e índice de asientos. La posición se vuelve a calcular al cambiar la forma, las dimensiones o la capacidad. Las redondas usan coronas, las cuadradas y rectangulares reparten por lados, y la presidencial puede usar un solo lado. Cuando el perímetro físico no admite todas las sillas en la primera fila, se crea otra fila exterior. Las sillas de la aplicación miden 0,42 × 0,43 m.

Organización permite aumentar o reducir plazas, mover una persona a un asiento libre o intercambiar dos. Una reducción que dejaría asientos ocupados fuera de rango pide recolocarlos. Menús y alergias pertenecen al registro de la persona. El mismo historial cubre cambios de mobiliario, capacidad y asientos. La barra tiene ranuras independientes del título y del guardado. En 3D se puede colocar mobiliario, arrastrarlo con el puntero sobre el plano del suelo, activar Giro, retirar y deshacer. Se usaron la selección por rayos de Home3D `b330a3d` y la separación de gestos de FastTable `3280d8d` como referencia.

Las zonas muestran sus materiales automáticamente. Se usaron mapas difusos Poly Haven CC0 en WebP de 384 px, unos 48 KB en total. [Césped](https://polyhaven.com/a/grass_ground), [piedra](https://polyhaven.com/a/rock_tile_floor_02), [baldosa](https://polyhaven.com/a/interior_tiles), [parqué](https://polyhaven.com/a/herringbone_parquet), [licencia](https://polyhaven.com/license).

## Auditoría de San Lorenzo

Se compararon las guías y cotas de la página 2 con los puntos de las dos zonas del archivo privado. Tapices conserva **15,30 × 5,44 m**. Para el Noble se verificaron **9,50 m** en su eje largo. Sus 5,44 m representados en el otro eje proceden de la calibración compartida y no se trataron como cota independiente. Las alturas de la escena siguen siendo orientativas. [Plano oficial](https://www.pazodesanlorenzo.com/wp-content/uploads/2014/07/Planos-Pazo.pdf#page=2).

A 50 unidades por metro, la mesa redonda nueva de 1,80 m tiene 90 unidades y se convierte a 1,80 m en la escena 3D. Una configuración circular de ocho sillas tiene 2,86 m entre los dos bordes exteriores de sillas enfrentadas. Dos configuraciones alineadas necesitarían 5,72 m antes de dejar paso. Superan en 0,28 m los 5,44 m de Tapices. La vista 2D anterior tenía un símbolo de silla de 42 × 44 unidades, equivalente visualmente a aproximadamente 0,84 × 0,88 m. Se corrigió esa discrepancia gráfica usando las medidas comunes y se mantuvieron las cotas de la reconstrucción. Las medidas de las sillas describen el mobiliario de la aplicación, no el inventario real del establecimiento.

## Catering y validación

El informe incluye personas confirmadas y asistentes colocados en el plano abierto. Selecciona el resumen por defecto, genera PDF, XLSX o CSV desde los datos de la vista previa y avisa si hay confirmados sin menú o si se omiten alergias. Las opciones de detalle se activan expresamente. Si se eligen notas, la interfaz advierte que proceden del campo general de Invitados. XLSX usa texto literal y CSV neutraliza fórmulas. La acción de compartir depende del sistema del dispositivo.

Se comprobaron siete pruebas Node, la seguridad de las dependencias instaladas y un recorrido en Chromium con formato móvil y WebGL. Se verificaron sillas y capacidad, intercambio táctil, deshacer y rehacer, edición geométrica en 3D con reflejo en 2D, y los tres archivos reales. El PDF agregado excluyó nombres, alergias y notas de invitados. XLSX abrió con sus hojas y conservó solo las columnas seleccionadas. Queda pendiente el comportamiento de los gestos en un teléfono físico y el diálogo nativo de compartir.
