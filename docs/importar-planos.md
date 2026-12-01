# Importación de planos de establecimientos

El importador genera borradores y un informe de revisión. Se ejecuta en el equipo del operador y permanece separado del servidor web, del catálogo público y de producción.

## Descubrir una fuente

Instala las dependencias en un entorno Python del proyecto y ejecuta el importador con el dominio oficial.

```text
python -m pip install -r tools/requirements-import.txt
python tools/import_venue_plan.py --name "Nombre del espacio" --website "https://dominio-oficial.example/" --out data/revision-planos
```

Se inspeccionan páginas y archivos del dominio oficial. Aparecen candidatos de PDF, SVG, imágenes o modelos 3D. Sin documentación suficiente, el resultado conserva la ficha de revisión sin geometría. Modelos 3D y formatos sin información arquitectónica interpretable quedan para revisión. El descubrimiento no ejecuta aplicaciones JavaScript de terceros.

## Revisar y calibrar

La opción `--config` admite una ficha JSON o una lista de fichas para un lote. Cada ficha usa los siguientes campos.

- `name`, `website` y, si se ha identificado, `source` en el mismo dominio.
- `file` opcional para usar una copia local descargada de la fuente indicada.
- `page` para elegir la página del PDF, contada desde uno.
- `crop` como cuatro coordenadas de la fuente para delimitar la superficie revisada.
- `anchors.x` y `anchors.y` con pares ordenados de coordenada de fuente y metros. Usa al menos dos por eje. En dibujos no uniformes, introduce anclas adicionales comprobadas. El informe identifica posibles guías de cota y solo propone escala automática cuando las guías de ambos ejes concuerdan.
- `zones` opcional con `name`, `kind` y `points` en coordenadas de la fuente. El informe apunta anillos y huecos candidatos. El operador confirma qué representa cada uno antes de rotularlo.

El PDF vectorial conserva sus ejes de pared tras comprobar la visibilidad en la composición final. SVG aporta segmentos editables con sus transformaciones. La vectorización raster identifica trazos horizontales y verticales. Etiquetas, arcos, símbolos y resultados de bajo contraste requieren comprobación. Las cotas no identificadas se dejan pendientes. La altura genérica se señala como orientativa en la vista 3D.

```text
python tools/import_venue_plan.py --config lote.json --out data/revision-planos
```

Solo los JSON con `geometry` métrica se abren como plano editable. Desde **Planos y mesas → Distribuciones**, elige el establecimiento, pulsa **Importar geometría revisada** y abre la copia privada. Comprueba a escala la geometría y ajusta paredes, accesos o zonas en el editor. Los archivos, geometrías y resultados sujetos a permiso se conservan fuera del repositorio compartido. La importación preserva su procedencia para impedir que se comparta como aportación comunitaria independiente.

## Caso de San Lorenzo

El estudio de desarrollo se habilita mediante `WEDDING_DEV_PLAN_FILE` con un borrador revisado. Solo responde en la vista local de desarrollo ligada al equipo. La cuenta de demostración puede elegir **Abrir reconstrucción privada de San Lorenzo**. El enlace del catálogo sigue apuntando al documento original del establecimiento. Los resultados de la revisión viven en el registro de la iteración.
