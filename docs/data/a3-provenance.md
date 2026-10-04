# Procedencia del piloto A3

**Recorrido histórico de 2016. Operación actual sin confirmar.** Los candidatos permiten revisar el trazado registrado, sin afirmar que represente un servicio vigente.

El frontend conserva exclusivamente `A3-1-candidate.geojson` y `A3-2-candidate.geojson`, copiados sin modificar sus bytes del commit backend `0e7effadb8d4ee751e5dec7ab3e0c7c0e5c1e90e`. A3-1 es Cerro Pino → San Luis y A3-2 es San Luis → Cerro Pino; Tundama figura como operador histórico. La extracción de ambos orígenes data del 1 de octubre de 2016, 18:56:02 UTC; no es una verificación del servicio.

El [manifiesto](../../public/data/a3/manifest.json) registra repositorio, commit, SHA256 originales y derivados, fecha y licencia. `npm run verify:data` comprueba los bytes y metadatos; los archivos conservan evidencia, estado `candidate` y operación `unverified`. La auditoría y la fuente permanecen en el [PR del backend](https://github.com/sergio1599/rutas-duitama-back/pull/1).

| Sentido | SHA256 del derivado |
| --- | --- |
| A3-1 | `9151ca97008b2a1b02e6a0cb438410e0a6a5996ca63be3f89b31743e77ba737b` |
| A3-2 | `9dbb234d0bca07308f8152ea6ed483a8b5820f96314574a2ad0089cc54ad1405` |

Los datos proceden de [OpenStreetMap](https://www.openstreetmap.org/copyright), bajo [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Cambiar el proveedor del fondo no elimina estos créditos. No se incluyen el inventario de puntos original, paraderos inferidos ni geometría actual de OSM. El navegador carga archivos locales, sin consultar el repositorio privado.

El adaptador convierte GeoJSON `[longitud, latitud]` a `[latitud, longitud]` y rechaza archivos vacíos, `needs_review`, de otra ruta o con metadatos/coordenadas inválidos. Ante carga o error, se limpia la línea anterior. El mapa conserva una sola instancia al cambiar de sentido.

El fondo usa teselas estándar de OSM por HTTPS y necesita red. Si falla, permanecen la geometría, el detalle y la atribución con un aviso visible. No hay descarga masiva, almacenamiento offline ni service worker. Las pruebas usan un PNG local de cuadrícula y errores controlados, sin solicitudes reales al proveedor.
